<template>
  <div class="tools">
    <div class="page-head">
      <div>
        <h1>空间工具</h1>
        <p class="sub">大文件、重复文件与空文件夹，全部本地处理、不依赖 AI，清理仍然只进回收站</p>
      </div>
      <div class="scope">{{ scopeLabel }}</div>
    </div>

    <!-- 大文件 -->
    <section class="card section">
      <div class="section-head">
        <div>
          <h2>大文件 Top 100</h2>
          <p class="section-sub">按占用从大到小排列，数据来自最近一次体检</p>
        </div>
        <button class="btn" @click="actions.go('home')">{{ state.scanResult ? '重新体检' : '去体检' }}</button>
      </div>
      <div v-if="state.scanResult" class="big-summary">
        共 {{ bigFiles.length }} 个文件 · 合计 {{ fmtSize(bigTotal) }}
        <span v-if="bigFiles.length"> · 其中最大 {{ fmtSize(bigFiles[0].size) }}</span>
      </div>
      <div v-if="!state.scanResult" class="empty">还没有体检数据，先到体检首页扫描后这里会列出最占空间的文件。</div>
      <div v-else-if="!bigFiles.length" class="empty">本次扫描没有文件。</div>
      <div v-else class="big-list">
        <div v-for="f in bigFiles" :key="f.path" class="big-row">
          <div class="big-main">
            <div class="big-name" :title="f.path">{{ f.name }}</div>
            <div class="big-path" :title="f.path">{{ f.path }}</div>
          </div>
          <div class="big-size">{{ fmtSize(f.size) }}</div>
          <button class="icon-btn" title="在文件夹中显示" @click="showItem(f.path)"><Icon name="folder" :size="15" /></button>
          <button class="icon-btn" title="加入忽略名单" @click="ignoreFile(f.path)"><Icon name="eye-off" :size="15" /></button>
        </div>
      </div>
    </section>

    <!-- 重复文件 -->
    <section class="card section">
      <div class="section-head">
        <div>
          <h2>重复文件</h2>
          <p class="section-sub">按「大小 → 内容指纹 → 完整哈希」比对，只列出内容完全相同的文件</p>
        </div>
        <div class="head-actions">
          <button v-if="dupLoading" class="btn" @click="cancelDup">取消</button>
          <button class="btn" :disabled="dupLoading" @click="scanDup">{{ dupLoading ? '查重中…' : (dup ? '重新查重' : '开始查重') }}</button>
          <button class="btn primary" :disabled="!dupSelected.length || dupCleaning" @click="cleanDup">
            {{ dupCleaning ? '清理中…' : `清理副本（${dupSelected.length}）` }}
          </button>
        </div>
      </div>

      <div v-if="dupLoading" class="progress-block">
        <div class="progress-line">
          <div class="spinner small"></div>
          <span>{{ dupPhase }}</span>
          <span v-if="dupPercent !== null" class="pct">{{ dupPercent }}%</span>
          <span class="pct">{{ dupElapsed }}s</span>
        </div>
        <div class="scan-bar" :class="{ determinate: dupPercent !== null }">
          <div class="scan-bar-fill" :style="dupPercent !== null ? { width: dupPercent + '%' } : {}"></div>
        </div>
      </div>

      <template v-if="dup && !dupLoading">
        <div class="tool-summary">
          扫描 {{ dup.scannedFiles }} 个文件，发现 <b>{{ dup.groupCount }}</b> 组重复，可释放 <b>{{ fmtSize(dup.totalWasted) }}</b>
          <span v-if="dup.durationMs"> · 耗时 {{ (dup.durationMs / 1000).toFixed(1) }}s</span>
          <span v-if="dup.capped"> · 已限制比对数量，仅展示体积最大的重复组</span>
          <button v-if="dup.groups.length" class="link" @click="selectDupCopies">勾选所有副本（每组保留最新一份）</button>
        </div>
        <div v-if="!dup.groups.length" class="empty">没有发现内容相同的重复文件。</div>
        <div v-else class="dup-groups">
          <div v-for="g in dup.groups" :key="g.id" class="dup-group">
            <div class="dup-head">
              单个 {{ fmtSize(g.size) }} · {{ g.files.length }} 份 · 可释放 {{ fmtSize(g.wasted) }}
            </div>
            <label v-for="(f, i) in g.files" :key="f.path" class="dup-file">
              <input type="checkbox" :value="f.path" v-model="dupSelected" :disabled="i === 0" />
              <div class="dup-main">
                <div class="dup-name" :title="f.path">{{ f.name }}</div>
                <div class="dup-path" :title="f.path">{{ f.path }}</div>
              </div>
              <span class="dup-date">{{ fmtDate(f.mtime) }}</span>
              <span v-if="i === 0" class="keep-tag">保留最新</span>
              <span v-else class="dup-hint">副本</span>
            </label>
          </div>
        </div>
      </template>
      <div v-else-if="!dupLoading" class="empty">点击“开始查重”，扫描最近一次体检的目录。</div>
    </section>

    <!-- 空文件夹 -->
    <section class="card section">
      <div class="section-head">
        <div>
          <h2>空文件夹</h2>
          <p class="section-sub">目录内没有任何文件或子目录；清理时只移入回收站，可随时还原</p>
        </div>
        <div class="head-actions">
          <button class="btn" :disabled="emptyLoading" @click="scanEmpty">{{ emptyLoading ? '扫描中…' : (empty ? '重新扫描' : '扫描空文件夹') }}</button>
          <button class="btn primary" :disabled="!emptySelected.length || emptyCleaning" @click="cleanEmpty">
            {{ emptyCleaning ? '清理中…' : `清理空文件夹（${emptySelected.length}）` }}
          </button>
        </div>
      </div>

      <div v-if="emptyLoading" class="progress-line"><div class="spinner small"></div>正在扫描目录…</div>

      <template v-if="empty && !emptyLoading">
        <div class="tool-summary">
          发现 <b>{{ empty.dirs.length }}</b> 个空文件夹
          <span v-if="empty.capped"> · 已达单次扫描上限，仅展示前 {{ empty.dirs.length }} 个</span>
          <button v-if="empty.dirs.length" class="link" @click="selectAllEmpty">全选</button>
        </div>
        <div v-if="!empty.dirs.length" class="empty">没有发现空文件夹。</div>
        <div v-else class="empty-list">
          <label v-for="d in empty.dirs" :key="d.path" class="empty-item">
            <input type="checkbox" :value="d.path" v-model="emptySelected" />
            <span class="empty-path" :title="d.path">{{ d.path }}</span>
          </label>
        </div>
      </template>
      <div v-else-if="!emptyLoading" class="empty">点击“扫描空文件夹”，检查最近一次体检的目录。</div>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useStore, fmtSize, fmtDate } from '../store'
