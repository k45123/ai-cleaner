/* ============================================================
   打包 Windows 安装包，输出到 release/build-<时间戳>/
   ------------------------------------------------------------
   为什么不复用 release/win-unpacked：
   Windows 搜索索引会长时间占用解包后的 app.asar，electron-builder
   下次清空同一目录时会报 EBUSY。每次换新目录可以彻底避开这个锁。

   产物路径会写进 release/.last-build.json，供 publish-site.js 读取。
   用法：npm run dist（会先执行 npm run build）
   ============================================================ */
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const version = pkg.version

const pad = n => String(n).padStart(2, '0')
const now = new Date()
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-`
  + `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`

const outRel = `release/build-${stamp}`
const nodeExe = path.join(root, 'node20', 'node-v20.18.1-win-x64', 'node.exe')
const builderCli = path.join(root, 'node_modules', 'electron-builder', 'cli.js')

/* ---------- 瘦身：删除 Electron 运行时里应用用不到的文件 ----------
   - LICENSES.chromium.html / LICENSE / LICENSE.electron.txt  纯许可文档
   - vk_swiftshader.dll / icd / vulkan-1.dll                   软件 Vulkan 回退（无 WebGL 不需要）
   - resources/default_app.asar                               Electron 默认欢迎页
   直接从 node_modules/electron/dist 源头删除，打包时就不会进入
   win-unpacked，也不存在 afterPack 删除与 7z 压缩竞争的问题。
   幂等：文件不存在时跳过。GPU 渲染和运行必需文件一律不动。 */
const electronDist = path.join(root, 'node_modules', 'electron', 'dist')
const slimFiles = [
  'LICENSE',
  'LICENSE.electron.txt',
  'LICENSES.chromium.html',
  'resources/default_app.asar',
  'vk_swiftshader.dll',
  'vk_swiftshader_icd.json',
  'vulkan-1.dll',
]
let slimFreed = 0
for (const rel of slimFiles) {
  const target = path.join(electronDist, rel)
  try {
    slimFreed += fs.statSync(target).size
    fs.rmSync(target, { force: true })
  } catch {
    /* 不存在就跳过（重新安装 electron 后这里会再次删掉） */
  }
}
console.log(`已从 electron/dist 删除 ${slimFiles.length} 个冗余文件，节省 ${(slimFreed / 1048576).toFixed(1)} MB`)

const res = spawnSync(
  nodeExe,
  [builderCli, '--win', 'nsis', `--config.directories.output=${outRel}`],
  { cwd: root, stdio: 'inherit' }
)

if (res.status !== 0) {
  console.error('\n打包失败，未更新发布记录。')
  process.exit(res.status || 1)
}

const exeRel = `${outRel}/AI-Cleaner-Setup-${version}.exe`
const exeAbs = path.join(root, exeRel)
if (!fs.existsSync(exeAbs)) {
  console.error(`打包结束但没找到安装包：${exeRel}`)
  console.error('请确认 package.json 的 version 与 electron-builder 输出文件名一致。')
  process.exit(1)
}

fs.writeFileSync(
  path.join(root, 'release', '.last-build.json'),
  JSON.stringify({ version, exe: exeRel, time: now.toISOString() }, null, 2)
)

/* ---------- 解包目录只是打包中间产物，尽力清理 ---------- */
try {
  fs.rmSync(path.join(root, outRel, 'win-unpacked'), { recursive: true, force: true })
  console.log('已清理中间产物 win-unpacked')
} catch {
  console.warn(`win-unpacked 仍被占用，保留在 ${outRel}/win-unpacked（下次可手动删除）`)
}

/* ---------- 只保留最近 2 次构建，其余尽力清理 ---------- */
const releaseDir = path.join(root, 'release')
const builds = fs.readdirSync(releaseDir, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && /^build-\d{8}-\d{6}$/.test(entry.name))
  .map(entry => entry.name)
  .sort()

for (const name of builds.slice(0, -2)) {
  try {
    fs.rmSync(path.join(releaseDir, name), { recursive: true, force: true })
    console.log(`已清理旧构建：release/${name}`)
  } catch {
    console.warn(`跳过清理（目录仍被占用）：release/${name}`)
  }
}

console.log(`\n打包完成 → ${exeRel}`)
console.log('下一步：npm run publish:site 把安装包同步到 website/')
