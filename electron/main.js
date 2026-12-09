const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage } = require('electron');
const path = require('path');
const fsp = require('fs/promises');
const os = require('os');
const { scanDirectories, isForbiddenPath, isUnderRoots, scanJunk, isJunkPathAllowed } = require('./scanner');
const { scanDuplicates, scanEmptyDirs } = require('./tools');
const { loadHistory, addHistory, clearHistory } = require('./history');
const { classifyFiles, answerQuestion, mockClassify, testConnection } = require('./ai');
const { loadConfig, saveConfig, getConfigPath } = require('./config');

let win = null;
// 本次会话的扫描根目录：删除操作只允许发生在这些目录之内
let sessionRoots = [];
// 本次垃圾扫描的根目录与文件白名单：首页清理只能处理扫描出来的文件
let junkRoots = [];
let junkAllowedFiles = new Set();
// 空间工具本次扫描的允许清理集合：重复文件、空文件夹
let toolState = { roots: [], dupFiles: new Map(), dupGroupTotals: new Map(), emptyDirs: new Map() };
// 可取消的耗时任务：key 为 "类型:requestId"
const activeTasks = new Map();

function startTask(key) {
  const controller = new AbortController();
  activeTasks.set(key, controller);
  return controller;
}

function cancelTask(key) {
  const controller = activeTasks.get(key);
  if (!controller) return false;
  controller.abort(new Error('用户取消'));
  return true;
}

async function driveRoots() {
  const result = [];
  for (let i = 0; i < 26; i++) {
    const root = `${String.fromCharCode(65 + i)}:\\`;
    try {
      await fsp.access(root);
      result.push(root);
    } catch { /* 不存在的盘符跳过 */ }
  }
  return result;
}

async function readCpuUsage() {
  const sample = () => os.cpus().map(c => c.times);
  const before = sample();
  await new Promise(resolve => setTimeout(resolve, 300));
  const after = sample();
  let idle = 0;
  let total = 0;
  for (let i = 0; i < before.length; i++) {
    const b = before[i];
    const a = after[i] || b;
    const idleDelta = Math.max(0, a.idle - b.idle);
    const sum = Math.max(0, a.user - b.user)
      + Math.max(0, (a.nice || 0) - (b.nice || 0))
      + Math.max(0, a.sys - b.sys)
      + idleDelta
      + Math.max(0, (a.irq || 0) - (b.irq || 0));
    total += sum;
    idle += idleDelta;
  }
  return total ? Math.max(0, Math.min(100, Math.round((1 - idle / total) * 100))) : 0;
}

async function readDisks() {
  const disks = [];
  for (const root of await driveRoots()) {
    try {
      const stat = await fsp.statfs(root);
      const total = stat.blocks * stat.bsize;
      const used = (stat.blocks - stat.bfree) * stat.bsize;
      const free = stat.bavail * stat.bsize;
      disks.push({
        name: root.slice(0, 2),
        root,
        total,
        used,
        free,
        percent: total ? Math.max(0, Math.min(100, Math.round(used / total * 100))) : 0
      });
    } catch { /* 无法读取容量的盘符跳过 */ }
  }
  return disks.sort((a, b) => a.name.localeCompare(b.name));
}

function appIconPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'assets', 'app-icon.ico')
    : path.join(__dirname, '..', 'assets', 'app-icon.ico');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    icon: appIconPath(),
    backgroundColor: '#241235',
    title: 'AI 电脑管家',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  if (process.env.VITE_DEV) {
    win.loadURL('http://localhost:5180');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

// 删除校验：路径必须在本会话扫描过的根目录之内，且不是系统目录
function isPathAllowed(p) {
  if (isForbiddenPath(p)) return false;
  const norm = path.resolve(p).toLowerCase();
  return sessionRoots.some(root => {
    const r = path.resolve(root).toLowerCase();
    return norm.startsWith(r + path.sep);
  });
}

function registerIpc() {
  ipcMain.handle('config:get', () => loadConfig());
  ipcMain.handle('config:get-path', () => getConfigPath());
  ipcMain.handle('config:set', (_e, cfg) => saveConfig(cfg));

  ipcMain.handle('default-dirs', async () => {
    const home = app.getPath('home');
    const candidates = ['Downloads', 'Desktop', 'Documents', 'Pictures', 'Videos', 'Music'];
    const result = [];
    for (const c of candidates) {
      const full = path.join(home, c);
      try {
        await fsp.access(full);
        result.push(full);
      } catch { /* 不存在则跳过 */ }
    }
    return result;
  });

  ipcMain.handle('drives', async () => driveRoots());

  ipcMain.handle('system:info', async () => {
    const cpus = os.cpus();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = Math.max(0, totalMem - freeMem);
    return {
      cpu: {
        model: cpus[0]?.model || '未知处理器',
        cores: cpus.length || 1,
        usage: await readCpuUsage()
      },
      memory: {
        total: totalMem,
        free: freeMem,
        used: usedMem,
        percent: totalMem ? Math.max(0, Math.min(100, Math.round(usedMem / totalMem * 100))) : 0
      },
      disks: await readDisks(),
      os: { platform: process.platform, release: os.release(), uptime: os.uptime() },
      updatedAt: Date.now()
    };
  });

  ipcMain.handle('select-dirs', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: '选择要体检的文件夹',
      properties: ['openDirectory', 'multiSelections']
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('scan:start', async (_e, dirs, requestId, options) => {
    sessionRoots = dirs.map(d => path.resolve(d));
    const key = `scan:${requestId || 'default'}`;
    const controller = startTask(key);
    const onProgress = (p) => { if (win && !win.isDestroyed()) win.webContents.send('scan:progress', p); };
    const ignorePaths = Array.isArray(options?.ignorePaths) ? options.ignorePaths : [];
    const clamp = (v, min, max, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
    };
    const maxDepth = clamp(options?.maxDepth, 1, 20, 12);
    const maxFiles = clamp(options?.maxFiles, 1000, 200000, 30000);
    try {
      return await scanDirectories(dirs, { onProgress, signal: controller.signal, ignorePaths, maxDepth, maxFiles });
    } finally {
      activeTasks.delete(key);
    }
  });

  ipcMain.handle('analyze', async (_e, files, requestId) => {
    const config = loadConfig();
    const key = `analyze:${requestId || 'default'}`;
    const controller = startTask(key);
    const onProgress = (p) => { if (win && !win.isDestroyed()) win.webContents.send('ai:progress', p); };
    try {
      const verdicts = await classifyFiles(files, config, onProgress, { signal: controller.signal });
      return { verdicts, mode: config.apiKey && !config.useMock ? 'ai' : 'mock' };
    } catch (err) {
      if (controller.signal.aborted) {
        return { verdicts: mockClassify(files, config), mode: 'mock', cancelled: true };
      }
      throw err;
    } finally {
      activeTasks.delete(key);
    }
  });

  ipcMain.handle('ask', async (_e, question, files, requestId) => {
    const config = loadConfig();
    const key = `ask:${requestId || 'default'}`;
    const controller = startTask(key);
    const onChunk = (delta) => {
      if (win && !win.isDestroyed()) win.webContents.send('ask:chunk', { id: requestId || 'default', delta });
    };
    try {
      return await answerQuestion(question, files, config, { signal: controller.signal, onChunk });
    } catch (err) {
      if (controller.signal.aborted) {
        return { text: '已取消本次提问。', mode: 'cancel', cancelled: true };
      }
      return { text: `AI 服务暂时不可用（${String(err.message).slice(0, 80)}），请检查设置中的 API 配置或改用本地规则引擎。`, mode: 'error' };
    } finally {
      activeTasks.delete(key);
    }
  });

  // 设置页「测试连接」：不保存配置，直接用表单值验证
  ipcMain.handle('ai:test', async (_e, overrides) => {
    const config = { ...loadConfig(), ...(overrides || {}) };
    return testConnection(config);
  });

  ipcMain.handle('task:cancel', (_e, type, requestId) => cancelTask(`${type}:${requestId || 'default'}`));

  ipcMain.handle('clean', async (_e, paths) => {
    const success = [];
    const failed = [];
    let freed = 0;
    for (const p of paths) {
      if (!isPathAllowed(p)) { failed.push({ path: p, error: '路径不在本次扫描范围内，已拦截' }); continue; }
      try {
        const stat = await fsp.stat(p).catch(() => null);
        await shell.trashItem(p);
        success.push(p);
        freed += stat ? stat.size : 0;
      } catch (err) {
        failed.push({ path: p, error: String(err.message).slice(0, 100) });
      }
    }
    return { success, failed, freed };
  });

  ipcMain.handle('junk:scan', async () => {
    const result = await scanJunk();
    junkRoots = result.groups.flatMap(g => g.roots);
    junkAllowedFiles = new Set(
      result.groups.flatMap(g => g.items.map(i => path.resolve(i.path).toLowerCase()))
    );
    return result;
  });

  ipcMain.handle('junk:clean', async (_e, paths) => {
    const success = [];
    const failed = [];
    let freed = 0;
    for (const p of paths || []) {
      const norm = typeof p === 'string' ? path.resolve(p).toLowerCase() : '';
      if (!junkAllowedFiles.has(norm) || !isJunkPathAllowed(p, junkRoots)) {
        failed.push({ path: p, error: '不在本次垃圾扫描结果中，已拦截' });
        continue;
      }
      try {
        const stat = await fsp.stat(p);
        if (!stat.isFile()) throw new Error('不是文件，已跳过');
        await shell.trashItem(p);
        success.push(p);
        freed += stat.size;
        junkAllowedFiles.delete(norm);
      } catch (err) {
        failed.push({ path: p, error: String(err.message).slice(0, 100) });
      }
    }
    return { success, failed, freed };
  });

  // ---------- 空间工具：重复文件 / 空文件夹 ----------
  ipcMain.handle('tools:duplicates', async (_e, dirs, requestId) => {
    const config = loadConfig();
    const roots = (dirs || []).filter(Boolean).map(d => path.resolve(d));
    const key = `dupes:${requestId || 'default'}`;
    const controller = startTask(key);
    const onProgress = (p) => { if (win && !win.isDestroyed()) win.webContents.send('tools:progress', p); };
    try {
      const res = await scanDuplicates(roots, {
        signal: controller.signal,
        ignorePaths: config.ignoredPaths || [],
        onProgress
      });
      toolState = { roots, dupFiles: new Map(), dupGroupTotals: new Map(), emptyDirs: new Map() };
      res.groups.forEach((group, gi) => {
        toolState.dupGroupTotals.set(gi, group.files.length);
        for (const f of group.files) toolState.dupFiles.set(path.resolve(f.path).toLowerCase(), gi);
      });
      return res;
    } catch (err) {
      if (controller.signal.aborted) return { cancelled: true, roots, groups: [], totalWasted: 0, groupCount: 0 };
      throw err;
    } finally {
      activeTasks.delete(key);
    }
  });

  ipcMain.handle('tools:empty-dirs', async (_e, dirs, requestId) => {
    const config = loadConfig();
    const roots = (dirs || []).filter(Boolean).map(d => path.resolve(d));
    const key = `empties:${requestId || 'default'}`;
    const controller = startTask(key);
    try {
      const res = await scanEmptyDirs(roots, { signal: controller.signal, ignorePaths: config.ignoredPaths || [] });
      toolState = { roots, dupFiles: new Map(), dupGroupTotals: new Map(), emptyDirs: new Map() };
      for (const d of res.dirs) toolState.emptyDirs.set(path.resolve(d.path).toLowerCase(), d.path);
      return res;
    } catch (err) {
      if (controller.signal.aborted) return { cancelled: true, roots, dirs: [] };
      throw err;
    } finally {
      activeTasks.delete(key);
    }
  });

  ipcMain.handle('tools:clean', async (_e, paths, kind) => {
    const success = [];
    const failed = [];
    let freed = 0;
    const list = Array.isArray(paths) ? paths : [];
    const norm = (p) => path.resolve(p).toLowerCase();

    if (kind === 'empties') {
      for (const p of list) {
        if (!toolState.emptyDirs.has(norm(p)) || !isUnderRoots(p, toolState.roots)) {
          failed.push({ path: p, error: '不在本次扫描结果中，已拦截' });
          continue;
        }
        try {
          const entries = await fsp.readdir(p);
          if (entries.length) throw new Error('目录已不为空，已跳过');
          await shell.trashItem(p);
          success.push(p);
          toolState.emptyDirs.delete(norm(p));
        } catch (err) {
          failed.push({ path: p, error: String(err.message).slice(0, 100) });
        }
      }
      return { success, failed, freed };
    }

    // 重复文件：同一组里必须至少保留一份
    const byGroup = new Map();
    for (const p of list) {
      const n = norm(p);
      if (!toolState.dupFiles.has(n) || !isUnderRoots(p, toolState.roots)) {
        failed.push({ path: p, error: '不在本次查重结果中，已拦截' });
        continue;
      }
      const gi = toolState.dupFiles.get(n);
      if (!byGroup.has(gi)) byGroup.set(gi, []);
      byGroup.get(gi).push(p);
    }
    for (const [gi, group] of byGroup) {
      const total = toolState.dupGroupTotals.get(gi) || 0;
      if (group.length >= total) {
        for (const p of group) failed.push({ path: p, error: '每组至少保留一份，已跳过' });
        continue;
      }
      for (const p of group) {
        try {
          const stat = await fsp.stat(p);
          if (!stat.isFile()) throw new Error('不是文件，已跳过');
          await shell.trashItem(p);
          success.push(p);
          freed += stat.size;
          toolState.dupFiles.delete(norm(p));
          // 同步减少该组剩余份数，确保任何情况下都至少保留一份
          toolState.dupGroupTotals.set(gi, Math.max(0, (toolState.dupGroupTotals.get(gi) || 1) - 1));
        } catch (err) {
          failed.push({ path: p, error: String(err.message).slice(0, 100) });
        }
      }
    }
    return { success, failed, freed };
  });

  // ---------- 清理历史 ----------
  ipcMain.handle('history:list', () => loadHistory());
  ipcMain.handle('history:add', (_e, record) => addHistory(record));
  ipcMain.handle('history:clear', () => clearHistory());
  ipcMain.handle('history:export', async () => {
    if (!win || win.isDestroyed()) return { ok: false, error: '窗口不可用' };
    const list = loadHistory();
    if (!list.length) return { ok: false, error: '暂无可导出的清理记录' };
    const fmt = (bytes) => {
      const n = Number(bytes) || 0;
      if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GB';
      if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1) + ' MB';
      if (n >= 1024) return (n / 1024).toFixed(0) + ' KB';
      return n + ' B';
    };
    const cell = (v) => `"${String(v === undefined || v === null ? '' : v).replace(/"/g, '""')}"`;
    const save = await dialog.showSaveDialog(win, {
      title: '导出清理历史',
      defaultPath: path.join(app.getPath('desktop'), `AI电脑管家清理历史_${new Date().toISOString().slice(0, 10)}.csv`),
      filters: [{ name: 'CSV 文件', extensions: ['csv'] }]
    });
    if (save.canceled || !save.filePath) return { ok: false, error: '已取消' };
    const header = ['时间', '来源', '清理文件数', '释放字节', '释放大小', '摘要'].map(cell).join(',');
    const rows = list.map(h => [
      h.time || new Date(h.at || Date.now()).toLocaleString('zh-CN'),
      h.source === 'junk' ? '垃圾清理' : '文件体检',
      h.count || 0,
      h.freed || 0,
      fmt(h.freed),
      h.summary || h.aiSummary || ''
    ].map(cell).join(','));
    try {
      // 带 BOM，Excel 打开中文不乱码
      await fsp.writeFile(save.filePath, '\ufeff' + [header, ...rows].join('\r\n'), 'utf-8');
      return { ok: true, file: save.filePath, count: list.length };
    } catch (err) {
      return { ok: false, error: String(err.message).slice(0, 120) };
    }
  });

  ipcMain.handle('show-item', (_e, p) => shell.showItemInFolder(p));

  // 打开系统回收站，方便用户还原本次清理的文件
  ipcMain.handle('open-recycle-bin', async () => {
    if (process.platform !== 'win32') return { ok: false, error: '仅支持 Windows' };
    try {
      await shell.openExternal('shell:RecycleBinFolder');
      return { ok: true };
    } catch (primaryError) {
      // 部分 Electron 版本会拦截 shell: 协议，改用资源管理器打开
      try {
        const { spawn } = require('child_process');
        const child = spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' });
        child.unref();
        return { ok: true };
      } catch (fallbackError) {
        return { ok: false, error: String(fallbackError.message || primaryError.message) };
      }
    }
  });

  // 导出体检报告为 PNG：只截取报告卡片区域，不包含侧边栏与操作按钮
  ipcMain.handle('export-report', async (_e, rect) => {
    if (!win || win.isDestroyed()) return { ok: false, error: '窗口不可用' };
    try {
      await new Promise(r => setTimeout(r, 150)); // 等待渲染完成
      let area;
      if (rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)) {
        const [cw, ch] = win.getContentSize();
        const x = Math.max(0, Math.min(Math.round(rect.x), Math.max(0, cw - 1)));
        const y = Math.max(0, Math.min(Math.round(rect.y), Math.max(0, ch - 1)));
        const width = Math.max(1, Math.min(Math.round(rect.width), cw - x));
        const height = Math.max(1, Math.min(Math.round(rect.height), ch - y));
        area = { x, y, width, height };
      }
      const image = await win.webContents.capturePage(area);
      const buf = image.toPNG();
      const desktop = app.getPath('desktop');
      const file = path.join(desktop, `AI电脑管家报告_${Date.now()}.png`);
      await fsp.writeFile(file, buf);
      return { ok: true, file };
    } catch (err) {
      return { ok: false, error: String(err.message) };
    }
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform
  }));
}

app.whenReady().then(() => {
  // 系统支持加密时，把旧版明文 API Key 迁移到 safeStorage
  try {
    if (safeStorage.isEncryptionAvailable()) saveConfig(loadConfig());
  } catch { /* 迁移失败不影响启动 */ }
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