import { confirmDialog, toast, openRecycleBin } from '../ui'
import Icon from '../components/Icon.vue'

const { state, actions } = useStore()

const dup = ref(null)
const dupSelected = ref([])
const dupLoading = ref(false)
const dupCleaning = ref(false)
const dupProgress = ref(null)
const dupTaskId = ref(null)

const empty = ref(null)
const emptySelected = ref([])
const emptyLoading = ref(false)
const emptyCleaning = ref(false)
const emptyTaskId = ref(null)

let taskSeq = 0

const scopeLabel = computed(() => {
  const n = state.scannedDirs.length
  if (n) return `扫描范围：最近体检的 ${n} 个目录`
  return '扫描范围：默认文件夹（尚未体检）'
})

const bigFiles = computed(() => {
  if (!state.scanResult) return []
  return [...state.scanResult.files].sort((a, b) => b.size - a.size).slice(0, 100)
})
const bigTotal = computed(() => bigFiles.value.reduce((s, f) => s + f.size, 0))

const dupPhase = computed(() => {
  const p = dupProgress.value
  if (!p) return '准备中…'
  if (p.phase === 'scan') return `正在扫描文件 ${p.scanned || 0} 个`
  if (p.phase === 'hash') return `正在比对文件内容 ${p.done}/${p.total}`
  if (p.phase === 'verify') return `正在确认重复 ${p.done}/${p.total}`
  return '处理中…'
})

// 扫描阶段没有总数，显示不确定态动画；比对/确认阶段按 done/total 显示真实百分比
const dupPercent = computed(() => {
  const p = dupProgress.value
  if (!p || !p.total || !p.done || p.phase === 'scan') return null
  return Math.min(100, Math.max(0, Math.round((p.done / p.total) * 100)))
})

const dupElapsed = ref(0)
let dupTimer = null
watch(dupLoading, (on) => {
  clearInterval(dupTimer)
  dupTimer = null
  if (!on) return
  dupElapsed.value = 0
  dupTimer = setInterval(() => { dupElapsed.value += 1 }, 1000)
})
onUnmounted(() => clearInterval(dupTimer))

async function targetDirs() {
  if (!state.config) await actions.init()
  const dirs = state.scannedDirs.length ? state.scannedDirs : (state.config?.scanDirs || [])
  if (dirs.length) return [...dirs]
  try {
    return await window.api.getDefaultDirs()
  } catch {
    return []
  }
}

