<template>
  <div class="report">
    <div v-if="!reportRecord && !state.history.length" class="empty card">
      <p>还没有清理记录。完成一次清理后，这里会生成可分享的体检报告卡片。</p>
    </div>

    <template v-if="reportRecord">
      <!-- 报告卡片（导出区域） -->
      <div class="report-card card" ref="reportCard">
        <div class="rc-head">
          <span class="rc-logo"></span>
          <div>
            <div class="rc-title">AI 电脑管家 · 清理体检报告</div>
            <div class="rc-time">{{ reportRecord.time }}</div>
          </div>
        </div>
        <div class="rc-hero">
          <div class="rc-freed">{{ fmtSize(reportRecord.freed) }}</div>
          <div class="rc-freed-label">本次释放磁盘空间</div>
        </div>
        <div class="rc-grid">
          <div class="rc-cell"><b>{{ reportRecord.count }}</b><span>清理文件数</span></div>
          <div class="rc-cell"><b>{{ greenCount }}</b><span>AI 判定放心清</span></div>
          <div class="rc-cell"><b>{{ yellowCount }}</b><span>需人工确认</span></div>
          <div class="rc-cell"><b>{{ redCount }}</b><span>AI 保护文件</span></div>
        </div>
        <div class="rc-summary">{{ reportRecord.aiSummary }}</div>
        <div class="rc-foot">
          <span>全程移入系统回收站 · 可随时还原</span>
          <span>{{ reportRecord.mode === 'ai' ? '大模型语义分析' : '本地规则引擎' }}</span>
        </div>
      </div>

      <div class="rc-actions">
        <button class="btn primary" @click="exportReport" :disabled="exporting">
          {{ exporting ? '导出中…' : '导出报告图片（保存到桌面）' }}
        </button>
        <button class="btn" @click="actions.go('home')">继续体检</button>
      </div>
    </template>

    <!-- 历史记录：重启后依然保留，累计释放不会丢 -->
    <section v-if="state.history.length" class="history card">
      <div class="history-head">
        <div>
          <div class="history-title">清理历史</div>
          <div class="history-sub">累计释放 {{ fmtSize(totalFreed) }} · 共 {{ state.history.length }} 次清理</div>
        </div>
        <div class="history-actions">
          <button class="btn mini" :disabled="exportingHistory" @click="exportHistory">
            {{ exportingHistory ? '导出中…' : '导出 CSV' }}
          </button>
          <button class="btn mini" @click="clearHistory">清空</button>
        </div>
      </div>
      <div class="history-list">
        <div v-for="h in state.history.slice(0, 12)" :key="h.id || h.at" class="history-row">
          <span class="h-time">{{ h.time || fmtDateTime(h.at) }}</span>
          <span class="h-tag" :class="h.source === 'junk' ? 'junk' : 'scan'">
            {{ h.source === 'junk' ? '垃圾清理' : '文件体检' }}
          </span>
          <span class="h-count">{{ h.count || 0 }} 项</span>
          <span class="h-freed">{{ fmtSize(h.freed || 0) }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'
import { useStore, fmtSize, fmtDateTime } from '../store'
import { toast, confirmDialog } from '../ui'

const { state, stats, actions } = useStore()
const exporting = ref(false)
const exportingHistory = ref(false)
const reportCard = ref(null)

// 垃圾清理记录不进体检报告卡片，只在历史列表里展示
const reportRecord = computed(() => (
  state.lastClean && state.lastClean.source !== 'junk' ? state.lastClean : null
))
const snap = computed(() => reportRecord.value?.counts || stats.value?.counts || { green: 0, yellow: 0, red: 0 })

const greenCount = computed(() => snap.value.green)
const yellowCount = computed(() => snap.value.yellow)
const redCount = computed(() => snap.value.red)
const totalFreed = computed(() => state.history.reduce((s, h) => s + (h.freed || 0), 0))

async function exportReport() {
  exporting.value = true
  try {
    // 先让报告卡片完整进入可视区，再按元素矩形截图，避免把侧边栏和按钮一起截进去
    const el = reportCard.value
    let rect = null
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'auto' })
      await nextTick()
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
      const box = el.getBoundingClientRect()
      const pad = 12
      rect = {
        x: Math.max(0, box.left - pad),
        y: Math.max(0, box.top - pad),
        width: box.width + pad * 2,
        height: box.height + pad * 2
      }
    }
    const res = await window.api.exportReport(rect)
    if (res.ok) {
      toast.success('报告图片已保存到桌面', {
        action: { label: '打开所在文件夹', onClick: () => window.api.showItem(res.file) }
      })
    } else {
      toast.error('导出失败：' + res.error)
    }
  } catch (e) {
    toast.error('导出失败：' + (e.message || e))
  } finally {
    exporting.value = false
  }
}

