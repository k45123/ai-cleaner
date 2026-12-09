const { app, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { DEFAULT_RULES } = require('./ai');

const CONFIG_NAME = 'ai-cleaner-config.json';

function getConfigPath() {
  return path.join(app.getPath('userData'), CONFIG_NAME);
}

const DEFAULT_CONFIG = {
  // OpenAI 兼容接口配置（DeepSeek / 通义 / 智谱 均适用）
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  // 未配置 Key 时自动使用本地规则引擎
  useMock: true,
  // 默认扫描目录
  scanDirs: [],
  // 通过文件夹选择器添加的目录
  customDirs: [],
  // 忽略名单：其中的文件/文件夹不参与体检与工具扫描
  ignoredPaths: [],
  // AI 分析文件数上限（控制 API 成本）
  aiMaxFiles: 300,
  // 外观：light | dark | system
  theme: 'system',
  // 扫描参数
  scanMaxDepth: 12,
  scanMaxFiles: 30000,
  // 本地规则引擎阈值
  rules: { ...DEFAULT_RULES }
};

function decryptStoredKey(raw) {
  if (raw.apiKeyEnc) {
    try {
      return safeStorage.decryptString(Buffer.from(String(raw.apiKeyEnc), 'base64'));
    } catch {
      return '';
    }
  }
  return typeof raw.apiKey === 'string' ? raw.apiKey : '';
}

function encryptKey(key) {
  if (!key) return { apiKey: '', apiKeyEnc: '' };
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return { apiKey: '', apiKeyEnc: safeStorage.encryptString(String(key)).toString('base64') };
    }
  } catch { /* 系统不支持加密时退回明文存储 */ }
  return { apiKey: String(key), apiKeyEnc: '' };
}

function loadConfig() {
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(getConfigPath(), 'utf-8')) || {};
  } catch { /* 首次启动或文件损坏时使用默认值 */ }
  const merged = { ...DEFAULT_CONFIG, ...raw };
  merged.rules = { ...DEFAULT_RULES, ...(raw.rules || {}) };
  // 优先使用加密存储的 Key，旧版本的明文 Key 会在下次保存时自动加密
  merged.apiKey = decryptStoredKey(raw);
  delete merged.apiKeyEnc;
  return merged;
}

function saveConfig(cfg) {
  const merged = { ...loadConfig(), ...cfg };
  const { apiKey, ...rest } = merged;
  const stored = encryptKey(apiKey);
  const toWrite = { ...rest, apiKey: stored.apiKey, apiKeyEnc: stored.apiKeyEnc };
  fs.writeFileSync(getConfigPath(), JSON.stringify(toWrite, null, 2), 'utf-8');
  return loadConfig();
}

module.exports = { loadConfig, saveConfig, getConfigPath, DEFAULT_CONFIG };
