// 把 website-publish 的多文件页面打成「单文件自包含 HTML」
// 用途：WorkBuddy「轻量发布」是上传单个 HTML 文件，外部 css/js/图片会失效，必须内联
// 用法：node ai-cleaner/tools/build-single.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const srcDir = path.join(root, 'website-publish')
const outFile = path.join(srcDir, 'ai-cleaner-site.html')

const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8')
const css = fs.readFileSync(path.join(srcDir, 'assets', 'style.css'), 'utf8')
const js = fs.readFileSync(path.join(srcDir, 'assets', 'app.js'), 'utf8')
// 图标在页面里被引用 6 次，base64 会重复 6 份；优先用 160px 小图控制体积
const iconSmall = path.join(srcDir, 'assets', 'app-icon-160.png')
const iconPath = fs.existsSync(iconSmall) ? iconSmall : path.join(srcDir, 'assets', 'app-icon.png')
const icon = 'data:image/png;base64,' + fs.readFileSync(iconPath).toString('base64')

let out = html

// 样式表 → <style>
out = out.replace('<link rel="stylesheet" href="./assets/style.css" />', () => `<style>\n${css}\n</style>`)

// 脚本 → <script>（要避免 JS 提前闭合 script 标签）
out = out.replace('<script src="./assets/app.js"></script>', () => `<script>\n${js.replace(/<\/script>/gi, '<\\/script>')}\n</script>`)

// 图标 → base64
out = out.split('./assets/app-icon.png').join(icon)

fs.writeFileSync(outFile, out, 'utf8')

const left = (out.match(/\.\/assets\//g) || []).length
const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1)
console.log(`built: ${outFile}`)
console.log(`size: ${kb} KB, leftover ./assets refs: ${left}`)
