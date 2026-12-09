/**
 * 空间工具：重复文件查杀 + 空文件夹扫描
 * 全部基于文件大小与内容哈希，不依赖 AI，也不读取文件内容之外的信息（不上传任何数据）
 */

const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { scanDirectories, isForbiddenPath, SKIP_DIR_NAMES } = require('./scanner');

const PARTIAL_BYTES = 64 * 1024;
const HASH_CONCURRENCY = 4;
const MAX_HASH_FILES = 4000;
const MAX_GROUPS = 200;

function abortedError() {
  const err = new Error('已取消');
  err.code = 'ABORTED';
  return err;
}

/** 读取文件前 limit 字节（limit=0 表示全量）计算 SHA1 */
async function hashFile(file, limit = 0) {
  const hash = crypto.createHash('sha1');
  let handle = null;
  try {
    handle = await fsp.open(file, 'r');
    const buf = Buffer.alloc(PARTIAL_BYTES);
    let pos = 0;
    for (;;) {
      const { bytesRead } = await handle.read(buf, 0, buf.length, pos);
      if (!bytesRead) break;
      hash.update(buf.subarray(0, bytesRead));
      pos += bytesRead;
      if (limit && pos >= limit) break;
    }
  } finally {
    if (handle) await handle.close().catch(() => {});
  }
  return hash.digest('hex');
}

/**
 * 查找重复文件：先按大小分组，再比对 64KB 指纹，最后对疑似重复的文件做全量哈希
 * @returns {{roots: string[], groups: Array, totalWasted: number, groupCount: number, scannedFiles: number, candidates: number, durationMs: number, capped: boolean}}
 */
async function scanDuplicates(dirs, opts = {}) {
  const { minSize = 1024 * 1024, ignorePaths = [], signal, onProgress = () => {} } = opts;
  const roots = (dirs || []).filter(Boolean).map(d => path.resolve(d));
  const started = Date.now();

  const scan = await scanDirectories(roots, {
    maxFiles: 40000,
    ignorePaths,
    signal,
    onProgress: p => onProgress({ phase: 'scan', ...p })
  });

  const bySize = new Map();
  for (const f of scan.files) {
    if (f.size < minSize) continue;
    if (!bySize.has(f.size)) bySize.set(f.size, []);
    bySize.get(f.size).push(f);
  }

  // 体积越大的重复越值得先处理；同时限制一次性哈希的文件总数
  const candidates = [...bySize.values()].filter(g => g.length > 1).sort((a, b) => b[0].size - a[0].size);
  const picked = [];
  let budget = MAX_HASH_FILES;
  for (const group of candidates) {
    if (budget <= 0) break;
    if (group.length > budget) continue;
    budget -= group.length;
    picked.push(group);
  }
  const total = picked.reduce((s, g) => s + g.length, 0);
  const capped = picked.length < candidates.length;

  const partialMap = new Map();
  let done = 0;
  for (const group of picked) {
    if (signal?.aborted) throw abortedError();
    const limit = group[0].size > PARTIAL_BYTES ? PARTIAL_BYTES : 0;
    for (let i = 0; i < group.length; i += HASH_CONCURRENCY) {
      if (signal?.aborted) throw abortedError();
      const chunk = group.slice(i, i + HASH_CONCURRENCY);
      const results = await Promise.all(chunk.map(async f => {
        try {
          return { f, hash: await hashFile(f.path, limit) };
        } catch {
          return null;
        }
      }));
      for (const item of results) {
        done++;
        if (!item) continue;
        const key = `${item.f.size}:${item.hash}`;
        if (!partialMap.has(key)) partialMap.set(key, []);
        partialMap.get(key).push({ ...item.f, partial: item.hash });
      }
      onProgress({ phase: 'hash', done, total });
    }
  }

  const pending = [...partialMap.values()].filter(g => g.length > 1);
  const verifyTotal = pending.reduce((s, g) => s + g.length, 0);
  let verified = 0;
  const finalGroups = [];

  for (const group of pending) {
    if (signal?.aborted) throw abortedError();
    const same = [];
    for (let i = 0; i < group.length; i += HASH_CONCURRENCY) {
      const chunk = group.slice(i, i + HASH_CONCURRENCY);
      const results = await Promise.all(chunk.map(async f => {
        try {
          // 小文件指纹就是全量哈希，无需再读一遍
          return { f, hash: f.size <= PARTIAL_BYTES ? f.partial : await hashFile(f.path, 0) };
        } catch {
          return null;
        }
      }));
      for (const r of results) {
        verified++;
        if (r) same.push(r);
      }
      onProgress({ phase: 'verify', done: verified, total: verifyTotal });
    }

    const byHash = new Map();
    for (const r of same) {
      if (!byHash.has(r.hash)) byHash.set(r.hash, []);
      byHash.get(r.hash).push(r);
    }
    for (const files of byHash.values()) {
      if (files.length < 2) continue;
      // 每组把最新修改的一份排在最前，作为默认保留项
      const sorted = files.slice().sort((a, b) => (b.f.mtime || 0) - (a.f.mtime || 0));
      finalGroups.push({
        id: sorted[0].hash.slice(0, 12),
        hash: sorted[0].hash,
        size: sorted[0].f.size,
        wasted: sorted[0].f.size * (sorted.length - 1),
        files: sorted.map(({ f }) => ({ path: f.path, name: f.name, size: f.size, mtime: f.mtime, atime: f.atime }))
      });
    }
  }

  finalGroups.sort((a, b) => b.wasted - a.wasted);
  return {
    roots,
    groups: finalGroups.slice(0, MAX_GROUPS),
    totalWasted: finalGroups.reduce((s, g) => s + g.wasted, 0),
    groupCount: finalGroups.length,
    scannedFiles: scan.files.length,
    candidates: total,
    durationMs: Date.now() - started,
    capped: capped || scan.capped
  };
}

/**
 * 扫描空文件夹（目录内没有任何条目）
 */
async function scanEmptyDirs(dirs, opts = {}) {
  const { maxDepth = 8, maxDirs = 2000, ignorePaths = [], signal } = opts;
  const roots = (dirs || []).filter(Boolean).map(d => path.resolve(d));
  const ignoreList = ignorePaths.filter(Boolean).map(p => path.resolve(p).toLowerCase());
  const ignored = (p) => {
    if (!ignoreList.length) return false;
    const norm = path.resolve(p).toLowerCase();
    return ignoreList.some(i => norm === i || norm.startsWith(i + path.sep));
  };
  const started = Date.now();
  const found = [];

  const walk = async (dir, depth, root) => {
    if (found.length >= maxDirs || depth > maxDepth || signal?.aborted) return;
    if (isForbiddenPath(dir) || ignored(dir)) return;
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (!entries.length) {
      found.push({ path: dir, root });
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (SKIP_DIR_NAMES.has(entry.name)) continue;
      await walk(path.join(dir, entry.name), depth + 1, root);
      if (found.length >= maxDirs) return;
    }
  };

  for (const root of roots) {
    if (signal?.aborted) break;
    try {
      const stat = await fsp.stat(root);
      if (stat.isDirectory()) await walk(root, 0, root);
    } catch { /* 不存在或不可访问则跳过 */ }
  }

  // 先处理更深的目录，避免父目录先被判定
  found.sort((a, b) => b.path.length - a.path.length);
  return {
    roots,
    dirs: found,
    durationMs: Date.now() - started,
    capped: found.length >= maxDirs
  };
}

module.exports = { scanDuplicates, scanEmptyDirs };
