/**
 * AI 分类服务
 * 1. 真实模式：OpenAI 兼容接口（DeepSeek/通义/智谱均可），只上传文件元数据（名称/路径/大小/时间），绝不读取文件内容
 * 2. 模拟模式：本地启发式规则引擎，零成本可演示，格式与真实模式完全一致
 *
 * 返回 verdicts: { [filePath]: { level: 'green'|'yellow'|'red', category: string, reason: string } }
 */

const DAY = 24 * 60 * 60 * 1000;

// ---------------- 模拟分类引擎（本地启发式） ----------------

const GREEN_RULES = [
  { test: f => /[\\\/](cache|cached|temp|tmp|logs?)[\\\/]/i.test(f.path) || /\.(tmp|log|bak|old|dmp|crash)$/i.test(f.ext || f.name.slice(f.name.lastIndexOf('.'))), level: 'green', category: '缓存/临时文件', reason: '位于缓存或临时目录，程序会自动重建' },
  { test: f => /chromium|edge|cache/i.test(f.path) && /\.(bin|tmp|data|js|css)$/i.test(f.name), level: 'green', category: '浏览器缓存', reason: '浏览器缓存文件，清理后不影响使用' },
  { test: f => /thumbs\.db|desktop\.ini$/i.test(f.name), level: 'green', category: '系统缩略图缓存', reason: '系统自动生成的索引文件' }
];

const YELLOW_RULES = [
  { test: f => /\.(zip|rar|7z|tar|gz)$/i.test(f.name), level: 'yellow', category: '压缩包', reason: '压缩包可能包含重要资料，建议确认后再清理' },
  { test: f => /\.(exe|msi)$/i.test(f.name), level: 'yellow', category: '安装包', reason: '安装包通常安装后即可删除，但请确认软件已正常安装' },
  { test: f => /\.(mp4|avi|mkv|mov)$/i.test(f.name), level: 'yellow', category: '视频文件', reason: '视频文件占用大，建议确认是否还需要' }
];

// Windows 上“上次访问时间”可能未更新，取访问/修改中较近的一个作为最近使用时间
function lastUsedMs(f) { return Math.max(f.atime || 0, f.mtime || 0); }
function idleDays(f, now) { return (now - lastUsedMs(f)) / DAY; }

// 本地规则引擎的默认阈值，可在设置页调整
const DEFAULT_RULES = {
  staleDays: 90,
  staleSizeMB: 50,
  idleDays: 30,
  recentDays: 14
};

function resolveRules(config) {
  const custom = (config && config.rules) || {};
  const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  return {
    staleDays: num(custom.staleDays, DEFAULT_RULES.staleDays),
    staleSizeMB: num(custom.staleSizeMB, DEFAULT_RULES.staleSizeMB),
    idleDays: num(custom.idleDays, DEFAULT_RULES.idleDays),
    recentDays: num(custom.recentDays, DEFAULT_RULES.recentDays)
  };
}

