let mql = null
let listening = false

function ensureMql() {
  if (!mql) mql = window.matchMedia('(prefers-color-scheme: dark)')
  return mql
}

export function resolvedTheme(mode) {
  if (mode === 'dark' || mode === 'light') return mode
  return ensureMql().matches ? 'dark' : 'light'
}

/**
 * 应用主题：light | dark | system
 * 结果写入 <html data-theme>，CSS 通过 [data-theme="dark"] 覆盖变量
 */
export function applyTheme(mode) {
  const m = mode === 'dark' || mode === 'light' ? mode : 'system'
  const resolved = resolvedTheme(m)
  const root = document.documentElement
  root.dataset.theme = resolved
  root.dataset.themeMode = m
  root.style.colorScheme = resolved

  if (!listening) {
    listening = true
    ensureMql().addEventListener('change', () => {
      if (document.documentElement.dataset.themeMode === 'system') {
        const next = ensureMql().matches ? 'dark' : 'light'
        document.documentElement.dataset.theme = next
        document.documentElement.style.colorScheme = next
      }
    })
  }
  return resolved
}
