/* ============================================================
   发布信息：每次出包后只需要改这里
   ============================================================ */
const RELEASE = {
  version: '1.0.0',
  file: 'AI-Cleaner-Setup-1.0.0.exe',
  size: '88.3 MB',
  sha256: 'aa78a9bc91c9d72f2e1f51d4b21d53792779bf53c39c011ea51baaeede443e07',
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
   lanUrl             内网下载地址，仅公司网络可用，会显示在「获取安装包」弹窗里。
   ============================================================ */
const DIST = {
  externalUrl: '',
  allowLocalDownload: false,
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
  const first = modal.querySelector('[data-modal-primary]:not([hidden]), #copy-lan')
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
  const copyBtn = modal.querySelector('#copy-lan')
  const desc = modal.querySelector('[data-modal-desc]')
  const lanCode = modal.querySelector('[data-lan-url]')

  if (lanCode) lanCode.textContent = DIST.lanUrl

  if (DIST.externalUrl) {
    if (primary) {
      primary.href = DIST.externalUrl
      primary.target = '_blank'
      primary.rel = 'noopener'
      primary.textContent = '打开下载链接'
      primary.hidden = false
    }
    if (copyBtn) copyBtn.hidden = true
    if (desc) desc.textContent = '本页不直接分发 88 MB 安装包，请通过下面的链接获取。'
  } else {
    if (primary) primary.hidden = true
    if (copyBtn) copyBtn.hidden = false
    if (desc) desc.textContent = '本页不直接分发 88 MB 安装包。安装包放在内网共享里，公司网络内可直接下载：'
  }

  modal.querySelectorAll('[data-modal-close]').forEach(el => {
    el.addEventListener('click', closeModal)
  })

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal.classList.contains('open')) closeModal()
  })

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const text = DIST.lanUrl
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text)
        } else {
          const ta = document.createElement('textarea')
          ta.value = text
          ta.style.cssText = 'position:fixed;top:-9999px;opacity:0'
          document.body.appendChild(ta)
          ta.select()
          document.execCommand('copy')
          document.body.removeChild(ta)
        }
        toast('内网下载地址已复制：' + text)
      } catch {
        toast('复制失败，请手动选中复制：' + text)
      }
    })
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
