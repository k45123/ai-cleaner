<template>
  <div class="settings" v-if="state.config">
    <!-- 通用 -->
    <div class="card section">
      <h3>通用</h3>
      <div class="form-row">
        <label>外观主题</label>
        <div class="seg">
          <button v-for="t in themes" :key="t.value" class="seg-btn"
                  :class="{ active: form.theme === t.value }" @click="pickTheme(t.value)">
            {{ t.label }}
          </button>
        </div>
        <p class="field-hint">深色主题适合夜间使用；跟随系统会随 Windows 主题自动切换。</p>
      </div>
      <div class="form-grid">
        <div class="form-row">
          <label>单次扫描最大层级</label>
          <input type="text" v-model.number="form.scanMaxDepth" placeholder="12" />
        </div>
        <div class="form-row">
          <label>单次扫描最大文件数</label>
          <input type="text" v-model.number="form.scanMaxFiles" placeholder="30000" />
        </div>
      </div>
      <p class="field-hint">层级越深、文件越多扫描越慢；达到上限时结果页会提示。</p>
    </div>

    <!-- AI -->
    <div class="card section">
      <h3>AI 大模型（可选）</h3>
      <p class="hint">
        不填写也能完整使用：清理能力全部基于本地规则与哈希，AI 只用于更聪明的文件分类和问答。
        兼容 OpenAI 接口格式，Key 使用系统加密存储。
      </p>

      <div class="preset-row">
        <button v-for="p in presets" :key="p.name" class="preset"
                :class="{ active: form.baseUrl === p.baseUrl && form.model === p.model }"
                @click="applyPreset(p)">{{ p.name }}</button>
      </div>

      <div class="form-row">
        <label>接口地址 Base URL</label>
        <input type="text" v-model="form.baseUrl" placeholder="https://api.deepseek.com/v1" />
      </div>
      <div class="form-row">
        <label>API Key</label>
        <div class="key-row">
          <input :type="showKey ? 'text' : 'password'" v-model="form.apiKey" placeholder="sk-..." />
          <button class="btn mini" @click="showKey = !showKey">{{ showKey ? '隐藏' : '显示' }}</button>
        </div>
      </div>
      <div class="form-row">
        <label>模型名称</label>
        <input type="text" v-model="form.model" placeholder="deepseek-chat" />
      </div>
      <div class="form-grid">
        <div class="form-row">
          <label>AI 分析文件数上限</label>
          <input type="text" v-model.number="form.aiMaxFiles" placeholder="300" />
        </div>
        <div class="form-row">
          <label>运行模式</label>
          <label class="check-line">
            <input type="checkbox" v-model="form.useMock" />
            使用本地规则引擎（不调用 API）
          </label>
        </div>
      </div>
      <p class="field-hint">只有前 N 个文件会交给大模型分析，其余由本地规则补齐，用于控制费用。</p>

      <div class="test-row">
        <button class="btn" :disabled="testing || !form.apiKey" @click="testConnection">
          {{ testing ? '测试中…' : '测试连接' }}
        </button>
        <span v-if="testResult" class="test-result" :class="testResult.ok ? 'ok' : 'bad'">{{ testResult.text }}</span>
      </div>
    </div>

    <!-- 本地规则 -->
    <div class="card section">
      <h3>本地规则引擎</h3>
      <p class="hint">没有配置 API Key 时使用这套规则判断清理等级，阈值可以按自己的习惯调整，保存后对下一次体检生效。</p>
      <div class="form-grid four">
        <div class="form-row">
          <label>陈旧大文件：天数</label>
          <input type="text" v-model.number="form.rules.staleDays" />
        </div>
        <div class="form-row">
          <label>陈旧大文件：大小 (MB)</label>
          <input type="text" v-model.number="form.rules.staleSizeMB" />
        </div>
        <div class="form-row">
          <label>安装包闲置天数</label>
          <input type="text" v-model.number="form.rules.idleDays" />
        </div>
        <div class="form-row">
          <label>近期使用保护天数</label>
          <input type="text" v-model.number="form.rules.recentDays" />
        </div>
      </div>
      <ul class="rule-list">
        <li><b class="g">放心清</b>缓存/临时目录、浏览器缓存、缩略图缓存，以及 .tmp/.log/.bak 等可自动重建的文件。</li>
        <li><b class="y">需确认</b>闲置超过天数的安装包与压缩包、超过天数且超过体积阈值的陈旧大文件、长期未使用的文件。</li>
        <li><b class="r">别动它</b>文档/代码/配置类文件，以及近期使用过的文件；红色级别在清理清单中不可勾选。</li>
      </ul>
    </div>

    <!-- 忽略名单 -->
    <div class="card section">
      <h3>忽略名单</h3>
      <p class="hint">名单中的文件或文件夹不会出现在体检、查重和空文件夹扫描结果中，也不会被建议清理。</p>
      <div v-if="ignored.length" class="ignore-list">
        <div v-for="p in ignored" :key="p" class="ignore-row">
          <span class="ignore-path" :title="p">{{ p }}</span>
          <button class="link" @click="removeIgnore(p)">移出</button>
        </div>
      </div>
      <p v-else class="ignore-empty">暂无忽略项。可以在【清理清单】里点击行尾的忽略按钮，或在这里添加文件夹。</p>
      <button class="btn" @click="addIgnoreDir">+ 添加文件夹到忽略名单</button>
    </div>

    <!-- 数据与隐私 -->
    <div class="card section">
      <h3>数据与隐私</h3>
      <div class="data-row">
        <span>配置文件</span>
        <code :title="configPath">{{ configPath || '读取中…' }}</code>
      </div>
      <div class="data-row">
        <span>清理历史</span>
        <span>{{ state.history.length }} 条记录</span>
      </div>
      <div class="privacy">
        隐私说明：AI 分析仅上传<b>文件名、路径、大小、修改时间</b>四项元数据，
        <b>绝不读取或上传文件内容</b>。系统目录（Windows / Program Files
        等）被硬编码禁止扫描和清理，所有清理只移入系统回收站。
      </div>
    </div>

    <div class="rc-actions">
      <button class="btn primary" @click="save">保存设置</button>
      <button class="btn" @click="resetForm">还原</button>
    </div>
    <p v-if="saved" class="saved-ok">已保存</p>
    <p v-if="error" class="saved-err">{{ error }}</p>
  </div>
