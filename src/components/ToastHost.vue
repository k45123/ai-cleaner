<template>
  <div class="toast-wrap">
    <TransitionGroup name="toast">
      <div v-for="t in toasts" :key="t.id" class="toast" :class="t.type">
        <span class="toast-mark"></span>
        <div class="toast-text">{{ t.text }}</div>
        <button v-if="t.action" class="toast-action" @click="runAction(t)">{{ t.action.label }}</button>
        <button class="toast-close" title="关闭" @click="dismissToast(t.id)">×</button>
      </div>
    </TransitionGroup>
  </div>

  <Transition name="dialog-fade">
    <div v-if="dialog" class="dialog-mask" @click.self="answerDialog(false)">
      <div class="dialog card" role="dialog" aria-modal="true">
        <h3>{{ dialog.title }}</h3>
        <p>{{ dialog.message }}</p>
        <div class="dialog-actions">
          <button class="btn" @click="answerDialog(false)">{{ dialog.cancelText }}</button>
          <button class="btn" :class="dialog.danger ? 'danger' : 'primary'" @click="answerDialog(true)">
            {{ dialog.confirmText }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
import { toasts, dismissToast, dialog, answerDialog } from '../ui'

function runAction(t) {
  try {
    t.action?.onClick?.()
  } finally {
    dismissToast(t.id)
  }
}
</script>

<style scoped>
.toast-wrap {
  position: fixed;
  right: 22px;
  bottom: 22px;
  z-index: 1200;
  display: flex;
  flex-direction: column;
  gap: 10px;
  pointer-events: none;
}
.toast {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 280px;
  max-width: 460px;
  padding: 12px 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow-hover);
  font-size: 13px;
}
.toast-mark {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--primary);
  flex-shrink: 0;
}
.toast.success .toast-mark { background: var(--green); }
.toast.error .toast-mark { background: var(--red); }
.toast-text { flex: 1; line-height: 1.6; word-break: break-word; }
.toast-action {
  border: none;
  background: none;
  color: var(--primary);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  padding: 2px 4px;
  white-space: nowrap;
}
.toast-action:hover { text-decoration: underline; }
.toast-close {
  border: none;
  background: none;
  color: var(--text-2);
  font-size: 17px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}
.toast-enter-active, .toast-leave-active { transition: opacity .24s ease, transform .24s cubic-bezier(.16,.72,.32,1); }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateX(24px) scale(.96); }

.dialog-mask {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(43, 30, 56, .34);
  backdrop-filter: blur(2px);
}
.dialog { width: 400px; max-width: calc(100vw - 40px); padding: 26px 28px; }
.dialog h3 { font-size: 17px; margin-bottom: 10px; }
.dialog p { font-size: 13px; color: var(--text-2); line-height: 1.8; }
.dialog-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 24px; }
.dialog-fade-enter-active, .dialog-fade-leave-active { transition: opacity .18s ease; }
.dialog-fade-enter-from, .dialog-fade-leave-to { opacity: 0; }
</style>