function mockClassify(files, config) {
  const rules = resolveRules(config);
  const now = Date.now();
  const verdicts = {};
  for (const f of files) {
    const idle = idleDays(f, now);
    let verdict = null;

    for (const rule of GREEN_RULES) {
      if (rule.test(f)) { verdict = { level: rule.level, category: rule.category, reason: rule.reason }; break; }
    }
    if (!verdict) {
      // 陈旧的大文件 → 黄色
      if (idle > rules.staleDays && f.size > rules.staleSizeMB * 1024 * 1024) {
        verdict = { level: 'yellow', category: '陈旧大文件', reason: `已 ${Math.floor(idle)} 天未使用且超过 ${rules.staleSizeMB}MB` };
      } else {
        for (const rule of YELLOW_RULES) {
          if (rule.test(f) && idle > rules.idleDays) { verdict = { ...rule, reason: rule.reason + `，已 ${Math.floor(idle)} 天未使用` }; break; }
        }
      }
    }
    if (!verdict) {
      // 红色保护：文档/代码/配置类，或近期使用过的文件
      const isWorkFile = /\.(docx?|xlsx?|pptx?|pdf|md|txt|json|ya?ml|vue|js|ts|py|ipynb|sql|csv)$/i.test(f.name);
      if (isWorkFile || idle < rules.recentDays) {
        verdict = {
          level: 'red',
          category: isWorkFile ? '工作/个人文件' : '近期使用文件',
          reason: idle < rules.recentDays
            ? `近 ${Math.max(0, Math.floor(idle))} 天仍在使用，不建议清理`
            : '文档/代码/配置类文件，存在价值难以自动判断'
        };
      } else {
        verdict = { level: 'yellow', category: '闲置文件', reason: `已 ${Math.floor(idle)} 天未使用，建议确认后清理` };
      }
    }
    verdicts[f.path] = verdict;
  }
  return verdicts;
}

// ---------------- 真实 AI 分类（OpenAI 兼容接口） ----------------

function buildPrompt(batch) {
  const now = Date.now();
  const lines = batch.map((f, i) => {
    const modified = Math.floor((now - f.mtime) / DAY);
    const idle = Math.floor(idleDays(f, now));
    return `${i}. [${fmtSize(f.size)}] ${f.path}（${modified} 天未修改，${idle} 天未使用）`;
  });
  return `你是电脑文件清理顾问。以下是 Windows 用户的文件清单（仅元数据，无内容）。请逐个判断：
- level: "green"=可放心清理（缓存/临时/可重建）；"yellow"=建议用户确认后清理；"red"=不要动（文档/代码/近 14 天使用过）
- 判断时同时参考“未修改”和“未使用”天数：近期使用过的文件即使很久没修改，也应判为 red
- category: 简短分类，如 缓存/临时文件、安装包、压缩包、陈旧大文件、工作文档、视频等
- reason: 一句话中文理由

文件清单：
${lines.join('\n')}

严格只输出 JSON 数组（不要多余文字）：
[{"i":0,"level":"green","category":"...","reason":"..."}, ...]`;
}