</template>

<script setup>
import { computed, reactive, ref, onMounted } from "vue";
import { useStore } from "../store";
import { applyTheme } from "../theme";
import { toast } from "../ui";

const { state, actions } = useStore();

const form = reactive({
  baseUrl: "",
  apiKey: "",
  model: "",
  useMock: true,
  aiMaxFiles: 300,
  scanMaxDepth: 12,
  scanMaxFiles: 30000,
  theme: "system",
  rules: { staleDays: 90, staleSizeMB: 50, idleDays: 30, recentDays: 14 }
});
const saved = ref(false);
const error = ref("");
const showKey = ref(false);
const testing = ref(false);
const testResult = ref(null);
const configPath = ref("");

const ignored = computed(() => state.config?.ignoredPaths || []);

const themes = [
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
  { value: "system", label: "跟随系统" }
];

const presets = [
  { name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  { name: "通义千问", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus" },
  { name: "智谱 GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-flash" }
];

onMounted(async () => {
  if (!state.config) await actions.init();
  resetForm();
  try {
    configPath.value = await window.api.getConfigPath();
  } catch { /* 路径读取失败时留空 */ }
});

function resetForm() {
  Object.assign(form, JSON.parse(JSON.stringify(state.config)));
}

function applyPreset(p) {
  form.baseUrl = p.baseUrl;
  form.model = p.model;
}

async function pickTheme(value) {
  form.theme = value;
  await actions.setTheme(value);
}

async function testConnection() {
  testing.value = true;
  testResult.value = null;
  try {
    const res = await window.api.testAI({
      baseUrl: form.baseUrl,
      apiKey: form.apiKey,
      model: form.model
    });
    testResult.value = res.ok
      ? { ok: true, text: `连接成功（${res.ms} ms）${res.reply ? "：" + res.reply : ""}` }
      : { ok: false, text: res.error };
  } catch (e) {
    testResult.value = { ok: false, text: String(e.message || e) };
  } finally {
    testing.value = false;
  }
}

async function addIgnoreDir() {
  const picked = await window.api.pickDirs();
  if (!picked.length) return;
  for (const p of picked) await actions.ignorePath(p);
  toast.success(`已添加 ${picked.length} 个目录到忽略名单`);
}

async function removeIgnore(p) {
  await actions.unignorePath(p);
  toast.success("已移出忽略名单");
}

async function save() {
  error.value = "";
  try {
    const rules = {
      staleDays: Number(form.rules.staleDays) || 90,
      staleSizeMB: Number(form.rules.staleSizeMB) || 50,
      idleDays: Number(form.rules.idleDays) || 30,
      recentDays: Number(form.rules.recentDays) || 14
    };
    const next = await actions.saveConfig({
      ...form,
      // 主题与忽略名单可能在别处改过，保存时以全局状态为准
      theme: state.config.theme,
      ignoredPaths: state.config.ignoredPaths || [],
      aiMaxFiles: Number(form.aiMaxFiles) || 300,
      scanMaxDepth: Number(form.scanMaxDepth) || 12,
      scanMaxFiles: Number(form.scanMaxFiles) || 30000,
      rules
    });
    Object.assign(form, JSON.parse(JSON.stringify(next)));
    applyTheme(next.theme);
    saved.value = true;
    setTimeout(() => (saved.value = false), 2000);
  } catch (e) {
    error.value = "保存失败：" + String((e && e.message) || e);
  }
}
</script>

<style scoped>
.settings {
  max-width: 720px;
}
.section {
  padding: 26px 30px;
  margin-bottom: 18px;
}
h3 {
  margin-bottom: 8px;
}
.hint {
  font-size: 13px;
  color: var(--text-2);
  margin-bottom: 20px;
  line-height: 1.7;
}
.field-hint {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.7;
  margin-top: 6px;
}
.form-row {
  margin-bottom: 16px;
}
.form-row label {
  display: block;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 6px;
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 18px;
}
.form-grid.four {
  grid-template-columns: repeat(4, 1fr);
  gap: 0 12px;
}
.check-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 400 !important;
  cursor: pointer;
  padding: 8px 0;
  font-size: 13px;
}

.seg {
  display: inline-flex;
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
}
.seg-btn {
  border: none;
  background: none;
  color: var(--text-2);
  font-size: 13px;
  padding: 7px 16px;
  border-radius: 8px;
  cursor: pointer;
  transition: background .15s ease, color .15s ease;
}
.seg-btn.active {
  background: var(--surface);
  color: var(--primary);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(43, 30, 56, .12);
}

.preset-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}
.preset {
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 12px;
  cursor: pointer;
  transition: all .15s ease;
}
.preset:hover { border-color: var(--primary); color: var(--primary); }
.preset.active { background: var(--primary-light); border-color: var(--primary); color: var(--primary); font-weight: 600; }

