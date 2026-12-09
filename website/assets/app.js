/* ============================================================
   发布信息：每次出包后只需要改这里
   ============================================================ */
const RELEASE = {
  version: '1.0.0',
  file: 'AI-Cleaner-Setup-1.0.0.exe',
  size: '70.1 MB',
  sha256: 'beae4f63b42a12aa7c3e50678bfcd4f6a2cb33a7bf5d3d4493073fd952e21eb6',
  date: '2026-12-07'
}

/* ============================================================
   分发配置（发布前只看这一块）
   ------------------------------------------------------------
   externalUrl        安装包的公网直链（网盘直链 / 对象存储 / Releases）。
                      填了就全站优先跳这里，任何网络下都能下。
   allowLocalDownload 页面同目录 download/ 里有 exe 时，是否允许直接下载。
                      本地预览 / 局域网共享         = true
                      发布到公网（不放 88MB 安装包） = false
   lanUrl             内网下载地址，公网访问时作为下载按钮的目标，
                      同时作为备用地址显示在「获取安装包」弹窗里。
   ============================================================ */
const DIST = {
  externalUrl: '',
  allowLocalDownload: true,
  lanUrl: 'http://10.7.5.210:8080/download/' + RELEASE.file
}

const LOCAL_URL = './download/' + RELEASE.file
const downloadUrl = DIST.externalUrl || LOCAL_URL
const isExternal = /^https?:\/\//i.test(downloadUrl)

/* ---------- 版本信息填充 ---------- */
document.querySelectorAll('[data-size]').forEach(el => {
  el.textContent = RELEASE.size || '安装包待上传'
})
document.querySelectorAll('[data-sha]').forEach(el => {
  el.textContent = RELEASE.sha256 || '构建后填入'
})
const yearEl = document.getElementById('year')
if (yearEl) yearEl.textContent = String(new Date().getFullYear())

/* ---------- Toast ---------- */
const toastEl = document.getElementById('toast')
let toastTimer = 0
function toast(message) {
  if (!toastEl) return
  toastEl.textContent = message
  toastEl.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 5200)
}

/* ---------- 系统提示 ---------- */
const osNote = document.getElementById('os-note')
if (osNote) {
  const isWindows = /Windows/i.test(navigator.userAgent)
  osNote.textContent = isWindows
    ? '下载完成后双击安装包，按向导下一步即可。'
    : '当前不是 Windows 设备，可先下载安装包再传输到电脑上安装。'
  if (!isWindows) osNote.classList.add('warn')
}

/* ============================================================
   下载入口：能直连就直连，拿不到就让用户看「获取安装包」弹窗
   ============================================================ */
function isPrivateHost() {
  if (location.protocol === 'file:') return true
  const h = location.hostname
  return h === 'localhost' || h === '127.0.0.1'
    || /^10\./.test(h)
    || /^192\.168\./.test(h)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
}

const modal = document.getElementById('dl-modal')
let lastFocused = null

function openModal() {
  if (!modal) return
  lastFocused = document.activeElement
  modal.classList.add('open')
  modal.setAttribute('aria-hidden', 'false')
  document.body.classList.add('modal-lock')
  const first = modal.querySelector('[data-modal-primary]')
  if (first) first.focus({ preventScroll: true })
}

function closeModal() {
  if (!modal) return
  modal.classList.remove('open')
  modal.setAttribute('aria-hidden', 'true')
  document.body.classList.remove('modal-lock')
  if (lastFocused && lastFocused.focus) lastFocused.focus({ preventScroll: true })
}

function setupModal() {
  if (!modal) return
  const primary = modal.querySelector('[data-modal-primary]')
  const label = modal.querySelector('[data-modal-label]')
  const desc = modal.querySelector('[data-modal-desc]')
  const urlLine = modal.querySelector('.modal-url')
  const lanCode = modal.querySelector('[data-lan-url]')

  // 本地 / 内网访问时同目录就有安装包；公网访问时走内网共享或外部直链
  const href = DIST.externalUrl
    || (isPrivateHost() ? LOCAL_URL : (DIST.lanUrl || LOCAL_URL))
  const external = /^https?:\/\//i.test(href)
  const privateTarget = /^https?:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(href)

  if (primary) {
    primary.href = href
    if (external) {
      primary.removeAttribute('download')
      primary.target = '_blank'
      primary.rel = 'noopener'
    } else {
      primary.setAttribute('download', '')
    }
    if (label) label.textContent = external ? '开始下载' : '直接下载安装包'
    primary.addEventListener('click', onPrimaryClick)
  }

  if (lanCode) lanCode.textContent = DIST.lanUrl
  if (urlLine) urlLine.hidden = !DIST.lanUrl

  if (desc) {
    desc.textContent = privateTarget
      ? '安装包放在内网共享里，内网环境点击下方按钮即可直接下载。'
      : '安装包约 ' + (RELEASE.size || '88 MB') + '，点击下方按钮立即开始下载。'
  }

  modal.querySelectorAll('[data-modal-close]').forEach(el => {
    el.addEventListener('click', closeModal)
  })

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal.classList.contains('open')) closeModal()
  })
}

// 同源相对路径才做存在性预检；内网 / 外链直接交给浏览器
async function onPrimaryClick(event) {
  const href = event.currentTarget.getAttribute('href') || ''
  if (/^https?:\/\//i.test(href)) return
  if (location.protocol === 'file:') {
    toast('安装包路径：website/download/' + RELEASE.file + '，请确认文件已放入。')
    return
  }
  try {
    const res = await fetch(href, { method: 'HEAD', cache: 'no-store' })
    if (!res.ok) throw new Error(String(res.status))
  } catch {
    event.preventDefault()
    toast('安装包还没上传到 download/ 目录：' + href)
  }
}

setupModal()

// 支持用 #get 直接打开「获取安装包」弹窗（方便投稿文案或二维码直达）
if (location.hash === '#get') {
  openModal()
}

document.querySelectorAll('[data-download]').forEach(link => {
  // 公网直链 > 内网/本地直连 > 弹窗提示
  const canDirect = !!DIST.externalUrl || (DIST.allowLocalDownload && isPrivateHost())

  if (!canDirect) {
    link.setAttribute('href', '#download')
    link.addEventListener('click', event => {
      event.preventDefault()
      openModal()
    })
    return
  }

  link.setAttribute('href', downloadUrl)
  if (isExternal) {
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener')
  } else {
    link.setAttribute('download', '')
  }

  link.addEventListener('click', async event => {
    if (isExternal) return
    if (location.protocol === 'file:') {
      toast('安装包路径：website/download/' + RELEASE.file + '，请确认文件已放入。')
      return
    }
    try {
      const res = await fetch(downloadUrl, { method: 'HEAD', cache: 'no-store' })
      if (!res.ok) throw new Error(String(res.status))
    } catch {
      event.preventDefault()
      openModal()
    }
  })
})

/* ---------- 滚动出现 ---------- */
const revealTargets = document.querySelectorAll('[data-reveal]')
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

if (!reduceMotion && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in')
        io.unobserve(entry.target)
      }
    })
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })
  revealTargets.forEach(el => io.observe(el))
} else {
  revealTargets.forEach(el => el.classList.add('is-in'))
}
