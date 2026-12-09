const { app } = require('electron');
const path = require('path');
const fs = require('fs');

const HISTORY_NAME = 'clean-history.json';
const MAX_RECORDS = 100;

function getHistoryPath() {
  return path.join(app.getPath('userData'), HISTORY_NAME);
}

function loadHistory() {
  try {
    const raw = fs.readFileSync(getHistoryPath(), 'utf-8');
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function addHistory(record) {
  const list = loadHistory();
  list.unshift({ id: Date.now(), at: Date.now(), ...record });
  const trimmed = list.slice(0, MAX_RECORDS);
  try {
    fs.writeFileSync(getHistoryPath(), JSON.stringify(trimmed, null, 2), 'utf-8');
  } catch { /* 写入失败时保留内存结果 */ }
  return trimmed;
}

function clearHistory() {
  try {
    fs.writeFileSync(getHistoryPath(), '[]', 'utf-8');
  } catch { /* 写入失败时忽略 */ }
  return [];
}

module.exports = { loadHistory, addHistory, clearHistory, getHistoryPath };
