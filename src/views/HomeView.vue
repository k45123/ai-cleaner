<template>
  <div class="home">
    <!-- 未扫描：欢迎区 -->
    <div v-if="!state.scanResult && !state.scanning" class="hero card">
      <h1>AI 电脑管家</h1>
      <p class="hero-desc">大模型语义理解你的文件，像人一样判断"该不该删"。<br />绿色放心清 · 黄色需确认 · 红色受保护，全程只进回收站，可随时还原。</p>
      <div class="dir-box">
        <div class="dir-title">
          选择要体检的位置：
          <button class="btn mini" @click="pickDirs">+ 选择文件夹…</button>
        </div>
        <div class="dir-group">常用文件夹</div>
        <label v-for="d in allDirs" :key="d" class="dir-item">
          <input type="checkbox" :value="d" v-model="state.selectedDirs" />
          <span>{{ shortDir(d) }}</span>
        </label>
        <div class="dir-group">本地磁盘（整盘扫描会跳过系统目录，耗时较长，可能与上方目录重复）</div>
        <label v-for="d in driveDirs" :key="d" class="dir-item">
          <input type="checkbox" :value="d" v-model="state.selectedDirs" />
          <span>{{ d }}</span>
        </label>
        <template v-if="customDirs.length">
          <div class="dir-group">自定义文件夹</div>
          <div v-for="d in customDirs" :key="d" class="dir-item custom">
            <input type="checkbox" :value="d" v-model="state.selectedDirs" />
            <span :title="d">{{ d }}</span>
            <button class="remove-dir" title="移除" @click="removeCustom(d)">×</button>
          </div>
        </template>
      </div>
      <button class="btn primary large" :disabled="!state.selectedDirs.length" @click="actions.scan()">
        {{ state.selectedDirs.length ? '开始体检' : '请先选择目录' }}
      </button>
    </div>

    <!-- 扫描中：进度卡片 + 骨架预览，减少空白等待感 -->
    <template v-else-if="state.scanning">
      <div class="hero card">
        <div class="spinner"></div>
        <h2>{{ state.analyzing ? 'AI 正在分析文件…' : '正在扫描磁盘…' }}</h2>
        <div class="scan-bar" :class="{ determinate: aiPercent !== null }">
          <div class="scan-bar-fill" :style="aiPercent !== null ? { width: aiPercent + '%' } : {}"></div>
        </div>
        <p class="progress-info" v-if="state.progress">已扫描 <b>{{ (state.progress.scanned || 0).toLocaleString() }}</b> 个文件<br /><span class="path">{{ state.progress.current }}</span></p>
        <p class="progress-info" v-else-if="aiPercent !== null">AI 已分析 <b>{{ state.aiProgress.done }}</b> / {{ state.aiProgress.total }} 个文件（{{ aiPercent }}%）</p>
        <p class="progress-info" v-else>{{ state.analyzing ? '正在汇总分析结果…' : '正在读取目录…' }}</p>
        <p class="elapsed">已用时 {{ fmtElapsed }}</p>
        <button class="btn cancel-btn" @click="cancelScan">取消{{ state.analyzing ? '分析' : '体检' }}</button>
      </div>

      <div class="skeleton" aria-hidden="true">
        <div class="sk-row">
          <div v-for="i in 5" :key="i" class="sk-card card">
            <span class="sk-line w40"></span>
            <span class="sk-line w70 big"></span>
          </div>
        </div>
        <div class="sk-chart card"></div>
      </div>
    </template>

    <!-- 结果 -->
    <template v-else>
      <div class="top-row">
        <div class="stat card">
          <div class="stat-label">扫描文件总数</div>
          <div class="stat-value">{{ stats.fileCount.toLocaleString() }}</div>
        </div>
        <div class="stat card">
          <div class="stat-label">总占用空间</div>
          <div class="stat-value">{{ fmtSize(stats.total) }}</div>
        </div>
        <div class="stat card green-b">
          <div class="stat-label">可放心清理</div>
          <div class="stat-value">{{ fmtSize(stats.sizes.green) }}</div>
          <div class="stat-sub">{{ stats.counts.green }} 个文件</div>
        </div>
        <div class="stat card yellow-b">
          <div class="stat-label">需要你确认</div>
          <div class="stat-value">{{ fmtSize(stats.sizes.yellow) }}</div>
          <div class="stat-sub">{{ stats.counts.yellow }} 个文件</div>
        </div>
        <div class="stat card red-b">
          <div class="stat-label">建议保留</div>
          <div class="stat-value">{{ fmtSize(stats.sizes.red) }}</div>
          <div class="stat-sub">{{ stats.counts.red }} 个文件</div>
        </div>
      </div>

      <div v-if="state.scanResult.capped" class="cap-warn card">
        已达单次扫描上限（{{ (state.scanResult.maxFiles || 30000).toLocaleString() }} 个文件），本次仅分析前 {{ stats.fileCount.toLocaleString() }} 个文件。建议缩小扫描范围或分多次体检。
      </div>

      <div class="chart-row card">
        <div class="chart-title">
          空间占用地图
          <span class="chart-tip">块越大 = 占用越大，点击进入清理清单</span>
        </div>
        <TreemapChart :files="state.scanResult.files" :verdicts="state.verdicts" />
      </div>

      <div class="action-row">
        <button class="btn primary" @click="actions.go('clean')">查看清理建议</button>
        <button class="btn" @click="rescan">重新扫描</button>
        <span v-if="state.scanResult.durationMs" class="scan-meta">
          耗时 {{ (state.scanResult.durationMs / 1000).toFixed(1) }}s · 扫描范围 {{ state.scannedDirs.length }} 个目录
        </span>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useStore, fmtSize } from '../store'
