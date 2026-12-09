<template>
  <div class="assistant card">
    <div class="chat-head">
      AI 助手
      <span class="mode-tag">
        {{ state.aiMode === 'ai' ? '大模型驱动 · 流式输出' : '本地规则引擎' }} · 只分析文件元数据，不读取文件内容
      </span>
    </div>
    <div class="messages" ref="msgEl">
      <div v-if="!chat.length" class="welcome">
        <p>向我提问，我来帮你分析磁盘文件：</p>
        <div class="sug-row">
          <button v-for="q in suggestions" :key="q" class="btn sug" @click="send(q)">{{ q }}</button>
        </div>
      </div>
      <div v-for="(m, i) in chat" :key="i" class="msg" :class="m.role">
        <div class="bubble" :class="{ typing: m.role === 'ai' && !m.text }">
          <span>{{ m.text || (m.role === 'ai' && loading ? 'AI 正在思考…' : '') }}</span><span v-if="m.streaming" class="cursor"></span>
          <div v-if="m.chips && m.chips.length" class="chips">
            <button v-for="c in m.chips" :key="c.label" class="chip" @click="runChip(c)">{{ c.label }}</button>
          </div>
        </div>
      </div>
    </div>
    <div class="input-bar">
      <input type="text" v-model="input" placeholder="例如：哪些大文件可以删？/ 有多少缓存？ / 帮我腾出 5GB"
             @keydown.enter="send()" :disabled="loading" />
      <button class="btn primary" @click="send()" :disabled="loading || !input.trim()">
        {{ loading ? '生成中…' : '发送' }}
      </button>
      <button v-if="loading" class="btn" @click="cancel">停止</button>
    </div>
  </div>
</template>

<script setup>
import { ref, nextTick } from 'vue'
import { useStore } from '../store'

const { state, actions } = useStore()
const input = ref('')
const loading = ref(false)
const msgEl = ref(null)
const chat = state.chat

const suggestions = ['哪些大文件可以删？', '有多少缓存可以清？', '帮我腾出 5GB', '安装包有哪些？']

async function send(preset) {
  const q = (preset || input.value).trim()
  if (!q || loading.value) return
  input.value = ''
  chat.push({ role: 'user', text: q })
  chat.push({ role: 'ai', text: '', streaming: true, chips: [] })
  const target = chat[chat.length - 1]
  loading.value = true
  await nextTick()
  scrollBottom()

  try {
    const res = await actions.ask(q, (delta) => {
      target.text += delta
      scrollBottom()
    })
    if (res?.cancelled) {
      target.text = (target.text ? target.text + '\n' : '') + '（已取消）'
    } else {
      target.text = res?.text || target.text || '未获得回复，请重试。'
      target.chips = chipsFor(q)
    }
  } catch (e) {
    target.text = '出错了：' + (e.message || e)
  } finally {
    target.streaming = false
    loading.value = false
    await nextTick()
    scrollBottom()
  }
}

// 回答之后的动作按钮：直接把用户带到能动手的页面
function chipsFor(q) {
  if (!state.scanResult) return [{ label: '先做一次体检', view: 'home' }]
  const list = []
  if (/缓存|临时|垃圾/.test(q)) list.push({ label: '查看缓存文件', view: 'clean', filter: 'green' })
  if (/安装包/.test(q)) list.push({ label: '查看安装包', view: 'clean', filter: 'yellow' })
  if (/大文件|重复|占用|腾出|空间|c盘|C盘/.test(q)) list.push({ label: '打开空间工具', view: 'tools' })
  if (/报告/.test(q)) list.push({ label: '查看体检报告', view: 'report' })
  if (!list.length) list.push({ label: '查看清理清单', view: 'clean' })
  return list.slice(0, 3)
}

function runChip(c) {
  if (c.filter) actions.goClean(c.filter)
  else actions.go(c.view)
}

async function cancel() {
  try {
    await actions.cancelAsk()
  } catch (e) {
    chat.push({ role: 'ai', text: '取消失败：' + e.message })
  }
}

function scrollBottom() {
  if (msgEl.value) msgEl.value.scrollTop = msgEl.value.scrollHeight
}
</script>

<style scoped>
.assistant { height: calc(100vh - 56px); display: flex; flex-direction: column; }
.chat-head { padding: 16px 22px; border-bottom: 1px solid var(--border); font-weight: 700; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.mode-tag { font-size: 12px; color: var(--text-2); font-weight: 400; }
.messages { flex: 1; overflow-y: auto; padding: 20px 22px; }
.welcome { color: var(--text-2); padding: 20px 0; }
.sug-row { display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
.sug { font-size: 13px; }
.msg { display: flex; margin-bottom: 14px; }
.msg.user { justify-content: flex-end; }
.bubble {
  max-width: 72%;
  padding: 10px 16px;
  border-radius: 12px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}
.msg.user .bubble { background: var(--primary); color: var(--on-primary); }
.msg.ai .bubble { background: var(--bg); border: 1px solid var(--border); }
.typing { color: var(--text-2); }
.cursor {
  display: inline-block;
  width: 6px;
  height: 1em;
  margin-left: 2px;
  vertical-align: -2px;
  background: var(--primary);
  border-radius: 2px;
  animation: blink 1s steps(2, start) infinite;
}
@keyframes blink { 50% { opacity: 0; } }
.chips { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.chip {
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--primary);
  border-radius: 999px;
  padding: 5px 12px;
  font-size: 12px;
  cursor: pointer;
  transition: border-color .15s ease, background .15s ease;
}
.chip:hover { border-color: var(--primary); background: var(--primary-light); }
.input-bar { display: flex; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--border); }
</style>
