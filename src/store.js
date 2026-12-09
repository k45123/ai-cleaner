import { reactive, computed } from 'vue'
import { applyTheme } from './theme'

// Vue 的 reactive 代理无法跨 contextBridge / IPC 克隆，调用 window.api 前转成普通数据
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))

// 渲染层兜底：主进程即使卡住，界面也不会永远停在等待状态
function withTimeout(promise, ms, fallback) {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(fallback), ms)
    Promise.resolve(promise).then(
      value => { clearTimeout(timer); resolve(value) },
      err => {
        clearTimeout(timer)
        resolve({ text: '出错了：' + (err?.message || String(err)), mode: 'error' })
      }
    )
  })
}

let taskSeq = 0
let scanTaskId = null
let analyzeTaskId = null
let askTaskId = null
let askChunkHandler = null
const nextTaskId = () => ++taskSeq

// 主进程推送流式片段，只交给当前这次提问
if (typeof window !== 'undefined' && window.api?.onAskChunk) {
  window.api.onAskChunk(({ id, delta }) => {
    if (askChunkHandler && id === askTaskId && delta) askChunkHandler(delta)
  })
}

export const LEVELS = {
  green: { label: '放心清', color: '#5d8f70' },
  yellow: { label: '需确认', color: '#a57822' },
  red: { label: '别动它', color: '#a94f57' }
}

export function fmtSize(bytes) {
  if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toFixed(2) + ' GB'
  if (bytes >= 1024 ** 2) return (bytes / 1024 ** 2).toFixed(1) + ' MB'
  if (bytes >= 1024) return (bytes / 1024).toFixed(0) + ' KB'
  return bytes + ' B'
}

