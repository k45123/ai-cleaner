<template>
  <div class="dashboard">
    <div class="page-head">
      <div>
        <h1>电脑总览</h1>
        <p class="sub">CPU、内存与磁盘状态一览，随时掌握电脑健康状况</p>
      </div>
      <button class="btn" :disabled="loading || scanning" @click="refreshAll">
        {{ loading ? '刷新中…' : '刷新信息' }}
      </button>
    </div>

    <div class="overview-grid">
      <section class="card panel">
        <div class="panel-label">处理器 CPU</div>
        <div class="panel-value">{{ info?.cpu?.usage ?? '--' }}<small>%</small></div>
        <div class="bar"><i :style="barStyle(info?.cpu?.usage)"></i></div>
        <div class="panel-meta">{{ info?.cpu?.model || '读取中…' }}</div>
        <div class="panel-foot">{{ info?.cpu?.cores || '--' }} 核 · 实时占用</div>
      </section>

      <section class="card panel">
        <div class="panel-label">内存</div>
        <div class="panel-value">{{ info?.memory?.percent ?? '--' }}<small>%</small></div>
        <div class="bar"><i :style="barStyle(info?.memory?.percent)"></i></div>
        <div class="panel-meta">{{ size(info?.memory?.used) }} / {{ size(info?.memory?.total) }}</div>
        <div class="panel-foot">可用 {{ size(info?.memory?.free) }}</div>
      </section>

      <section class="card panel">
        <div class="panel-label">C 盘容量</div>
        <div class="panel-value">{{ cDrive?.percent ?? '--' }}<small>%</small></div>
        <div class="bar"><i :style="barStyle(cDrive?.percent)"></i></div>
        <div class="panel-meta">{{ size(cDrive?.used) }} / {{ size(cDrive?.total) }}</div>
        <div class="panel-foot">剩余 {{ size(cDrive?.free) }}</div>
      </section>
    </div>

    <div class="section-grid">
      <section class="card section">
        <div class="section-head">
          <div>
            <h2>其他磁盘</h2>
            <p class="section-sub">除 C 盘外的本地磁盘使用情况</p>
          </div>
        </div>
        <div v-if="otherDrives.length" class="disk-list">
          <div v-for="d in otherDrives" :key="d.root" class="disk-row">
            <div class="disk-top">
              <b>{{ d.name }}</b>
              <span>{{ size(d.used) }} / {{ size(d.total) }}</span>
            </div>
            <div class="bar"><i :style="barStyle(d.percent)"></i></div>
            <div class="disk-foot">剩余 {{ size(d.free) }} · 已用 {{ d.percent }}%</div>
          </div>
        </div>
        <div v-else class="empty">未发现其他本地磁盘</div>
      </section>

      <section class="card section">
        <div class="section-head">
          <div>
            <h2>文件体检</h2>
            <p class="section-sub">继续已有的扫描与清理流程</p>
          </div>
        </div>
        <p class="quick-desc">
          按文件夹扫描，AI 判断哪些文件可清理，清理结果会生成体检报告。
          <template v-if="state.history.length">
            <br />累计已释放 <b>{{ fmtSize(totalFreed) }}</b> · 完成 {{ state.history.length }} 次清理
          </template>
        </p>
        <div class="quick-actions">
          <button class="btn primary" @click="actions.go('home')">开始体检</button>
          <button class="btn" @click="actions.go('clean')">查看清理清单</button>
        </div>
      </section>
    </div>

    <section class="card section junk-section">
      <div class="section-head">
        <div>
          <h2>垃圾清理</h2>
          <p class="section-sub">先扫描、再勾选确认；所有文件只移入回收站，可随时还原</p>
        </div>
        <div class="junk-actions">
          <button class="btn" :disabled="scanning || cleaning" @click="scanJunkItems()">
            {{ scanning ? '扫描中…' : (junk ? '重新扫描' : '扫描垃圾') }}
          </button>
          <button class="btn primary" :disabled="!selectedPaths.length || scanning || cleaning" @click="cleanSelected">
            {{ cleaning ? '清理中…' : '清理选中 (' + selectedPaths.length + ')' }}
          </button>
        </div>
      </div>

      <div v-if="cleanResult" class="result-line" :class="{ warn: cleanResult.failed.length }">
        已清理 {{ cleanResult.success.length }} 项，释放 {{ size(cleanResult.freed) }}
        <span v-if="cleanResult.failed.length"> · {{ cleanResult.failed.length }} 项失败（文件可能被占用）</span>
        <button class="link" @click="openRecycleBin">打开回收站还原</button>
      </div>

      <div v-if="junk" class="junk-summary">
        共发现 <b>{{ junk.totalCount }}</b> 项，合计 <b>{{ size(junk.totalSize) }}</b>
        <button class="link" @click="toggleAll">{{ allSelected ? '取消全选' : '全选' }}</button>
      </div>

      <div v-if="junk && junk.groups.length" class="junk-groups">
        <div v-for="g in junk.groups" :key="g.id" class="junk-group">
          <label class="group-head">
            <input type="checkbox" :checked="isGroupSelected(g)" @change="toggleGroup(g)" />
            <span class="group-title">{{ g.label }}</span>
            <span class="group-size">{{ g.count }} 项 · {{ size(g.size) }}</span>
          </label>
          <div class="group-note">
            {{ g.note }}<span v-if="g.capped"> · 每组最多展示 1500 项</span>
          </div>
          <ul v-if="g.items.length" class="junk-files">
            <li v-for="f in g.items.slice(0, 4)" :key="f.path">
              <label>
                <input type="checkbox" :value="f.path" v-model="selectedPaths" />
                <span class="file-name" :title="f.path">{{ f.name }}</span>
              </label>
              <span class="file-size">{{ size(f.size) }}</span>
            </li>
            <li v-if="g.items.length > 4" class="more">…… 以及另外 {{ g.items.length - 4 }} 项</li>
          </ul>
          <div v-else class="group-empty">未发现可清理文件</div>
        </div>
      </div>
      <div v-else-if="!scanning" class="empty">
        点击“扫描垃圾”开始扫描临时文件、浏览器缓存和缩略图缓存
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { fmtSize, actions, useStore } from '../store'
import { toast, openRecycleBin } from '../ui'