function showItem(p) {
  window.api.showItem(p)
}

async function ignoreFile(p) {
  await actions.ignorePath(p)
  toast.success('已加入忽略名单，之后不再提示这个文件')
}

async function scanDup() {
  const dirs = await targetDirs()
  if (!dirs.length) {
    toast.error('没有可扫描的目录，请先在体检首页选择目录')
    return
  }
  dupLoading.value = true
  dup.value = null
  dupSelected.value = []
  dupProgress.value = null
  const id = ++taskSeq
  dupTaskId.value = id
  try {
    const res = await window.api.scanDuplicates(dirs, id)
    if (res.cancelled) {
      toast('已取消查重')
      return
    }
    dup.value = res
    if (res.groups.length) {
      toast.success(`发现 ${res.groupCount} 组重复文件，可释放 ${fmtSize(res.totalWasted)}`)
    } else {
      toast.success('没有发现重复文件')
    }
  } catch (e) {
    toast.error('查重失败：' + (e.message || e))
  } finally {
    dupLoading.value = false
    dupProgress.value = null
    dupTaskId.value = null
  }
}

async function cancelDup() {
  if (dupTaskId.value) await window.api.cancelTask?.('dupes', dupTaskId.value)
}

function selectDupCopies() {
  const paths = []
  for (const g of dup.value?.groups || []) {
    paths.push(...g.files.slice(1).map(f => f.path))
  }
  dupSelected.value = paths
}

async function cleanDup() {
  if (!dupSelected.value.length) return
  const ok = await confirmDialog({
    title: '清理重复文件',
    message: `将 ${dupSelected.value.length} 个重复副本移入系统回收站，每组保留最新一份。`,
    confirmText: '移入回收站',
    cancelText: '取消',
    danger: true
  })
  if (!ok) return
  dupCleaning.value = true
  try {
    const res = await window.api.cleanTools([...dupSelected.value], 'dupes')
    toast.success(`已清理 ${res.success.length} 个重复文件，释放 ${fmtSize(res.freed)}`, {
      action: { label: '打开回收站', onClick: openRecycleBin }
    })
    if (res.failed.length) toast.error(`${res.failed.length} 项被跳过：${res.failed[0].error}`)
    if (dup.value) {
      const removed = new Set(res.success)
      dup.value.groups = dup.value.groups
        .map(g => ({ ...g, files: g.files.filter(f => !removed.has(f.path)) }))
        .filter(g => g.files.length > 1)
      dup.value.totalWasted = dup.value.groups.reduce((s, g) => s + g.wasted, 0)
      dup.value.groupCount = dup.value.groups.length
    }
    dupSelected.value = []
  } catch (e) {
    toast.error('清理失败：' + (e.message || e))
  } finally {
    dupCleaning.value = false
  }
}

async function scanEmpty() {
  const dirs = await targetDirs()
  if (!dirs.length) {
    toast.error('没有可扫描的目录，请先在体检首页选择目录')
    return
  }
  emptyLoading.value = true
  empty.value = null
  emptySelected.value = []
  const id = ++taskSeq
  emptyTaskId.value = id
  try {
    const res = await window.api.scanEmptyDirs(dirs, id)
    if (res.cancelled) {
      toast('已取消扫描')
      return
    }
    empty.value = res
    if (res.dirs.length) toast.success(`发现 ${res.dirs.length} 个空文件夹`)
    else toast.success('没有发现空文件夹')
  } catch (e) {
    toast.error('扫描失败：' + (e.message || e))
  } finally {
    emptyLoading.value = false
    emptyTaskId.value = null
  }
}

function selectAllEmpty() {
  emptySelected.value = (empty.value?.dirs || []).map(d => d.path)
}

async function cleanEmpty() {
  if (!emptySelected.value.length) return
  const ok = await confirmDialog({
    title: '清理空文件夹',
    message: `将 ${emptySelected.value.length} 个空文件夹移入系统回收站，可随时还原。`,
    confirmText: '移入回收站',
    cancelText: '取消',
    danger: true
  })
  if (!ok) return
  emptyCleaning.value = true
  try {
    const res = await window.api.cleanTools([...emptySelected.value], 'empties')
    toast.success(`已清理 ${res.success.length} 个空文件夹`, {
      action: { label: '打开回收站', onClick: openRecycleBin }
    })
    if (res.failed.length) toast.error(`${res.failed.length} 项被跳过：${res.failed[0].error}`)
    if (empty.value) {
      const removed = new Set(res.success)
      empty.value.dirs = empty.value.dirs.filter(d => !removed.has(d.path))
    }
    emptySelected.value = []
  } catch (e) {
    toast.error('清理失败：' + (e.message || e))
  } finally {
    emptyCleaning.value = false
  }
}