.key-row { display: flex; gap: 10px; align-items: center; }
.btn.mini { font-size: 12px; padding: 6px 12px; white-space: nowrap; }
.test-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.test-result { font-size: 12px; line-height: 1.6; }
.test-result.ok { color: var(--green); }
.test-result.bad { color: var(--red); word-break: break-all; }

.rule-list {
  list-style: none;
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--text-2);
  line-height: 2;
}
.rule-list b {
  display: inline-block;
  min-width: 52px;
  margin-right: 8px;
  font-size: 12px;
}
.rule-list b.g { color: var(--green); }
.rule-list b.y { color: var(--yellow); }
.rule-list b.r { color: var(--red); }

.ignore-list { margin-bottom: 14px; }
.ignore-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--border);
  font-size: 12px;
}
.ignore-row:last-child { border-bottom: none; }
.ignore-path {
  flex: 1;
  min-width: 0;
  color: var(--text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.link {
  border: none;
  background: none;
  color: var(--primary);
  cursor: pointer;
  font-size: 12px;
  padding: 2px 4px;
}
.ignore-empty { font-size: 12.5px; color: var(--text-2); line-height: 1.8; margin-bottom: 16px; }

.data-row {
  display: flex;
  align-items: baseline;
  gap: 12px;
  font-size: 12.5px;
  color: var(--text-2);
  padding: 6px 0;
}
.data-row > span:first-child { width: 72px; flex-shrink: 0; }
.data-row code {
  font-size: 12px;
  color: var(--text-2);
  background: var(--bg);
  border-radius: 6px;
  padding: 3px 8px;
  word-break: break-all;
}
.privacy {
  margin-top: 12px;
  background: var(--bg);
  border-radius: 10px;
  padding: 14px 16px;
  font-size: 12.5px;
  color: var(--text-2);
  line-height: 1.8;
}

.rc-actions {
  display: flex;
  gap: 12px;
}
.saved-ok {
  color: var(--green);
  margin-top: 12px;
  font-size: 13px;
}
.saved-err {
  color: var(--red);
  margin-top: 12px;
  font-size: 13px;
}
</style>
