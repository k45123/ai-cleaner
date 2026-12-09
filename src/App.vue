<template>
  <div class="layout">
    <aside class="sidebar">
      <div class="logo">
        <img class="logo-img" :src="logoUrl" alt="" />
        <div>
          <div class="logo-title">AI 电脑管家</div>
          <div class="logo-sub">本地文件智能清理</div>
        </div>
      </div>
      <nav>
        <div v-for="group in navGroups" :key="group.label" class="nav-group">
          <div class="nav-group-label">{{ group.label }}</div>
          <div v-for="item in group.items" :key="item.key" class="nav-item"
               :class="{ active: state.view === item.key }"
               @click="actions.go(item.key)">
            <Icon :name="item.icon" :size="18" />
            <span class="nav-label">{{ item.label }}</span>
            <span v-if="item.key === 'clean' && pendingCount" class="badge">{{ pendingCount }}</span>
          </div>
        </div>
      </nav>
      <div class="sidebar-foot">
        <div class="mode-line">
          AI 模式：
          <span v-if="state.aiMode === 'ai'" class="tag green">大模型已接入</span>
          <span v-else-if="state.aiMode === 'mock'" class="tag yellow">本地规则</span>
          <span v-else class="tag red">未分析</span>
        </div>
        <div class="version-line">
          <span>AI 电脑管家</span>
          <span v-if="version">v{{ version }}</span>
        </div>
      </div>
    </aside>
    <main class="content">
      <Transition name="view" mode="out-in">
        <component :is="viewMap[state.view]" :key="state.view" />
      </Transition>
    </main>
  </div>
  <ToastHost />
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import { useStore } from './store'
import Icon from './components/Icon.vue'
import ToastHost from './components/ToastHost.vue'
import DashboardView from './views/DashboardView.vue'
import HomeView from './views/HomeView.vue'
import CleanView from './views/CleanView.vue'
import ToolsView from './views/ToolsView.vue'
import AssistantView from './views/AssistantView.vue'
import ReportView from './views/ReportView.vue'
import SettingsView from './views/SettingsView.vue'

const { state, stats, actions } = useStore()

// public 下的资源：动态绑定可避免 Vite 把它当模块解析，同时兼容打包后的 file:// 路径
const logoUrl = './app-icon.png'

const viewMap = {
  dashboard: DashboardView,
  home: HomeView,
  clean: CleanView,
  tools: ToolsView,
  assistant: AssistantView,
  report: ReportView,
  settings: SettingsView
}

const navGroups = [
  { label: '概览', items: [
    { key: 'dashboard', label: '总览首页', icon: 'grid' },
    { key: 'home', label: '体检首页', icon: 'activity' }
  ] },
  { label: '清理', items: [
    { key: 'clean', label: '清理清单', icon: 'trash' },
    { key: 'tools', label: '空间工具', icon: 'folder' },
    { key: 'report', label: '体检报告', icon: 'file' }
  ] },
  { label: '工具', items: [
    { key: 'assistant', label: 'AI 助手', icon: 'message' },
    { key: 'settings', label: '设置', icon: 'sliders' }
  ] }
]

const version = ref('')
const pendingCount = computed(() => stats.value ? stats.value.counts.green + stats.value.counts.yellow : 0)

onMounted(async () => {
  actions.init()
  try {
    const info = await window.api.appInfo?.()
    version.value = info?.version || ''
  } catch { /* 版本信息不可用时留空 */ }
})
</script>

<style scoped>
.layout { display: flex; height: 100vh; }
.sidebar {
  width: 224px;
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  padding: 20px 12px 14px;
}
.logo { display: flex; align-items: center; gap: 11px; padding: 0 8px 22px; }
.logo-img { width: 36px; height: 36px; border-radius: 10px; object-fit: cover; box-shadow: 0 3px 10px rgba(109, 63, 163, .22); }
.logo-title { font-weight: 700; font-size: 16px; }
.logo-sub { font-size: 11px; color: var(--text-2); }
nav { display: flex; flex-direction: column; gap: 14px; flex: 1; overflow-y: auto; }
.nav-group { display: flex; flex-direction: column; gap: 3px; }
.nav-group-label { font-size: 11px; font-weight: 600; color: var(--text-3); letter-spacing: .08em; padding: 0 14px 4px; }
.nav-item {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 10px 14px;
  border-radius: 10px;
  cursor: pointer;
  color: var(--text-2);
  font-weight: 500;
  transition: background .2s ease, color .2s ease, box-shadow .2s ease;
}
.nav-item:hover { background: var(--primary-light); color: var(--text); }
.nav-item.active { background: var(--primary-light); color: var(--primary); box-shadow: inset 3px 0 0 var(--primary); }
.nav-label { flex: 1; }
.badge {
  margin-left: auto;
  background: var(--red);
  color: var(--on-danger);
  border-radius: 6px;
  font-size: 11px;
  padding: 1px 7px;
}
.sidebar-foot { padding: 12px 10px 0; border-top: 1px solid var(--border); }
.mode-line { font-size: 12px; color: var(--text-2); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.version-line { display: flex; justify-content: space-between; font-size: 11px; color: var(--text-3); margin-top: 10px; }
.content { flex: 1; overflow-y: auto; padding: 28px 32px; position: relative; }
</style>