onMounted(async () => {
  if (!state.config) await actions.init()
  window.api.onToolsProgress(p => {
    if (dupLoading.value) dupProgress.value = p
  })
})
</script>

<style scoped>
.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 22px; }
.page-head h1 { font-size: 24px; margin-bottom: 6px; }
.sub { color: var(--text-2); font-size: 13px; }
.scope { font-size: 12px; color: var(--text-2); background: var(--surface); border: 1px solid var(--border); border-radius: 999px; padding: 6px 12px; white-space: nowrap; }

.section { padding: 22px 24px; margin-bottom: 18px; }
.section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.section-head h2 { font-size: 17px; margin-bottom: 6px; }
.section-sub { font-size: 12px; color: var(--text-2); line-height: 1.7; }
.head-actions { display: flex; gap: 10px; flex-shrink: 0; flex-wrap: wrap; }
.empty { padding: 32px 0; text-align: center; color: var(--text-2); font-size: 13px; }
.progress-line { display: flex; align-items: center; gap: 10px; margin-top: 16px; font-size: 13px; color: var(--text-2); }
.progress-block { margin-top: 16px; }
.progress-block .progress-line { margin-top: 0; }
.pct { margin-left: auto; font-variant-numeric: tabular-nums; font-size: 12px; }
.pct + .pct { margin-left: 12px; }
.scan-bar {
  height: 6px;
  border-radius: 99px;
  background: var(--primary-light);
  overflow: hidden;
  margin-top: 10px;
  position: relative;
}
.scan-bar-fill {
  height: 100%;
  width: 38%;
  border-radius: 99px;
  background: linear-gradient(90deg, var(--primary), #a98ad0);
  transition: width .3s ease;
}
.scan-bar:not(.determinate) .scan-bar-fill { animation: scan-slide 1.25s ease-in-out infinite; }
@keyframes scan-slide {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(360%); }
}
.spinner.small { width: 16px; height: 16px; border-width: 2px; margin: 0; }
.spinner { border: 2px solid var(--primary-light); border-top-color: var(--primary); border-radius: 50%; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.big-summary { margin-top: 16px; font-size: 13px; color: var(--text-2); }
.big-summary b { color: var(--primary); }
.big-list { margin-top: 12px; }
.big-row { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--border); }
.big-row:last-child { border-bottom: none; }
.big-main { flex: 1; min-width: 0; }
.big-name { font-weight: 600; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.big-path { font-size: 11px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.big-size { font-weight: 700; color: var(--primary); font-size: 13px; white-space: nowrap; }
.icon-btn {
  width: 28px; height: 28px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--border); background: var(--surface); color: var(--text-2);
  border-radius: 8px; cursor: pointer;
}
.icon-btn:hover { color: var(--primary); border-color: var(--primary); }

.tool-summary { margin: 16px 0 12px; padding: 10px 14px; border-radius: 10px; background: var(--bg); font-size: 13px; color: var(--text-2); line-height: 1.7; }
.tool-summary b { color: var(--primary); }
.link { border: none; background: none; color: var(--primary); cursor: pointer; font-size: 13px; padding: 0; margin-left: 12px; }
.link:hover { text-decoration: underline; }

.dup-groups { max-height: 480px; overflow-y: auto; }
.dup-group { border: 1px solid var(--border); border-radius: 10px; padding: 10px 14px; margin-bottom: 10px; }
.dup-head { font-size: 12px; color: var(--text-2); margin-bottom: 6px; }
.dup-file { display: flex; align-items: center; gap: 10px; padding: 6px 0; cursor: pointer; }
.dup-file input[type="checkbox"]:disabled { cursor: not-allowed; opacity: .5; }
.dup-main { flex: 1; min-width: 0; }
.dup-name { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dup-path { font-size: 11px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.dup-date { font-size: 12px; color: var(--text-2); white-space: nowrap; }
.keep-tag { font-size: 11px; color: var(--green); background: var(--green-bg); border-radius: 6px; padding: 2px 7px; white-space: nowrap; }
.dup-hint { font-size: 11px; color: var(--text-2); width: 42px; text-align: right; }

.empty-list { max-height: 360px; overflow-y: auto; }
.empty-item { display: flex; align-items: center; gap: 10px; padding: 7px 0; border-bottom: 1px dashed var(--border); cursor: pointer; }
.empty-item:last-child { border-bottom: none; }
.empty-path { font-size: 12px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
