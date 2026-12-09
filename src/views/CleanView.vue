<template>
  <div class="clean">
    <div v-if="!state.scanResult" class="empty card">
      <p v-if="state.scanning || state.analyzing">
        {{ state.analyzing ? '正在分析文件，完成后这里会显示清理清单…' : '正在扫描磁盘，请稍候…' }}
      </p>
      <p v-else>还没有体检数据，请先到 <a @click="actions.go('home')">体检首页</a> 开始扫描。</p>
    </div>

    <template v-else>
      <!-- 智能安全方案：按规则先挑好，用户确认后再清 -->
      <div v-if="planGroups.length" class="plan card">
        <div class="plan-head">
          <div>
            <div class="plan-title">智能安全清理方案</div>
            <div class="plan-sub">按规则挑出可以放心清理的文件，确认无误后再执行；红色级别永远不会被选入</div>
          </div>
          <button class="plan-toggle" @click="planOpen = !planOpen">{{ planOpen ? '收起' : '展开' }}</button>
        </div>
        <template v-if="planOpen">
          <label v-for="g in planGroups" :key="g.id" class="plan-group">
            <input type="checkbox" v-model="planOn[g.id]" />
            <span class="plan-label">{{ g.label }}</span>
            <span class="plan-hint">{{ g.hint }}</span>
            <span class="plan-count">{{ g.count }} 项 · {{ fmtSize(g.size) }}</span>
          </label>
          <div class="plan-foot">
            <span>已选 <b>{{ planCount }}</b> 项 · 预计释放 {{ fmtSize(planSize) }}</span>
            <button class="btn primary" :disabled="!planCount" @click="applyPlan">选中这些文件</button>
          </div>
        </template>
      </div>

      <div class="toolbar card">
        <div class="filters">
          <button v-for="(lv, key) in LEVELS" :key="key" class="btn filter"
                  :class="{ primary: filter === key }" @click="filter = key">
            {{ lv.label }}
            <b>{{ levelCount(key) }}</b>
          </button>
          <input v-model="keyword" type="text" placeholder="搜索文件名…" class="search" />
          <select v-model="sortKey" class="sort" title="排序方式">
            <option value="size">占用从大到小</option>
            <option value="time">修改时间从新到旧</option>
            <option value="name">名称 A → Z</option>
          </select>
        </div>
        <div class="toolbar-right">
          <label class="sel-all">
            <input type="checkbox" :checked="allSelected" :disabled="filter === 'red'" @change="toggleAll" />
            全选当前分类
          </label>
          <button class="btn primary" :disabled="!selected.size || state.cleaning" @click="doClean">
            {{ state.cleaning ? '清理中…' : `清入回收站（${selected.size} 项 · ${fmtSize(selectedSize)}）` }}
          </button>
        </div>
      </div>

      <div v-if="levelNote" class="note card" :class="filter">
        {{ levelNote }}
      </div>

      <!-- 固定行高 + 窗口化渲染：几万条也只渲染可视区附近的行 -->
      <div class="list card" ref="listEl" @scroll="onScroll">
        <div class="list-inner" :style="{ height: listHeight + 'px' }">
          <div v-for="row in visibleRows" :key="row.f.path" class="row" :style="{ top: row.top + 'px' }">
            <input type="checkbox" :checked="selected.has(row.f.path)"
                   :disabled="state.cleaning || filter === 'red'"
                   :title="filter === 'red' ? '受保护文件不支持清理' : '选择此文件'"
                   @change="toggle(row.f.path)" />
            <span class="tag" :class="verdict(row.f.path).level">{{ LEVELS[verdict(row.f.path).level].label }}</span>
            <div class="file-info">
              <div class="file-name" :title="row.f.path">{{ row.f.name }}</div>
              <div class="file-reason">{{ verdict(row.f.path).reason }}（{{ verdict(row.f.path).category }}）</div>
              <div class="file-path">{{ row.f.path }}</div>
            </div>
            <div class="file-meta">
              <div class="file-size">{{ fmtSize(row.f.size) }}</div>
              <div class="file-date">修改 {{ fmtDateTime(row.f.mtime) }}</div>
              <div class="file-date" title="取上次访问时间；若系统未更新则回退显示修改时间">
                上次使用 {{ fmtDateTime(row.f.atime || row.f.mtime) }}
              </div>
            </div>
            <div class="row-actions">
              <button class="icon-btn" title="在文件夹中显示" @click="showItem(row.f.path)">
                <Icon name="folder" :size="15" />
              </button>
              <button class="icon-btn" title="加入忽略名单，不再出现在清理建议里" @click="ignoreFile(row.f.path)">
                <Icon name="eye-off" :size="15" />
              </button>
            </div>
          </div>
        </div>
        <div v-if="!matched.length" class="no-result">该分类下没有文件</div>
      </div>
      <div class="list-meta">共 {{ matched.length }} 项 · 已选 {{ selected.size }} 项 · 可用搜索框缩小范围</div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch, reactive, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useStore, LEVELS, fmtSize, fmtDateTime } from '../store'
import { confirmDialog, toast, openRecycleBin } from '../ui'
import Icon from '../components/Icon.vue'

