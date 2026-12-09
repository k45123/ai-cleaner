<template>
  <div ref="chartEl" class="treemap"></div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import * as echarts from 'echarts'
import { fmtSize, useStore } from '../store'

const props = defineProps({
  files: { type: Array, default: () => [] },
  verdicts: { type: Object, default: () => ({}) }
})

const { actions } = useStore()
const chartEl = ref(null)
let chart = null

function buildData(files) {
  // 按前两级目录聚合，取 Top 40
  const groups = {}
  for (const f of files) {
    const parts = f.path.split(/[\\\/]/)
    const key = parts.slice(0, Math.min(3, parts.length - 1)).join('\\')
    if (!groups[key]) groups[key] = { size: 0, count: 0, worst: 'red' }
    groups[key].size += f.size
    groups[key].count++
    const v = props.verdicts[f.path]
    if (v && v.level === 'green') groups[key].worst = 'green'
    else if (v && v.level === 'yellow' && groups[key].worst === 'red') groups[key].worst = 'yellow'
  }
  const colors = { green: '#5d8f70', yellow: '#a57822', red: '#a94f57' }
  return Object.entries(groups)
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 40)
    .map(([key, g]) => ({
      name: key.split('\\').pop(),
      value: g.size,
      count: g.count,
      full: key,
      itemStyle: { color: colors[g.worst] }
    }))
}

function render() {
  if (!chart) return
  chart.setOption({
    tooltip: {
      formatter: (p) => `${p.data.full}<br/>${fmtSize(p.value)} · ${p.data.count} 个文件`
    },
    series: [{
      type: 'treemap',
      roam: false,
      nodeClick: false,
      breadcrumb: { show: false },
      label: { show: true, formatter: '{b}' },
      data: buildData(props.files)
    }]
  })
}

onMounted(() => {
  chart = echarts.init(chartEl.value)
  render()
  chart.on('click', () => actions.go('clean'))
  window.addEventListener('resize', () => chart && chart.resize())
})

watch(() => [props.files, props.verdicts], render, { deep: true })

onBeforeUnmount(() => { if (chart) { chart.dispose(); chart = null } })
</script>

<style scoped>
.treemap { height: 380px; width: 100%; }
</style>
