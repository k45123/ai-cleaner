import { createApp } from 'vue'
import App from './App.vue'
import './styles.css'

const rippleSelector = '.btn, .nav-item, .dir-item, .row, .stat, .rc-cell, .chart-row, .report-card'

document.addEventListener('pointermove', (event) => {
  const el = event.target.closest?.(rippleSelector)
  if (!el) return
  const rect = el.getBoundingClientRect()
  el.style.setProperty('--mx', `${event.clientX - rect.left}px`)
  el.style.setProperty('--my', `${event.clientY - rect.top}px`)
}, { passive: true })

createApp(App).mount('#app')