const { state, stats, actions } = useStore()
// 支持从 AI 助手直接跳到指定分类
const filter = ref(state.pendingCleanFilter || 'green')
state.pendingCleanFilter = null
const keyword = ref('')
const sortKey = ref('size')
const selected = ref(new Set())
const planOpen = ref(true)
const planOn = reactive({ green: true, installers: true })

// 虚拟滚动：行高固定，渲染窗口外的行不进入 DOM
const ROW_H = 80
const OVERSCAN = 6
const listEl = ref(null)
const scrollTop = ref(0)
const viewportH = ref(0)
let resizeObserver = null

const verdict = (p) => state.verdicts[p] || { level: 'red', category: '未分析', reason: '分析未完成，请重新扫描。' }

// 新一轮体检结果到来时，清掉上一轮的勾选、筛选和搜索条件
watch(() => state.scanResult, (val, old) => {
  if (val === old) return
  selected.value = new Set()
  filter.value = 'green'
  keyword.value = ''
  scrollTop.value = 0
  planOn.green = true
  planOn.installers = true
})

watch([filter, keyword, sortKey], () => {
  scrollTop.value = 0
  nextTick(() => { if (listEl.value) listEl.value.scrollTop = 0 })
})

const levelCount = (key) => stats.value ? stats.value.counts[key] : 0

const levelNote = computed(() => ({
  green: '这些是缓存、临时文件等可自动重建的内容，判定可以放心清理，将移入系统回收站（可还原）。',
  yellow: '这些文件无法确定是否有用（安装包、压缩包、超过 30 天未使用的大文件等），请逐项确认后手动勾选清理。',
  red: '文档/代码/配置类，或近 14 天仍在使用（按上次访问时间判断）的文件，建议保留。出于安全考虑，此列表不支持勾选清理。'
}[filter.value]))

const INSTALLER_RE = /\.(exe|msi)$/i
const DAY = 24 * 60 * 60 * 1000

const planGroups = computed(() => {
  if (!state.scanResult) return []
  const now = Date.now()
  const green = []
  const installers = []
  for (const f of state.scanResult.files) {
    const v = verdict(f.path)
    if (v.level === 'green') {
      green.push(f)
    } else if (v.level === 'yellow' && INSTALLER_RE.test(f.name)
      && now - Math.max(f.atime || 0, f.mtime || 0) > 30 * DAY) {
      installers.push(f)
    }
  }
  const sum = (arr) => arr.reduce((s, f) => s + f.size, 0)
  return [
    { id: 'green', label: '缓存与临时文件', hint: '程序会自动重建，零风险', files: green, count: green.length, size: sum(green) },
    { id: 'installers', label: '30 天前未使用的安装包', hint: '请确认软件已正常安装', files: installers, count: installers.length, size: sum(installers) }
  ].filter(g => g.count > 0)
})

const planCount = computed(() => planGroups.value.filter(g => planOn[g.id]).reduce((s, g) => s + g.count, 0))
const planSize = computed(() => planGroups.value.filter(g => planOn[g.id]).reduce((s, g) => s + g.size, 0))

function applyPlan() {
  const paths = planGroups.value.filter(g => planOn[g.id]).flatMap(g => g.files.map(f => f.path))
  selected.value = new Set(paths)
  toast.success(`已选中 ${paths.length} 项，预计释放 ${fmtSize(planSize.value)}，确认后点击“清入回收站”`)
}

const matched = computed(() => {
  if (!state.scanResult) return []
  const list = state.scanResult.files
    .filter(f => verdict(f.path).level === filter.value)
    .filter(f => !keyword.value || f.name.toLowerCase().includes(keyword.value.toLowerCase()))
  if (sortKey.value === 'name') return list.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  if (sortKey.value === 'time') return list.sort((a, b) => b.mtime - a.mtime)
  return list.sort((a, b) => b.size - a.size)
})

const listHeight = computed(() => matched.value.length * ROW_H)
const startIndex = computed(() => Math.max(0, Math.floor(scrollTop.value / ROW_H) - OVERSCAN))
const endIndex = computed(() => Math.min(
  matched.value.length,
  Math.ceil((scrollTop.value + viewportH.value) / ROW_H) + OVERSCAN
))
const visibleRows = computed(() => {
  const start = startIndex.value
  return matched.value.slice(start, endIndex.value).map((f, i) => ({ f, top: (start + i) * ROW_H }))
})

const allSelected = computed(() => matched.value.length > 0 && matched.value.every(f => selected.value.has(f.path)))

function onScroll(e) {
  scrollTop.value = e.target.scrollTop
}

function measure() {
  if (listEl.value) viewportH.value = listEl.value.clientHeight || 0
}

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(measure)
    if (listEl.value) resizeObserver.observe(listEl.value)
  }
})

watch(listEl, (el) => {
  if (el && resizeObserver) resizeObserver.observe(el)
  nextTick(measure)
})

onBeforeUnmount(() => {
  if (resizeObserver) resizeObserver.disconnect()
})