export function fmtDate(ms) {
  if (!ms) return '未知'
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function fmtDateTime(ms) {
  if (!ms) return '未知'
  const d = new Date(ms)
  return `${fmtDate(ms)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const state = reactive({
  view: 'dashboard',
  // 扫描
  scanning: false,
  analyzing: false,
  progress: null,       // {scanned, current}
  aiProgress: null,     // {done, total}
  scanResult: null,     // {files, totalSize, rootSizes, skipped, durationMs, capped, maxFiles}
  verdicts: {},         // path -> {level, category, reason}
  aiMode: null,         // 'ai' | 'mock'
  scannedDirs: [],
  selectedDirs: [],
  // 清理
  cleaning: false,
  lastClean: null,      // {count, freed, aiSummary, mode, counts, time}
  history: [],          // 持久化的清理记录，最新在前
  // 从 AI 助手跳转到清理清单时携带的分类
  pendingCleanFilter: null,
  chat: [],
  config: null
})

export const stats = computed(() => {
  if (!state.scanResult) return null
  const counts = { green: 0, yellow: 0, red: 0 }
  const sizes = { green: 0, yellow: 0, red: 0 }
  for (const f of state.scanResult.files) {
    const v = state.verdicts[f.path] || { level: 'red' }
    const level = ['green', 'yellow', 'red'].includes(v.level) ? v.level : 'red'
    counts[level]++
    sizes[level] += f.size
  }
  return { counts, sizes, total: state.scanResult.totalSize, fileCount: state.scanResult.files.length }
})

// 把某个路径（文件或文件夹）从当前扫描结果中移除
function pruneIgnored(p) {
  if (!state.scanResult || !p) return
  const norm = p.toLowerCase().replace(/[\\/]+$/, '')
  state.scanResult.files = state.scanResult.files.filter(f => {
    const fp = f.path.toLowerCase()
    const hit = fp === norm || fp.startsWith(norm + '\\') || fp.startsWith(norm + '/')
    if (hit) delete state.verdicts[f.path]
    return !hit
  })
  state.scanResult.totalSize = state.scanResult.files.reduce((s, f) => s + f.size, 0)
}

export const actions = {
  async init() {
    state.config = await window.api.getConfig()
    if (!state.config.scanDirs.length) {
      state.config.scanDirs = await window.api.getDefaultDirs()
    }
    state.selectedDirs = [...new Set([...state.config.scanDirs, ...(state.config.customDirs || [])])]
    applyTheme(state.config.theme)
    try {
      state.history = await window.api.getHistory()
      // 重启后恢复上一次体检清理记录，报告页不再空白
      if (!state.lastClean) {
        state.lastClean = state.history.find(h => h.source !== 'junk') || null
      }
    } catch {
      state.history = []
    }
  },

  async saveConfig(cfg) {
    state.config = await window.api.setConfig(plain(cfg))
    return state.config
  },

  async setTheme(mode) {
    applyTheme(mode)
    state.config = await window.api.setConfig(plain({ ...state.config, theme: mode }))
  },

  async scan() {
    state.scanning = true
    state.scanResult = null
    state.verdicts = {}
    state.aiMode = null
    state.progress = null
    state.scannedDirs = [...state.selectedDirs]
    scanTaskId = nextTaskId()
    try {
      window.api.onScanProgress(p => { state.progress = p })
      const result = await window.api.startScan(plain(state.selectedDirs), scanTaskId, {
        ignorePaths: [...(state.config?.ignoredPaths || [])],
        maxDepth: state.config?.scanMaxDepth,
        maxFiles: state.config?.scanMaxFiles
      })
      state.progress = null
      if (result.cancelled) return
      // 分析完成后才发布结果，避免清单提前显示“未分析”的兜底分类
      try {
        await actions.analyze(result.files)
      } catch (e) {
        state.verdicts = {}
        state.aiMode = 'mock'
      } finally {
        state.scanResult = result
      }
    } finally {
      state.scanning = false
      state.progress = null
      scanTaskId = null
    }
  },

  async analyze(files) {
    const target = files || state.scanResult?.files || []
    if (!target.length) return
    state.analyzing = true
    state.aiProgress = null
    state.verdicts = {}
    analyzeTaskId = nextTaskId()
    try {
      window.api.onAiProgress(p => { state.aiProgress = p })
      const res = await window.api.analyze(plain(target), analyzeTaskId)
      state.verdicts = res.verdicts
      state.aiMode = res.cancelled ? 'mock' : res.mode
    } finally {
      state.analyzing = false
      state.aiProgress = null
      analyzeTaskId = null
    }
  },

  async cancelScan() {
    if (scanTaskId) await window.api.cancelTask?.('scan', scanTaskId)
    if (analyzeTaskId) await window.api.cancelTask?.('analyze', analyzeTaskId)
  },

  async clean(paths) {
    if (!paths.length) return { count: 0, freed: 0 }
    // 清理前先快照分类数量，报告里展示的才是“本次清理时”的判定结果
    const snapshot = stats.value
      ? { green: stats.value.counts.green, yellow: stats.value.counts.yellow, red: stats.value.counts.red }
      : { green: 0, yellow: 0, red: 0 }
    state.cleaning = true
    try {
      const res = await window.api.clean(plain(paths))
      const record = {
        count: res.success.length,
        failed: res.failed.length,
        freed: res.freed,
        aiSummary: actions.buildSummary(),
        mode: state.aiMode,
        time: new Date().toLocaleString('zh-CN'),
        at: Date.now(),
        counts: snapshot,
        source: 'scan'
      }
      state.lastClean = record
      // 从扫描结果中移除已清理文件，刷新统计
      const removed = new Set(res.success)
      if (state.scanResult) {
        state.scanResult.files = state.scanResult.files.filter(f => !removed.has(f.path))
        state.scanResult.totalSize = state.scanResult.files.reduce((s, f) => s + f.size, 0)
        for (const p of removed) delete state.verdicts[p]
      }
      actions.recordHistory(record)
      return record
    } finally {
      state.cleaning = false
    }
  },

  async recordHistory(record) {
    try {
      state.history = await window.api.addHistory(plain(record))
    } catch { /* 历史写入失败不影响清理结果 */ }
  },

  async ignorePath(p) {
    const list = [...new Set([...(state.config.ignoredPaths || []), p])]
    state.config = await window.api.setConfig(plain({ ...state.config, ignoredPaths: list }))
    pruneIgnored(p)
  },

  async unignorePath(p) {
    const list = (state.config.ignoredPaths || []).filter(x => x !== p)
    state.config = await window.api.setConfig(plain({ ...state.config, ignoredPaths: list }))
  },

  async clearHistory() {
    state.history = await window.api.clearHistory()
    state.lastClean = null
  },

  buildSummary() {
    const s = stats.value
    if (!s) return ''
    return `共扫描 ${s.fileCount} 个文件，AI 判定绿色可清理 ${s.counts.green} 项（${fmtSize(s.sizes.green)}）、黄色待确认 ${s.counts.yellow} 项（${fmtSize(s.sizes.yellow)}）、红色受保护 ${s.counts.red} 项。`
  },

  async ask(question, onDelta) {
    const files = state.scanResult?.files || []
    askTaskId = nextTaskId()
    const id = askTaskId
    askChunkHandler = onDelta || null
    const timeoutResult = {
      text: '请求超时（60 秒），已停止等待。请检查网络，或在设置中改用本地规则引擎。',
      mode: 'error',
      cancelled: true
    }
    try {
      const res = await withTimeout(window.api.ask(question, plain(files), id), 60000, timeoutResult)
      if (res === timeoutResult) window.api.cancelTask?.('ask', id)
      if (askTaskId !== id) return { text: '已取消本次提问。', mode: 'cancel', cancelled: true }
      return res
    } finally {
      if (askTaskId === id) {
        askTaskId = null
        askChunkHandler = null
      }
    }
  },

  async cancelAsk() {
    if (askTaskId) await window.api.cancelTask?.('ask', askTaskId)
  },

  go(view) { state.view = view },

  goClean(filter) {
    state.pendingCleanFilter = filter || null
    state.view = 'clean'
  }
}

export function useStore() { return { state, stats, actions } }