function fmtSize(bytes) {
  if (bytes > 1024 * 1024 * 1024) return (bytes / 1024 / 1024 / 1024).toFixed(2) + 'GB';
  if (bytes > 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + 'MB';
  return Math.max(1, Math.round(bytes / 1024)) + 'KB';
}

function abortedError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

async function callLLM(config, messages, maxTokens = 4096, options = {}) {
  const { signal, timeoutMs = 20000 } = options;
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(new Error('请求超时')), timeoutMs);
  const url = config.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${config.apiKey}` },
      body: JSON.stringify({ model: config.model, messages, temperature: 0.2, max_tokens: maxTokens }),
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`API ${res.status}: ${await res.text().catch(() => '')}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (err) {
    if (controller.signal.aborted) {
      if (signal?.aborted) throw abortedError('ABORTED', '已取消');
      throw abortedError('TIMEOUT', controller.signal.reason?.message || '请求超时');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function extractJson(text) {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) throw new Error('AI 返回中未找到 JSON');
  return JSON.parse(m[0]);
}

async function llmClassify(files, config, onProgress, options = {}) {
  const { signal } = options;
  const BATCH = 25;
  const verdicts = {};
  const batches = [];
  for (let i = 0; i < files.length; i += BATCH) batches.push(files.slice(i, i + BATCH));

  const CONCURRENCY = 4;
  for (let bi = 0; bi < batches.length; bi += CONCURRENCY) {
    if (signal?.aborted) throw abortedError('ABORTED', '已取消');
    const group = batches.slice(bi, bi + CONCURRENCY);
    await Promise.all(group.map(async (batch, gi) => {
      const idx = bi + gi;
      try {
        const content = await callLLM(config, [
          { role: 'system', content: '你是严谨的文件清理顾问，只输出合法 JSON。' },
          { role: 'user', content: buildPrompt(batch) }
        ], 4096, { signal });
        const arr = extractJson(content);
        for (const item of arr) {
          const f = batch[item.i];
          if (!f) continue;
          if (!['green', 'yellow', 'red'].includes(item.level)) continue;
          verdicts[f.path] = {
            level: item.level,
            category: String(item.category || '未分类').slice(0, 20),
            reason: String(item.reason || '').slice(0, 120)
          };
        }
      } catch (err) {
        if (err.code === 'ABORTED') throw err;
        // 该批次失败或超时 → 用本地引擎兜底，保证流程不中断
        Object.assign(verdicts, mockClassify(batch, config));
      }
      if (onProgress) onProgress({ done: Math.min((idx + 1) * BATCH, files.length), total: files.length, batch: idx + 1, batches: batches.length });
    }));
  }
  return verdicts;
}

/**
 * 流式调用（OpenAI 兼容 SSE），逐段回调 onChunk
 */
async function callLLMStream(config, messages, maxTokens = 800, options = {}) {
  const { signal, timeoutMs = 45000, onChunk } = options;
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(new Error('请求超时')), timeoutMs);
  const url = config.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${config.apiKey}` },
      body: JSON.stringify({ model: config.model, messages, temperature: 0.2, max_tokens: maxTokens, stream: true }),
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`API ${res.status}: ${await res.text().catch(() => '')}`);
    if (!res.body) throw new Error('当前接口不支持流式响应');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          const json = JSON.parse(data);
          const delta = json.choices?.[0]?.delta?.content || '';
          if (delta) {
            full += delta;
            if (onChunk) onChunk(delta);
          }
        } catch { /* 忽略无法解析的片段 */ }
      }
    }
    return full;
  } catch (err) {
    if (controller.signal.aborted) {
      if (signal?.aborted) throw abortedError('ABORTED', '已取消');
      throw abortedError('TIMEOUT', controller.signal.reason?.message || '请求超时');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** 设置页「测试连接」：用最小请求验证地址、Key、模型是否可用 */
async function testConnection(config) {
  if (!/^https?:\/\//i.test(String(config.baseUrl || ''))) {
    return { ok: false, error: '接口地址需要以 http:// 或 https:// 开头' };
  }
  if (!config.apiKey) return { ok: false, error: '请先填写 API Key' };
  const started = Date.now();
  try {
    const reply = await callLLM(config, [
      { role: 'system', content: '你是连接测试助手，只回复四个字：连接正常' },
      { role: 'user', content: 'ping' }
    ], 16, { timeoutMs: 12000 });
    return { ok: true, ms: Date.now() - started, reply: String(reply).trim().slice(0, 40) };
  } catch (err) {
    return { ok: false, error: String(err.message || err).slice(0, 160) };
  }
}

// ---------------- 统一入口 ----------------

async function classifyFiles(files, config, onProgress, options = {}) {
  if (!files.length) return {};
  const { signal } = options;
  if (signal?.aborted) throw abortedError('ABORTED', '已取消');
  const useAI = config.apiKey && !config.useMock;
  if (!useAI) {
    if (onProgress) onProgress({ done: files.length, total: files.length, mock: true });
    return mockClassify(files, config);
  }
  const limited = files.slice(0, config.aiMaxFiles || 300);
  const verdicts = await llmClassify(limited, config, onProgress, options);
  const fallback = mockClassify(files, config);
  // AI 没覆盖到的文件用本地引擎补齐
  for (const f of files) {
    if (!verdicts[f.path]) verdicts[f.path] = fallback[f.path];
  }
  return verdicts;
}

// ---------------- AI 助手（自然语言问答） ----------------

async function answerQuestion(question, files, config, options = {}) {
  const useAI = config.apiKey && !config.useMock;
  if (!useAI) return mockAnswer(question, files);
  if (options.signal?.aborted) throw abortedError('ABORTED', '已取消');

  // 取有代表性的样本（按大小取 Top 150）交给 AI
  const now = Date.now();
  const sample = [...files].sort((a, b) => b.size - a.size).slice(0, 150)
    .map(f => `${fmtSize(f.size)} ${f.path}（${Math.floor((now - f.mtime) / DAY)} 天未修改，${Math.floor(idleDays(f, now))} 天未使用）`);
  const messages = [
    { role: 'system', content: '你是"AI 电脑管家"助手。根据用户的磁盘文件清单回答问题、给出清理建议。回答用中文、简洁、最多 200 字，可以给出具体文件路径建议。' },
    { role: 'user', content: `文件清单（按大小排序 Top150）：\n${sample.join('\n')}\n\n用户问题：${question}` }
  ];

  // 优先流式输出；接口不支持或中途失败时退回一次性请求
  if (options.onChunk) {
    try {
      const streamed = await callLLMStream(config, messages, 800, {
        signal: options.signal,
        timeoutMs: 45000,
        onChunk: options.onChunk
      });
      if (streamed.trim()) return { text: streamed.trim(), mode: 'ai', streamed: true };
    } catch (err) {
      if (err.code === 'ABORTED') throw err;
    }
  }

  const content = await callLLM(config, messages, 800, { signal: options.signal, timeoutMs: 30000 });
  return { text: content.trim(), mode: 'ai' };
}

function mockAnswer(question, files) {
  const q = question.toLowerCase();
  const size = files.reduce((s, f) => s + f.size, 0);
  const top = [...files].sort((a, b) => b.size - a.size).slice(0, 5);
  const topLines = top.map(f => `• ${fmtSize(f.size)}｜${f.path}`).join('\n');

  if (/大文件|占用|最大/.test(q)) {
    return { text: `当前扫描共 ${files.length} 个文件，合计 ${fmtSize(size)}。最大的 5 个文件：\n${topLines}\n\n建议：优先确认这些大文件是否还需要，仅它们的 30% 就能显著释放空间。`, mode: 'mock' };
  }
  if (/缓存|临时|垃圾/.test(q)) {
    const cacheFiles = files.filter(f => /[\\\/](cache|temp|tmp|logs?)[\\\/]/i.test(f.path));
    const cacheSize = cacheFiles.reduce((s, f) => s + f.size, 0);
    return { text: `发现 ${cacheFiles.length} 个缓存/临时类文件，合计 ${fmtSize(cacheSize)}。这类文件属于"绿色可放心清理"，去【清理清单】页筛选绿色即可一键清入回收站。`, mode: 'mock' };
  }
  if (/安装包|安装程序|exe/.test(q)) {
    const inst = files.filter(f => /\.(exe|msi|zip)$/i.test(f.name));
    const instSize = inst.reduce((s, f) => s + f.size, 0);
    return { text: `发现 ${inst.length} 个安装包/压缩包，合计 ${fmtSize(instSize)}。软件安装成功后安装包即可删除（黄色级别，请确认后清理）。`, mode: 'mock' };
  }
  if (/腾出|释放|空间不够|c盘/.test(q)) {
    return { text: `想快速释放空间，按性价比排序：1️⃣ 清缓存/临时文件（零风险）；2️⃣ 清超过 3 个月的安装包；3️⃣ 处理最大的几个文件（见下）：\n${topLines}`, mode: 'mock' };
  }
  return { text: `当前扫描共 ${files.length} 个文件，合计 ${fmtSize(size)}。最大的几个文件：\n${topLines}\n\n你可以问我："哪些大文件可以删？""有多少缓存？""帮我腾出 5GB"`, mode: 'mock' };
}

module.exports = { classifyFiles, answerQuestion, mockClassify, testConnection, fmtSize, DEFAULT_RULES, callLLM };