function toggle(p) {
  if (filter.value === 'red') return
  const s = new Set(selected.value)
  s.has(p) ? s.delete(p) : s.add(p)
  selected.value = s
}

function toggleAll(e) {
  if (filter.value === 'red') {
    e.target.checked = false
    return
  }
  selected.value = e.target.checked ? new Set(matched.value.map(f => f.path)) : new Set()
}

const selectedSize = computed(() => {
  if (!state.scanResult) return 0
  return state.scanResult.files.filter(f => selected.value.has(f.path)).reduce((s, f) => s + f.size, 0)
})

function showItem(p) {
  window.api.showItem(p)
}

async function ignoreFile(p) {
  await actions.ignorePath(p)
  const s = new Set(selected.value)
  s.delete(p)
  selected.value = s
  toast.success('已加入忽略名单，之后的体检不再提示这个文件')
}

async function doClean() {
  // 红色级别永不进入清理队列，即使此前在别的分类下被选中
  const paths = [...selected.value].filter(p => verdict(p).level !== 'red')
  if (!paths.length) return
  const ok = await confirmDialog({
    title: '确认清理',
    message: `确认将 ${paths.length} 项移入系统回收站？删除后可在回收站还原。`,
    confirmText: '移入回收站',
    cancelText: '再看看',
    danger: true
  })
  if (!ok) return
  const record = await actions.clean(paths)
  selected.value = new Set()
  toast.success(`已清理 ${record.count} 项，释放 ${fmtSize(record.freed)}`, {
    action: { label: '打开回收站', onClick: openRecycleBin }
  })
  if (record.failed) toast.error(`${record.failed} 项未能清理，文件可能正被占用`)
  actions.go('report')
}
</script>

<style scoped>
.empty { padding: 60px; text-align: center; color: var(--text-2); }
.empty a { color: var(--primary); cursor: pointer; }

.plan { padding: 18px 20px; margin-bottom: 14px; }
.plan-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.plan-title { font-weight: 700; font-size: 15px; }
.plan-sub { font-size: 12px; color: var(--text-2); margin-top: 4px; line-height: 1.7; }
.plan-toggle { border: none; background: none; color: var(--primary); font-size: 13px; cursor: pointer; padding: 2px 4px; }
.plan-group { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px dashed var(--border); cursor: pointer; }
.plan-label { font-weight: 600; font-size: 13px; }
.plan-hint { font-size: 12px; color: var(--text-2); }
.plan-count { margin-left: auto; font-size: 12px; color: var(--text-2); white-space: nowrap; }
.plan-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 14px; font-size: 13px; color: var(--text-2); }
.plan-foot b { color: var(--primary); font-size: 15px; }

.toolbar { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; margin-bottom: 14px; flex-wrap: wrap; gap: 12px; }
.filters { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.filter b { margin-left: 6px; color: inherit; opacity: .75; }
.search { width: 180px !important; }
.sort { border: 1px solid var(--border); background: var(--surface); border-radius: 10px; padding: 8px 10px; font-size: 13px; color: var(--text); outline: none; cursor: pointer; }
.sort:focus { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(109, 63, 163, .14); }
.toolbar-right { display: flex; align-items: center; gap: 16px; }
.sel-all { font-size: 13px; color: var(--text-2); display: flex; align-items: center; gap: 6px; cursor: pointer; }

.note { padding: 12px 18px; margin-bottom: 14px; font-size: 13px; }
.note.green { background: var(--green-bg); color: var(--green); }
.note.yellow { background: var(--yellow-bg); color: var(--yellow); }
.note.red { background: var(--red-bg); color: var(--red); }

.list {
  position: relative;
  overflow-y: auto;
  max-height: calc(100vh - 330px);
  min-height: 260px;
}
.list-inner { position: relative; }
.row {
  position: absolute;
  left: 0;
  right: 0;
  height: 80px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 20px;
  border-bottom: 1px solid var(--border);
}
.row:hover { background: var(--hover); }
.row input[type="checkbox"] { width: 16px; height: 16px; }
.row input[type="checkbox"]:disabled { cursor: not-allowed; opacity: .45; }
.file-info { flex: 1; min-width: 0; }
.file-name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.file-reason { font-size: 12px; color: var(--text-2); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.file-path { font-size: 11px; color: var(--text-3); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.file-meta { text-align: right; flex-shrink: 0; }
.file-size { font-weight: 700; color: var(--primary); }
.file-date { font-size: 12px; color: var(--text-2); margin-top: 2px; white-space: nowrap; }
.row-actions { display: flex; gap: 6px; flex-shrink: 0; opacity: 0; pointer-events: none; transition: opacity .15s ease; }
.row:hover .row-actions, .row:focus-within .row-actions { opacity: 1; pointer-events: auto; }
.icon-btn {
  width: 28px; height: 28px;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  border-radius: 8px;
  cursor: pointer;
  transition: color .15s ease, border-color .15s ease;
}
.icon-btn:hover { color: var(--primary); border-color: var(--primary); }
.no-result { padding: 50px; text-align: center; color: var(--text-2); }
.list-meta { font-size: 12px; color: var(--text-2); padding: 10px 4px 0; }
</style>
