const fsp = require('fs/promises');
const path = require('path');
const os = require('os');

// 永远跳过的目录名（无论扫描到哪一层）
const SKIP_DIR_NAMES = new Set([
  'node_modules', '.git', '.svn', '.vscode', '.idea',
  '$Recycle.Bin', 'System Volume Information', 'Recovery',
  'Microsoft', 'Google', 'Mozilla', 'Packages',
  'Application Data', 'Local Settings', 'My Documents'
]);

// 绝对不允许出现的系统路径前缀
const FORBIDDEN_PREFIXES = [
  'c:\\windows', 'c:\\program files', 'c:\\program files (x86)',
  'c:\\programdata', 'c:\\$recycle.bin', 'c:\\system volume information'
];

function isForbiddenPath(p) {
  const norm = path.resolve(p).toLowerCase();
  return FORBIDDEN_PREFIXES.some(f => norm.startsWith(f));
}

/**
 * 并发限制地递归扫描目录
 * @param {string[]} dirs 要扫描的根目录
 * @param {{onProgress?: Function, maxFiles?: number, maxDepth?: number, signal?: AbortSignal}} opts
 * @returns {{files: Array, totalSize: number, rootSizes: Object, skipped: number, durationMs: number, cancelled: boolean}}
 */
async function scanDirectories(dirs, opts = {}) {
  const { onProgress = () => {}, maxFiles = 30000, maxDepth = 12, signal, ignorePaths = [] } = opts;
  const start = Date.now();
  const files = [];
  const rootSizes = {};
  let skipped = 0;
  let capped = false;
  const isCancelled = () => signal?.aborted === true;
  const stopped = () => isCancelled() || capped;

  // 忽略名单：命中路径本身或其子路径时，不扫描也不统计
  const ignoreList = ignorePaths.filter(Boolean).map(p => path.resolve(p).toLowerCase());
  const isIgnored = (p) => {
    if (!ignoreList.length) return false;
    const norm = path.resolve(p).toLowerCase();
    return ignoreList.some(i => norm === i || norm.startsWith(i + path.sep));
  };

  const STAT_CONCURRENCY = 32;
  const DIR_CONCURRENCY = 4;

  async function walk(dir, depth, root) {
    if (stopped() || depth > maxDepth) return;
    if (isForbiddenPath(dir)) { skipped++; return; }
    if (isIgnored(dir)) { skipped++; return; }
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      skipped++;
      return;
    }

    const subDirs = [];
    const filePaths = [];
    for (const entry of entries) {
      if (stopped()) return;
      if (SKIP_DIR_NAMES.has(entry.name)) { skipped++; continue; }
      const full = path.join(dir, entry.name);
      if (isForbiddenPath(full) || isIgnored(full)) { skipped++; continue; }
      if (entry.isDirectory()) subDirs.push(full);
      else if (entry.isFile()) filePaths.push(full);
    }

    for (let i = 0; i < subDirs.length && !stopped(); i += DIR_CONCURRENCY) {
      await Promise.all(subDirs.slice(i, i + DIR_CONCURRENCY).map(d => walk(d, depth + 1, root)));
    }

    for (let i = 0; i < filePaths.length && !stopped(); i += STAT_CONCURRENCY) {
      const chunk = filePaths.slice(i, i + STAT_CONCURRENCY);
      const stats = await Promise.all(chunk.map(async full => {
        try { return { full, stat: await fsp.stat(full) }; }
        catch { skipped++; return null; }
      }));
      for (const item of stats) {
        if (!item || stopped()) continue;
        if (files.length >= maxFiles) { capped = true; break; }
        const full = item.full;
        files.push({
          path: full,
          name: path.basename(full),
          ext: path.extname(full).toLowerCase(),
          size: item.stat.size,
          mtime: item.stat.mtimeMs,
          atime: item.stat.atimeMs
        });
        rootSizes[root] = (rootSizes[root] || 0) + item.stat.size;
        if (files.length % 500 === 0) {
          onProgress({ scanned: files.length, current: dir });
        }
      }
    }
  }
  for (const dir of dirs) {
    if (isCancelled()) break;
    const normalized = path.resolve(dir);
    rootSizes[normalized] = 0;
    await walk(normalized, 0, normalized);
  }

  return {
    files,
    totalSize: files.reduce((s, f) => s + f.size, 0),
    rootSizes,
    skipped,
    maxFiles,
    capped,
    durationMs: Date.now() - start,
    cancelled: isCancelled()
  };
}