async function exportHistory() {
  if (!state.history.length) return toast('暂无可导出的清理记录')
  exportingHistory.value = true
  try {
    const res = await window.api.exportHistory()
    if (res.ok) {
      toast.success(`已导出 ${res.count} 条记录（CSV）`, {
        action: { label: '打开所在文件夹', onClick: () => window.api.showItem(res.file) }
      })
    } else if (res.error !== '已取消') {
      toast.error('导出失败：' + res.error)
    }
  } catch (e) {
    toast.error('导出失败：' + (e.message || e))
  } finally {
    exportingHistory.value = false
  }
}

async function clearHistory() {
  const ok = await confirmDialog({
    title: '清空清理历史？',
    message: `将删除全部 ${state.history.length} 条清理记录，累计释放统计会归零。已清理的文件与回收站不受影响。`,
    confirmText: '清空历史',
    danger: true
  })
  if (!ok) return
  try {
    await actions.clearHistory()
    toast.success('清理历史已清空')
  } catch (e) {
    toast.error('清空失败：' + (e.message || e))
  }
}
</script>

<style scoped>
.empty { padding: 60px; text-align: center; color: var(--text-2); }
.report-card {
  max-width: 560px;
  margin: 10px auto;
  padding: 32px;
  background: linear-gradient(160deg, var(--surface) 0%, var(--primary-light) 100%);
}
.rc-head { display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }
.rc-logo {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  background: var(--primary);
  box-shadow: 0 3px 8px rgba(109, 63, 163, .26);
  flex-shrink: 0;
}
.rc-title { font-weight: 800; font-size: 17px; }
.rc-time { font-size: 12px; color: var(--text-2); }
.rc-hero { text-align: center; padding: 18px 0 22px; }
.rc-freed { font-size: 44px; font-weight: 800; color: var(--primary); }
.rc-freed-label { color: var(--text-2); margin-top: 6px; }
.rc-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
.rc-cell { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 14px 8px; text-align: center; }
.rc-cell b { display: block; font-size: 20px; }
.rc-cell span { font-size: 12px; color: var(--text-2); }
.rc-summary {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 16px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
  margin-bottom: 18px;
  user-select: text;
}
.rc-foot { display: flex; justify-content: space-between; font-size: 12px; color: var(--text-2); }
.rc-actions { display: flex; justify-content: center; gap: 12px; margin-top: 20px; }

.history { margin-top: 24px; padding: 20px 24px; }
.history-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.history-title { font-weight: 700; font-size: 15px; }
.history-sub { font-size: 12px; color: var(--text-2); margin-top: 4px; }
.history-actions { display: flex; gap: 8px; flex-shrink: 0; }
.btn.mini { font-size: 12px; padding: 5px 12px; }
.history-list { margin-top: 10px; }
.history-row { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px dashed var(--border); font-size: 12px; }
.history-row:last-child { border-bottom: none; }
.h-time { color: var(--text-2); width: 150px; flex-shrink: 0; }
.h-tag { border-radius: 6px; padding: 2px 8px; font-size: 11px; }
.h-tag.scan { background: var(--primary-light); color: var(--primary); }
.h-tag.junk { background: var(--green-bg); color: var(--green); }
.h-count { color: var(--text-2); }
.h-freed { margin-left: auto; font-weight: 700; color: var(--primary); }
</style>