const { state } = useStore()
const info = ref(null)
const junk = ref(null)
const selectedPaths = ref([])
const loading = ref(false)
const scanning = ref(false)
const cleaning = ref(false)
const cleanResult = ref(null)

const totalFreed = computed(() => state.history.reduce((s, h) => s + (h.freed || 0), 0))

const cDrive = computed(() => (info.value?.disks || []).find(d => d.name === 'C:') || null)
const otherDrives = computed(() => (info.value?.disks || []).filter(d => d.name !== 'C:'))
const allSelected = computed(() => {
  const all = junk.value?.groups.flatMap(g => g.items.map(i => i.path)) || []
  return all.length > 0 && all.every(p => selectedPaths.value.includes(p))
})

function size(v) {
  return fmtSize(Number(v) || 0)
}

function barStyle(pct) {
  const n = Math.max(0, Math.min(100, Number(pct) || 0))
  const color = n >= 85 ? 'var(--red)' : n >= 65 ? 'var(--yellow)' : 'var(--primary)'
  return { width: n + '%', background: color }
}

async function loadInfo() {
  loading.value = true
  try {
    info.value = await window.api.getSystemInfo()
  } catch (e) {
    console.error('读取系统信息失败', e)
  } finally {
    loading.value = false
  }
}

async function scanJunkItems(options = {}) {
  scanning.value = true
  if (options.resetResult !== false) cleanResult.value = null
  try {
    junk.value = await window.api.scanJunk()
    selectedPaths.value = []
  } catch (e) {
    console.error('扫描垃圾失败', e)
  } finally {
    scanning.value = false
  }
}

async function cleanSelected() {
  if (!selectedPaths.value.length) return
  cleaning.value = true
  try {
    const result = await window.api.cleanJunk([...selectedPaths.value])
    cleanResult.value = result
    toast.success(`已清理 ${result.success.length} 项，释放 ${size(result.freed)}`, {
      action: { label: '打开回收站', onClick: openRecycleBin }
    })
    if (result.failed.length) toast.error(`${result.failed.length} 项未能清理，文件可能正被占用`)
    if (result.success.length) {
      await actions.recordHistory({
        source: 'junk',
        count: result.success.length,
        freed: result.freed,
        mode: 'junk',
        time: new Date().toLocaleString('zh-CN'),
        summary: `垃圾清理：临时文件与浏览器缓存共 ${result.success.length} 项`
      })
    }
    await Promise.all([scanJunkItems({ resetResult: false }), loadInfo()])
  } catch (e) {
    console.error('清理垃圾失败', e)
  } finally {
    cleaning.value = false
  }
}

