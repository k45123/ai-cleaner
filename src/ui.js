import { reactive, ref } from 'vue'

let seq = 0

export const toasts = reactive([])

export function dismissToast(id) {
  const i = toasts.findIndex(t => t.id === id)
  if (i !== -1) toasts.splice(i, 1)
}

/**
 * 全局轻提示
 * @param {string} text 文案
 * @param {{type?: 'info'|'success'|'error', duration?: number, action?: {label: string, onClick: Function}}} opts
 */
export function toast(text, opts = {}) {
  const id = ++seq
  const duration = opts.duration ?? (opts.action ? 6000 : 3600)
  toasts.push({ id, text, type: opts.type || 'info', action: opts.action || null })
  // 最多保留 4 条，避免堆叠遮挡
  while (toasts.length > 4) toasts.shift()
  if (duration) setTimeout(() => dismissToast(id), duration)
  return id
}

toast.success = (text, opts) => toast(text, { ...opts, type: 'success' })
toast.error = (text, opts) => toast(text, { ...opts, type: 'error', duration: opts?.duration ?? 5000 })

export const dialog = ref(null)
let resolver = null

export function confirmDialog(options = {}) {
  // 同时只保留一个确认框，先前的按取消处理
  if (resolver) answerDialog(false)
  dialog.value = {
    title: '确认操作',
    message: '',
    confirmText: '确定',
    cancelText: '取消',
    danger: false,
    ...options
  }
  return new Promise(resolve => { resolver = resolve })
}

export function answerDialog(ok) {
  const resolve = resolver
  resolver = null
  dialog.value = null
  if (resolve) resolve(ok)
}

/** 打开系统回收站，方便用户还原清理过的文件 */
export async function openRecycleBin() {
  try {
    const res = await window.api.openRecycleBin()
    if (!res?.ok) toast.error('无法打开回收站：' + (res?.error || '未知错误'))
    return !!res?.ok
  } catch (e) {
    toast.error('无法打开回收站：' + (e.message || e))
    return false
  }
}