const JUNK_MAX_FILES_PER_GROUP = 1500;
const JUNK_MAX_DEPTH = 6;
const JUNK_MIN_AGE_MS = 24 * 60 * 60 * 1000;

function uniquePaths(paths) {
  return [...new Set(paths.filter(Boolean).map(p => path.resolve(p)))];
}

function junkDefinitions() {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const edge = path.join(local, 'Microsoft', 'Edge', 'User Data');
  const chrome = path.join(local, 'Google', 'Chrome', 'User Data');
  return [
    {
      id: 'temp',
      label: 'Windows 临时文件',
      note: '应用产生的临时文件，仅扫描 24 小时前修改的文件',
      roots: uniquePaths([process.env.TEMP, process.env.TMP, os.tmpdir()])
    },
    {
      id: 'browser',
      label: '浏览器缓存',
      note: 'Edge / Chrome 的缓存文件，不含密码、书签和历史记录',
      roots: uniquePaths([
        path.join(edge, 'Default', 'Cache'),
        path.join(edge, 'Default', 'Code Cache'),
        path.join(chrome, 'Default', 'Cache'),
        path.join(chrome, 'Default', 'Code Cache')
      ])
    },
    {
      id: 'thumbnails',
      label: '缩略图缓存',
      note: '资源管理器缩略图与图标缓存，删除后会自动重建',
      roots: uniquePaths([path.join(local, 'Microsoft', 'Windows', 'Explorer')]),
      match: /^(thumbcache_|iconcache_).*\.db$/i
    }
  ];
}

/**
 * 扫描常见垃圾目录，返回分组文件清单（不删除任何文件）
 */
async function scanJunk() {
  const started = Date.now();
  const now = Date.now();
  const groups = [];

  for (const def of junkDefinitions()) {
    const items = [];
    const seen = new Set();
    let skipped = 0;

    const walk = async (dir, depth) => {
      if (items.length >= JUNK_MAX_FILES_PER_GROUP || depth > JUNK_MAX_DEPTH) return;
      if (isForbiddenPath(dir)) return;
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      const subDirs = [];
      const files = [];
      for (const entry of entries) {
        if (items.length >= JUNK_MAX_FILES_PER_GROUP) break;
        if (entry.isSymbolicLink()) continue;
        const full = path.join(dir, entry.name);
        if (isForbiddenPath(full)) continue;
        if (entry.isDirectory()) subDirs.push(full);
        else if (entry.isFile() && (!def.match || def.match.test(entry.name))) files.push(full);
      }
      for (const sub of subDirs) await walk(sub, depth + 1);
      for (const full of files) {
        if (items.length >= JUNK_MAX_FILES_PER_GROUP) break;
        if (seen.has(full)) continue;
        seen.add(full);
        try {
          const stat = await fsp.stat(full);
          if (!stat.isFile() || stat.size === 0) continue;
          if (now - stat.mtimeMs < JUNK_MIN_AGE_MS) { skipped++; continue; }
          items.push({ path: full, name: path.basename(full), size: stat.size, mtime: stat.mtimeMs });
        } catch {
          skipped++;
        }
      }
    };

    for (const root of def.roots) {
      try {
        const stat = await fsp.stat(root);
        if (stat.isDirectory()) await walk(root, 0);
      } catch { /* 目录不存在或不可访问则跳过 */ }
    }

    items.sort((a, b) => b.size - a.size);
    groups.push({
      id: def.id,
      label: def.label,
      note: def.note,
      roots: def.roots,
      items,
      count: items.length,
      size: items.reduce((s, f) => s + f.size, 0),
      skipped,
      capped: items.length >= JUNK_MAX_FILES_PER_GROUP
    });
  }

  return {
    groups,
    totalSize: groups.reduce((s, g) => s + g.size, 0),
    totalCount: groups.reduce((s, g) => s + g.count, 0),
    durationMs: Date.now() - started
  };
}

function isUnderRoots(p, roots) {
  if (typeof p !== 'string' || isForbiddenPath(p)) return false;
  const norm = path.resolve(p).toLowerCase();
  return (roots || []).some(root => {
    const r = path.resolve(root).toLowerCase();
    return norm.startsWith(r + path.sep);
  });
}

function isJunkPathAllowed(p, roots) {
  return isUnderRoots(p, roots);
}

module.exports = {
  scanDirectories,
  isForbiddenPath,
  isUnderRoots,
  scanJunk,
  isJunkPathAllowed,
  SKIP_DIR_NAMES
};
