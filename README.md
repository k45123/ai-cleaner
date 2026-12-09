# AI 电脑管家（ai-cleaner）

> AI 驱动的本地文件清理工具
> AI 驱动的电脑清理助手 —— 大模型语义理解你的文件，像人一样判断"该不该删"。

## 核心亮点

1. **AI 语义分类**：不是按后缀名规则删文件，而是把文件元数据（名称/路径/大小/时间）交给大模型分析，给出分类和清理建议 + 一句话理由
2. **三级安全分级**：放心清（缓存/临时文件）/ 需确认（安装包/陈旧大文件）/ 别动它（文档/代码/近期使用）
3. **绝对安全**：所有清理只移入**系统回收站**，可随时还原；系统目录（Windows/Program Files 等）硬编码禁止扫描和删除；删除路径二次校验必须在本次扫描范围内
4. **隐私保护**：AI 分析只上传文件名、路径、大小、时间四项元数据，**绝不读取或上传文件内容**
5. **可视化空间地图**：ECharts Treemap 直观展示磁盘占用，一键进入清理
6. **AI 助手对话**：自然语言提问"哪些大文件可以删？""帮我腾出 5GB"
7. **体检报告卡片**：清理完成生成可分享的报告图，一键导出 PNG

## 快速开始

```bash
npm install        # 安装依赖
npm run start      # 构建渲染层并启动应用
npm run dist       # 打包成 Windows 安装包（NSIS）
```

> 要求 Node.js ≥ 18。启动后默认使用**本地模拟分类引擎**，无需 API Key 即可完整体验。

## 接入真实大模型

打开应用【设置】页：

| 平台     | Base URL                                            | 模型名          |
| -------- | --------------------------------------------------- | --------------- |
| DeepSeek | `https://api.deepseek.com/v1`                       | `deepseek-chat` |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus`     |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4`              | `glm-4-flash`   |

填入 API Key、取消勾选"使用本地模拟引擎"、保存即可。未配置 Key 或 API 调用失败时自动回退到本地引擎，演示永不中断。

## 官网与下载

`website/` 是独立的静态站点（介绍页 + 下载入口），不参与 Vite 构建，改完直接部署即可。

本地预览：

```bash
python -m http.server 8123 --directory website
# 浏览器打开 http://127.0.0.1:8123
```

发布流程（一条命令）：

```bash
npm run publish:site
```

它会依次完成：打包 Windows 安装包 → 复制到 `website/download/`（清掉旧版本）→ 计算大小和 SHA-256 → 回填 `website/assets/app.js` 的 `RELEASE` → 同步 `index.html` 里的版本号、文件名和更新日期。

每次打包输出到 `release/build-<时间戳>/`，不复用固定目录。原因是 Windows 搜索索引会长时间占用解包后的 `app.asar`，复用同一目录清空旧文件时会报 `EBUSY: resource busy or locked`。最新产物记录在 `release/.last-build.json`，构建目录只保留最近两次。

之后把整个 `website/` 目录部署到静态托管（GitHub Pages / Vercel / Netlify / OSS 静态网站等）即可。安装包约 88 MB，部分平台有单文件大小限制（如 Cloudflare Pages 25 MB），超限时只部署网页，把安装包放到对象存储 / GitHub Releases，并改 `app.js` 里的 `DIST.externalUrl`。

需要发新版本时，先改 `package.json` 的 `version`，再执行上面的命令；安装包文件名由版本号生成，页面文案会一起更新。

用户侧：打开网页 → 点下载 → 双击 exe → 按向导安装。未做代码签名，Windows 弹出 SmartScreen 时选「更多信息 → 仍要运行」。

## 项目结构

```
ai-cleaner/
├── electron/            # Electron 主进程
│   ├── main.js          # 窗口 + IPC + 删除安全校验
│   ├── preload.js       # 渲染进程安全桥接
│   ├── scanner.js       # 并发递归扫描引擎
│   ├── ai.js            # AI 分类服务（大模型 + 本地模拟双模式）
│   └── config.js        # 配置持久化
├── src/                 # Vue 3 渲染层
│   ├── store.js         # 全局状态
│   ├── views/           # 体检首页/清理清单/AI助手/报告/设置
│   └── components/      # Treemap 空间地图
├── dist/                # Vite 渲染层构建产物
├── release/             # electron-builder 输出（已 gitignore）
├── scripts/
│   ├── build-dist.js    # 打包到 release/build-<时间戳>/
│   └── publish-site.js  # 发布安装包到 website/ 并回填版本信息
├── website/             # 官网静态站点（介绍 + 下载入口）
│   ├── index.html
│   ├── assets/          # 样式、脚本、图标
│   └── download/        # 安装包存放处
└── index.html
```

## 安全设计

| 问题                    | 答案                                                                           |
| ----------------------- | ------------------------------------------------------------------------------ |
| 和 360 清理有什么区别？ | 它按规则删，我们按"理解"删；它可能误删，我们三级分级 + 理由解释 + 回收站可还原 |
| 文件内容会上传吗？      | 不会。只上传文件名/路径/大小/时间戳四项元数据，内容永不出本机                  |
| 误删了怎么办？          | 全部走系统回收站，可一键还原；系统目录从代码层面禁止删除                       |
| 没有网络能用吗？        | 能。本地模拟引擎离线可用，接入大模型后分类更智能                               |

## 安全与隐私说明（分享 / 使用前请阅读）

**源码与 API Key**
- 仓库中没有硬编码的 API Key 或 Token，默认 Key 为空，由使用者在【设置】页自行填写。
- Key 保存在本机配置文件中，优先使用 Electron `safeStorage` 加密；系统不支持加密时会退回明文保存，老系统用户需注意。
- 配置文件位于系统用户数据目录，不会进入 Git 仓库。

**AI 模式的数据外发**
- 未配置 Key 时使用本地模拟引擎，完全离线。
- 开启 AI 模式后，程序会把**完整文件路径**、大小、修改/访问时间发送给所配置的第三方大模型接口（默认 DeepSeek，可改成通义 / 智谱等），使用使用者自己的 API Key，**不读取或上传文件内容**。
- 完整路径中可能包含用户名、公司名、项目名等信息，介意的话请勿对敏感目录开启 AI 模式，或保持使用本地模拟引擎。

**文件删除安全**
- 清理操作调用系统接口将文件移入**回收站**，不是永久删除，可随时还原；系统目录有硬编码保护，删除路径还会二次校验必须在本次扫描范围内。
- AI 判断仅为建议，任何清理工具都存在误判可能。重要数据请先备份，再执行清理。

**安装包与分发**
- 安装包未做代码签名，Windows SmartScreen 会提示拦截，选择「更多信息 → 仍要运行」即可；请只从可信来源下载，并核对发布页提供的 SHA-256 校验值。
- 发布新版本建议上传至 GitHub Releases，不要把 `.exe` 放进 Git 仓库（已在 `.gitignore` 中忽略）。

**维护者备注**
- 公开仓库的 Git 提交历史会公开显示提交者邮箱；如在意隐私，请在 GitHub → Settings → Emails 开启「Keep my email addresses private」并使用 noreply 邮箱提交。
