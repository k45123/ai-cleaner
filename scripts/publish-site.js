/* ============================================================
   把 release/ 里的安装包发布到 website/
   1. 复制 exe 到 website/download/，清掉旧版本安装包
   2. 回填版本、文件名、大小、SHA-256、更新日期到 app.js
   3. 同步 index.html 里的版本文案与文件名

   用法：npm run publish:site（会先执行 npm run dist 重新打包）
   ============================================================ */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const root = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version
const fileName = `AI-Cleaner-Setup-${version}.exe`
const date = new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD，本地时区

/* 优先取 build-dist.js 记录的最新构建，回退到 release/ 根部 */
const stateFile = path.join(root, 'release', '.last-build.json')
let releaseExe = path.join(root, 'release', fileName)
if (fs.existsSync(stateFile)) {
  try {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
    const candidate = state.version === version && state.exe ? path.join(root, state.exe) : ''
    if (candidate && fs.existsSync(candidate)) releaseExe = candidate
  } catch {
    // 记录损坏时用默认路径
  }
}

if (!fs.existsSync(releaseExe)) {
  console.error(`找不到安装包：${path.relative(root, releaseExe)}`)
  console.error('请先执行 npm run dist，并确认 package.json 的 version 与打出来的包一致。')
  process.exit(1)
}

/* ---------- 复制并清理旧包 ---------- */
const downloadDir = path.join(root, 'website', 'download')
fs.mkdirSync(downloadDir, { recursive: true })
const target = path.join(downloadDir, fileName)
fs.copyFileSync(releaseExe, target)

for (const name of fs.readdirSync(downloadDir)) {
  if (name !== fileName && /^AI-Cleaner-Setup-.*\.exe$/i.test(name)) {
    fs.rmSync(path.join(downloadDir, name), { force: true })
    console.log(`已移除旧安装包：${name}`)
  }
}

/* ---------- 计算大小与校验值 ---------- */
const buf = fs.readFileSync(target)
const size = (buf.length / 1048576).toFixed(1) + ' MB'
const sha256 = crypto.createHash('sha256').update(buf).digest('hex')

/* ---------- 回填 app.js 的 RELEASE ---------- */
const appJsPath = path.join(root, 'website', 'assets', 'app.js')
const appJs = fs.readFileSync(appJsPath, 'utf8')
if (!/const RELEASE = \{/.test(appJs)) {
  console.error('app.js 里找不到 RELEASE 配置块，未做修改。')
  process.exit(1)
}
const nextBlock = `const RELEASE = {
  version: '${version}',
  file: '${fileName}',
  size: '${size}',
  sha256: '${sha256}',
  date: '${date}'
}`
const nextAppJs = appJs.replace(/const RELEASE = \{[\s\S]*?\n\}/, nextBlock)
if (nextAppJs === appJs) {
  console.log('app.js 的 RELEASE 已是最新')
} else {
  fs.writeFileSync(appJsPath, nextAppJs)
  console.log('已更新 app.js 的 RELEASE')
}

/* ---------- 同步 index.html 的静态文案 ---------- */
const htmlPath = path.join(root, 'website', 'index.html')
const html = fs.readFileSync(htmlPath, 'utf8')
const nextHtml = html
  .replace(/AI-Cleaner-Setup-[\d.]+\.exe/g, fileName)
  .replace(/v\d+\.\d+\.\d+/g, 'v' + version)
  .replace(/更新于 \d{4}-\d{2}-\d{2}/g, '更新于 ' + date)
if (nextHtml === html) {
  console.log('index.html 的版本文案已是最新')
} else {
  fs.writeFileSync(htmlPath, nextHtml)
  console.log('已更新 index.html 的版本号与文件名')
}

console.log(`
发布完成 → website/download/${fileName}
  版本：v${version}
  大小：${size}
  SHA-256：${sha256}
  更新日期：${date}

下一步：把 website/ 重新上传到静态托管，线上才会更新。`)