import TreemapChart from '../components/TreemapChart.vue'

const { state, stats, actions } = useStore()
const allDirs = ref([])
const driveDirs = ref([])
const customDirs = ref([])

// 扫描/分析计时：不依赖后端进度事件，始终有反馈
const elapsed = ref(0)
let elapsedTimer = null
watch(() => state.scanning, (on) => {
  if (on) {
    elapsed.value = 0
    elapsedTimer = setInterval(() => { elapsed.value += 1 }, 1000)
  } else {
    clearInterval(elapsedTimer)
    elapsedTimer = null
  }
}, { immediate: true })
onUnmounted(() => clearInterval(elapsedTimer))

const fmtElapsed = computed(() => {
  const s = elapsed.value
  if (s < 60) return `${s}s`
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`
})

// AI 分析有明确总数，可显示真实百分比；磁盘扫描总数未知，用不确定态动画
const aiPercent = computed(() => {
  const p = state.aiProgress
  if (!p || !p.total) return null
  return Math.min(100, Math.max(0, Math.round((p.done / p.total) * 100)))
})

onMounted(async () => {
  if (!state.config) await actions.init()
  const [dirs, drives] = await Promise.all([
    window.api.getDefaultDirs(),
    window.api.getDrives()
  ])
  allDirs.value = dirs
  driveDirs.value = drives
  customDirs.value = [...(state.config.customDirs || [])]
})

async function pickDirs() {
  const picked = await window.api.pickDirs()
  if (!picked.length) return
  for (const p of picked) {
    if (!customDirs.value.includes(p)) customDirs.value.push(p)
    if (!state.selectedDirs.includes(p)) state.selectedDirs.push(p)
  }
  await actions.saveConfig({ ...state.config, customDirs: [...customDirs.value] })
}

function removeCustom(p) {
  customDirs.value = customDirs.value.filter(d => d !== p)
  state.selectedDirs = state.selectedDirs.filter(d => d !== p)
  actions.saveConfig({ ...state.config, customDirs: [...customDirs.value] })
}

function shortDir(d) {
  const parts = d.split(/[\\\/]/)
  const name = parts[parts.length - 1]
  const home = parts.slice(0, -1).join('\\').replace(/^.*?[\\\/]Users[\\\/]/i, '用户\\')
  return `${name}（${home}）`
}

async function cancelScan() {
  try {
    await actions.cancelScan()
  } catch (e) {
    console.error('取消失败', e)
  }
}

function rescan() {
  state.scanResult = null
  state.verdicts = {}
  state.aiMode = null
}
</script>

<style scoped>
.hero { max-width: 640px; margin: 60px auto; padding: 48px; text-align: center; }
.hero h1 { margin: 0 0 8px; font-size: 26px; }
.hero-desc { color: var(--text-2); line-height: 1.8; margin-bottom: 24px; }
.dir-box { text-align: left; background: var(--bg); border-radius: 10px; padding: 16px 20px; margin-bottom: 24px; }
.dir-title { font-weight: 600; margin-bottom: 10px; }
.btn.mini { font-size: 12px; padding: 4px 10px; margin-left: 10px; }
.dir-item.custom span { flex: 1; word-break: break-all; }
.remove-dir { background: none; border: none; color: var(--red); font-size: 16px; cursor: pointer; line-height: 1; }
.dir-group { font-size: 12px; color: var(--text-2); font-weight: 600; margin: 10px 0 4px; line-height: 1.6; }
.dir-item { display: flex; align-items: center; gap: 8px; padding: 5px 0; cursor: pointer; }
.dir-item span { font-size: 13px; color: var(--text-2); }
.spinner {
  width: 44px; height: 44px;
  border: 4px solid var(--primary-light);
  border-top-color: var(--primary);
  border-radius: 50%;
  margin: 8px auto 20px;
  animation: spin 1s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.progress-info { color: var(--text-2); margin-top: 8px; }
.progress-info b { color: var(--primary); }
.cancel-btn { margin-top: 18px; }
.path { font-size: 12px; opacity: .7; word-break: break-all; }
.elapsed { font-size: 12px; color: var(--text-2); opacity: .8; margin-top: 6px; font-variant-numeric: tabular-nums; }

.scan-bar {
  height: 6px;
  border-radius: 99px;
  background: var(--primary-light);
  overflow: hidden;
  margin: 18px auto 4px;
  max-width: 420px;
  position: relative;
}
.scan-bar-fill {
  height: 100%;
  width: 38%;
  border-radius: 99px;
  background: linear-gradient(90deg, var(--primary), var(--primary-light));
  transition: width .3s ease;
}
.scan-bar:not(.determinate) .scan-bar-fill { animation: scan-slide 1.25s ease-in-out infinite; }
@keyframes scan-slide {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(360%); }
}

.skeleton { max-width: 900px; margin: 0 auto; }
.sk-row { display: grid; grid-template-columns: repeat(5, 1fr); gap: 14px; margin-bottom: 18px; }
.sk-card { padding: 18px 20px; display: flex; flex-direction: column; gap: 10px; }
.sk-line, .sk-chart {
  display: block;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--border) 25%, var(--primary-light) 50%, var(--border) 75%);
  background-size: 300% 100%;
  animation: shimmer 1.5s ease-in-out infinite;
}
.sk-line { height: 10px; }
.sk-line.big { height: 20px; }
.w40 { width: 40%; }
.w70 { width: 70%; }
.sk-chart { height: 300px; border-radius: 12px; }
@keyframes shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: 0 0; }
}

.top-row { display: grid; grid-template-columns: repeat(5, 1fr); gap: 14px; margin-bottom: 18px; }
.stat { padding: 18px 20px; }
.stat-label { font-size: 12px; color: var(--text-2); margin-bottom: 6px; }
.stat-value { font-size: 22px; font-weight: 700; }
.stat-sub { font-size: 12px; color: var(--text-2); margin-top: 4px; }
.green-b { border-top: 3px solid var(--green); }
.yellow-b { border-top: 3px solid var(--yellow); }
.red-b { border-top: 3px solid var(--red); }
.cap-warn {
  padding: 12px 18px;
  margin-bottom: 18px;
  background: var(--yellow-bg);
  border-color: #ecdcb8;
  color: var(--yellow);
  font-size: 13px;
  line-height: 1.7;
}

.chart-row { padding: 20px; margin-bottom: 18px; }
.chart-title { font-weight: 600; margin-bottom: 14px; }
.chart-tip { font-size: 12px; color: var(--text-2); font-weight: 400; margin-left: 10px; }
.chart-wrap { height: 380px; }
.action-row { display: flex; align-items: center; gap: 12px; }
.scan-meta { font-size: 12px; color: var(--text-2); margin-left: auto; }
</style>
