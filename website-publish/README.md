# website-publish — 官网发布专用版

这个目录是给「公网发布」用的（WorkBuddy 发布 / 任意静态托管 / GitHub Pages 都可以）。

## 与 website/ 的唯一区别

| | website/（局域网版） | website-publish/（发布版） |
|---|---|---|
| 88MB 安装包 | 有，`download/` 里，点按钮直接下载 | **没有**，点按钮弹出「获取安装包」引导 |
| `app.js` 的 `DIST.allowLocalDownload` | `true` | `false` |

页面代码完全一致，只差这一个开关。**改了 website/ 的页面内容后，把 `index.html` 和 `assets/` 复制过来，再把开关改回 `false` 即可。**

## 怎么发布

1. 在 WorkBuddy 里预览本目录的 `index.html`，然后点「分享 → 发布」（或对话里说"发布这个网站"）
2. 拿到公网链接（形如 `xxx.app.workbuddy.host`），发群里 / 写进投稿文案
3. 点「下载」按钮会弹出引导弹窗（内网地址 + 一键复制），不会出现 404

## 以后拿到安装包的公网直链（网盘 / 对象存储 / Releases）

改 `assets/app.js` 顶部：

```js
const DIST = {
  externalUrl: 'https://你的直链/AI-Cleaner-Setup-1.0.0.exe',  // 填这里
  allowLocalDownload: false,
  lanUrl: 'http://10.7.5.210:8080/download/AI-Cleaner-Setup-1.0.0.exe'
}
```

填了 `externalUrl` 后，弹窗会变成「打开下载链接」按钮，任何网络都能下。

## 深链

页面地址后加 `#get`（如 `https://xxx/#get`）会直接打开「获取安装包」弹窗，适合放在投稿文案或二维码里。