async function refreshAll() {
  await Promise.all([loadInfo(), scanJunkItems()])
}

function toggleAll() {
  const all = junk.value?.groups.flatMap(g => g.items.map(i => i.path)) || []
  selectedPaths.value = allSelected.value ? [] : [...all]
}

function isGroupSelected(g) {
  return g.items.length > 0 && g.items.every(i => selectedPaths.value.includes(i.path))
}

function toggleGroup(g) {
  const paths = g.items.map(i => i.path)
  if (isGroupSelected(g)) {
    selectedPaths.value = selectedPaths.value.filter(p => !paths.includes(p))
  } else {
    selectedPaths.value = [...new Set([...selectedPaths.value, ...paths])]
  }
}

onMounted(refreshAll)
</script>

<style scoped>
.page-head { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 22px; }
.page-head h1 { font-size: 24px; margin-bottom: 6px; }
.sub { color: var(--text-2); font-size: 13px; }
.overview-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 18px; }
.panel { padding: 22px 24px; }
.panel-label { font-size: 13px; color: var(--text-2); margin-bottom: 10px; }
.panel-value { font-size: 34px; font-weight: 700; line-height: 1.1; margin-bottom: 14px; }
.panel-value small { font-size: 16px; margin-left: 2px; color: var(--text-2); }
.bar { height: 8px; background: var(--primary-light); border-radius: 6px; overflow: hidden; }
.bar i { display: block; height: 100%; border-radius: 6px; transition: width .4s ease; }
.panel-meta { font-size: 13px; margin-top: 12px; word-break: break-all; }
.panel-foot { font-size: 12px; color: var(--text-2); margin-top: 4px; }

.section-grid { display: grid; grid-template-columns: 1.5fr 1fr; gap: 16px; margin-bottom: 18px; }
.section { padding: 22px 24px; }
.section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.section-head h2 { font-size: 17px; margin-bottom: 6px; }
.section-sub { font-size: 12px; color: var(--text-2); }
.disk-list { display: flex; flex-direction: column; gap: 16px; margin-top: 18px; }
.disk-top { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 8px; }
.disk-top span { color: var(--text-2); }
.disk-foot { font-size: 12px; color: var(--text-2); margin-top: 6px; }
.quick-desc { font-size: 13px; color: var(--text-2); line-height: 1.7; margin: 18px 0 22px; }
.quick-desc b { color: var(--primary); }
.quick-actions { display: flex; gap: 10px; flex-wrap: wrap; }

.junk-section { margin-bottom: 8px; }
.junk-actions { display: flex; gap: 10px; flex-shrink: 0; }
.result-line { margin-top: 16px; padding: 10px 14px; border-radius: 10px; background: var(--green-bg); color: var(--green); font-size: 13px; }
.result-line.warn { background: var(--yellow-bg); color: var(--yellow); }
.junk-summary { margin: 18px 0 14px; padding: 10px 14px; border-radius: 10px; background: var(--bg); font-size: 13px; }
.junk-summary b { color: var(--primary); }
.link { border: none; background: none; color: var(--primary); cursor: pointer; font-size: 13px; margin-left: 14px; padding: 0; }
.junk-groups { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
.junk-group { background: var(--bg); border-radius: 12px; padding: 14px; }
.group-head { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.group-title { font-weight: 600; }
.group-size { margin-left: auto; font-size: 12px; color: var(--text-2); }
.group-note { font-size: 12px; color: var(--text-2); line-height: 1.6; margin: 10px 0; }
.junk-files { list-style: none; font-size: 12px; }
.junk-files li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 0; }
.junk-files label { display: flex; align-items: center; gap: 6px; min-width: 0; }
.file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.file-size { color: var(--text-2); flex-shrink: 0; }
.more { color: var(--text-2); }
.group-empty { font-size: 12px; color: var(--text-2); }
.empty { padding: 28px 0; text-align: center; color: var(--text-2); font-size: 13px; }
</style>
