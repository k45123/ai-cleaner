# Frontsize 组件模式库 - 跨风格组件指南

> 本文档提供通用组件的设计模式、变体和跨32种风格的实现指导。

---

## 🎯 核心组件模式

### 1. 按钮 (Buttons)

按钮是最关键的交互元素，所有风格都必须有清晰、可用的按钮设计。

#### 基础按钮变体

##### 1.1 主要按钮 (Primary Button)

**用途**: 主要行动号召 (CTA)，每个页面/区域唯一

**通用特征**:
- 最强视觉权重
- 主色背景，对比文本色
- 悬停状态明显
- 按压反馈 (scale-95 或位移)

**跨风格实现**:

```css
/* Flat Design */
.flat-primary {
  background: #3B82F6;
  color: white;
  border-radius: 6px;
  border: none;
  transition: all 200ms;
}
.flat-primary:hover {
  transform: scale(1.05);
  background: #2563EB;
}

/* Swiss */
.swiss-primary {
  background: #000000;
  color: white;
  border-radius: 0;
  text-transform: uppercase;
  font-weight: 900;
  letter-spacing: 0.05em;
}
.swiss-primary:hover {
  background: #FF3000;
}

/* Neo-brutalism */
.brutal-primary {
  background: #FF6B6B;
  color: #000;
  border: 3px solid #000;
  border-radius: 0;
  box-shadow: 4px 4px 0px #000;
}
.brutal-primary:hover {
  transform: translate(-1px, -1px);
  box-shadow: 6px 6px 0px #000;
}
.brutal-primary:active {
  transform: translate(2px, 2px);
  box-shadow: 2px 2px 0px #000;
}

/* Cyberpunk */
.cyber-primary {
  background: #00ff88;
  color: #0a0a0f;
  border: 2px solid #00ff88;
  clip-path: polygon(0 10px, 10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px));
  font-family: 'Orbitron', monospace;
  text-transform: uppercase;
}
.cyber-primary:hover {
  box-shadow: 0 0 10px #00ff88, 0 0 20px #00ff8860;
  text-shadow: 0 0 5px #00ff88;
}

/* Material */
.material-primary {
  background: #6750A4;
  color: white;
  border-radius: 9999px; /* 药丸形 */
  box-shadow: none;
  transition: all 300ms cubic-bezier(0.2, 0, 0, 1);
}
.material-primary:hover {
  background: rgba(103, 80, 164, 0.9); /* 状态层 */
  box-shadow: 0 4px 8px rgba(0,0,0,0.1);
}
.material-primary:active {
  transform: scale(0.95);
}
```

##### 1.2 次要按钮 (Secondary Button)

**用途**: 次要行动，不争夺注意力

**通用特征**:
- 边框或浅色背景
- 视觉权重低于主按钮
- 悬停时可见变化

**实现模式**:
```css
/* 边框样式 */
.secondary-outline {
  background: transparent;
  border: 2px solid currentColor;
  color: foreground;
}

/* 浅色背景 */
.secondary-tonal {
  background: muted; /* 10-20% 不透明度 */
  color: foreground;
  border: none;
}

/* 悬停填充 */
.secondary-fill-on-hover {
  background: transparent;
  border: 2px solid primary;
  color: primary;
  transition: all 200ms;
}
.secondary-fill-on-hover:hover {
  background: primary;
  color: on-primary;
}
```

##### 1.3 幽灵按钮 (Ghost Button)

**用途**: 低优先级行动，不干扰视觉流

**通用特征**:
- 透明背景
- 无边框或微妙边框
- 悬停时微妙变化

```css
.ghost {
  background: transparent;
  border: none;
  color: muted-foreground;
  transition: color 200ms;
}
.ghost:hover {
  color: foreground;
  background: rgba(0,0,0,0.05);
}
```

#### 按钮尺寸系统

```
小型 (sm):
  - 高度: 32-36px
  - 字体: 14px
  - 内边距: 8-16px
  - 用途: 紧凑布局

默认 (base):
  - 高度: 40-48px
  - 字体: 16px
  - 内边距: 12-24px
  - 用途: 通用按钮

大型 (lg):
  - 高度: 52-64px
  - 字体: 18px
  - 内边距: 16-32px
  - 用途: 主要 CTA

巨型 (xl):
  - 高度: 72px+
  - 字体: 20px+
  - 内边距: 24-48px
  - 用途: 英雄区域 CTA
```

#### 按钮图标组合

**左图标**:
```
[图标] 文本
padding: 12px 16px 12px 12px
gap: 8px
```

**右图标**:
```
文本 [图标]
padding: 12px 12px 12px 16px
gap: 8px
```

**图标动画** (悬停时):
- 箭头: translate-x(2px)
- 加号: rotate(90deg)
- 下拉: rotate(180deg)

---

### 2. 卡片 (Cards)

卡片是组织内容的通用容器。

#### 基础卡片结构

```html
<div class="card">
  <div class="card-header">  <!-- 可选 -->
    <div class="card-icon">...</div>
    <h3 class="card-title">标题</h3>
  </div>
  <div class="card-body">    <!-- 必需 -->
    <p class="card-text">内容...</p>
  </div>
  <div class="card-footer">  <!-- 可选 -->
    <button>行动</button>
  </div>
</div>
```

#### 卡片变体

##### 2.1 标准卡片

```css
.card-standard {
  background: surface;
  border: 1px solid border;
  border-radius: style-radius; /* 0-24px */
  padding: 24px;
  box-shadow: style-shadow;
  transition: all 300ms;
}
.card-standard:hover {
  transform: translateY(-2px);
  box-shadow: style-shadow-hover;
}
```

##### 2.2 贴纸卡片 (Playful Geometric)

```css
.card-sticker {
  background: white;
  border: 2px solid #1E293B;
  border-radius: 12px;
  box-shadow: 8px 8px 0px #E2E8F0;
  transition: all 300ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
.card-sticker:hover {
  transform: rotate(-1deg) scale(1.02);
}
```

##### 2.3 终端卡片 (Cyberpunk, Terminal)

```css
.card-terminal {
  background: #0a0a0f;
  border: 1px solid #2a2a3a;
  border-radius: 0;
  font-family: 'JetBrains Mono', monospace;
}
.card-terminal::before {
  content: '+--- SYSTEM STATUS ---+';
  display: block;
  border-bottom: 1px solid #2a2a3a;
  padding: 8px;
  color: #00ff88;
}
```

##### 2.4 新拟态卡片 (Neumorphism)

```css
.card-neumorphic {
  background: #E0E5EC;
  border-radius: 16px;
  box-shadow:
    8px 8px 16px #b8bec7,
    -8px -8px 16px #ffffff;
}
```

#### 卡片悬停效果

```css
/* 提升 */
.lift { transform: translateY(-4px); }

/* 缩放 */
.zoom { transform: scale(1.02); }

/* 摇摆 (Playful) */
.wiggle {
  animation: wiggle 300ms ease-in-out;
}
@keyframes wiggle {
  0%, 100% { transform: rotate(0deg); }
  25% { transform: rotate(-1deg); }
  75% { transform: rotate(1deg); }
}

/* 边框高亮 */
.border-highlight {
  border-color: accent;
  box-shadow: 0 0 0 3px rgba(accent, 0.2);
}

/* 颜色反转 */
.color-invert {
  background: accent;
  color: on-accent;
}
```

---

### 3. 输入框 (Inputs)

表单输入的核心组件。

#### 输入框类型

##### 3.1 标准下划线输入

```css
.input-underline {
  background: transparent;
  border: none;
  border-bottom: 2px solid border;
  border-radius: 0;
  padding: 12px 0;
  transition: border-color 200ms;
}
.input-underline:focus {
  outline: none;
  border-color: primary;
}
```

##### 3.2 填充输入框 (Material)

```css
.input-filled {
  background: surface-container-low;
  border: none;
  border-bottom: 2px solid outline;
  border-radius: 12px 12px 0 0; /* 顶圆底方 */
  padding: 16px;
}
.input-filled:focus {
  border-bottom-color: primary;
  outline: none;
}
```

##### 3.3 轮廓输入框

```css
.input-outlined {
  background: transparent;
  border: 2px solid border;
  border-radius: 8px;
  padding: 12px 16px;
  transition: all 200ms;
}
.input-outlined:focus {
  border-color: primary;
  box-shadow: 0 0 0 3px rgba(primary, 0.1);
  outline: none;
}
```

##### 3.4 终端输入框

```css
.input-terminal {
  background: #12121a;
  border: 1px solid #2a2a3a;
  border-radius: 0;
  font-family: 'JetBrains Mono', monospace;
  color: #00ff88;
  padding: 12px 12px 12px 32px; /* 左侧留给 > 提示符 */
  position: relative;
}
.input-terminal::before {
  content: '>';
  position: absolute;
  left: 12px;
  color: #00ff88;
}
```

#### 输入框状态

```css
/* 默认 */
.input { /* 基础样式 */ }

/* 悬停 */
.input:hover {
  border-color: border-hover;
}

/* 焦点 */
.input:focus {
  border-color: primary;
  box-shadow: focus-ring;
}

/* 错误 */
.input-error {
  border-color: destructive;
}
.input-error:focus {
  box-shadow: 0 0 0 3px rgba(destructive, 0.1);
}

/* 禁用 */
.input:disabled {
  background: muted;
  color: muted-foreground;
  cursor: not-allowed;
}

/* 成功 */
.input-success {
  border-color: success;
}
```

---

### 4. 导航 (Navigation)

#### 顶部导航栏

```css
.navbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 24px;
  background: surface;
  border-bottom: 1px solid border;
}

/* 不同风格变体 */
.navbar-flat {
  background: white;
  border-bottom: none;
  box-shadow: 0 1px 2px rgba(0,0,0,0.05);
}

.navbar-glass {
  background: rgba(255,255,255,0.8);
  backdrop-filter: blur(20px);
  border-bottom: 1px solid rgba(0,0,0,0.05);
}

.navbar-swiss {
  background: white;
  border-bottom: 4px solid black;
}

.navbar-cyber {
  background: #0a0a0f;
  border-bottom: 1px solid #00ff88;
  box-shadow: 0 0 10px rgba(0,255,136,0.3);
}
```

#### 导航链接

```css
.nav-link {
  position: relative;
  color: foreground;
  text-decoration: none;
  padding: 8px 16px;
  transition: color 200ms;
}

/* 下划线动画 */
.nav-link::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 50%;
  width: 0;
  height: 2px;
  background: primary;
  transition: all 300ms;
  transform: translateX(-50%);
}
.nav-link:hover::after {
  width: 80%;
}

/* 背景填充 */
.nav-link:hover {
  background: primary;
  color: on-primary;
  border-radius: 4px;
}

/* 颜色变化 */
.nav-link:hover {
  color: primary;
}
```

---

### 5. 模态框 (Modals)

#### 模态框结构

```html
<div class="modal-overlay">
  <div class="modal-container">
    <div class="modal-header">
      <h2>标题</h2>
      <button class="modal-close">×</button>
    </div>
    <div class="modal-body">
      内容...
    </div>
    <div class="modal-footer">
      <button class="btn-secondary">取消</button>
      <button class="btn-primary">确认</button>
    </div>
  </div>
</div>
```

#### 模态框样式

```css
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-container {
  background: surface;
  border-radius: style-radius;
  max-width: 500px;
  width: 90%;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
}

/* 动画 */
.modal-overlay {
  animation: fade-in 200ms ease-out;
}
.modal-container {
  animation: scale-in 200ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

@keyframes fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes scale-in {
  from {
    opacity: 0;
    transform: scale(0.95);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
```

---

### 6. 加载状态 (Loading States)

#### 旋转加载器

```css
.spinner {
  width: 24px;
  height: 24px;
  border: 3px solid border;
  border-top-color: primary;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
```

#### 脉冲加载器

```css
.pulse {
  width: 24px;
  height: 24px;
  background: primary;
  border-radius: 50%;
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.5;
    transform: scale(1.1);
  }
}
```

#### 骨架屏 (Skeleton)

```css
.skeleton {
  background: linear-gradient(
    90deg,
    muted 0%,
    rgba(muted, 0.5) 50%,
    muted 100%
  );
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
  border-radius: 4px;
}

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

#### 终端加载器

```css
.terminal-loader::after {
  content: '▌';
  animation: blink 1s step-end infinite;
}
@keyframes blink {
  50% { opacity: 0; }
}
```

---

### 7. 徽章与标签 (Badges & Tags)

#### 徽章变体

```css
.badge {
  display: inline-block;
  padding: 4px 12px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 9999px;
}

/* 实心 */
.badge-solid {
  background: primary;
  color: on-primary;
}

/* 轮廓 */
.badge-outline {
  background: transparent;
  border: 1px solid currentColor;
  color: primary;
}

/* 柔和 */
.badge-soft {
  background: rgba(primary, 0.1);
  color: primary;
}
```

---

### 8. 工具提示 (Tooltips)

```css
.tooltip {
  position: relative;
}

.tooltip::after {
  content: attr(data-tooltip);
  position: absolute;
  bottom: 100%;
  left: 50%;
  transform: translateX(-50%) translateY(-8px);
  padding: 8px 12px;
  background: #1E293B;
  color: white;
  font-size: 12px;
  white-space: nowrap;
  border-radius: 6px;
  opacity: 0;
  visibility: hidden;
  transition: all 200ms;
  pointer-events: none;
}

.tooltip:hover::after {
  opacity: 1;
  visibility: visible;
  transform: translateX(-50%) translateY(-4px);
}
```

---

### 9. 通知 (Toasts)

```css
.toast-container {
  position: fixed;
  top: 24px;
  right: 24px;
  z-index: 2000;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.toast {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  background: surface;
  border-left: 4px solid primary;
  border-radius: 4px;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
  animation: slide-in 300ms ease-out;
}

@keyframes slide-in {
  from {
    transform: translateX(100%);
    opacity: 0;
  }
  to {
    transform: translateX(0);
    opacity: 1;
  }
}
```

---

## 🎨 特殊效果模式

### 渐变系统

```css
/* 线性渐变 */
.gradient-linear {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
}

/* 径向渐变 */
.gradient-radial {
  background: radial-gradient(circle at top right, var(--color) 0%, transparent 40%);
}
```

### 纹理图案

```css
/* 点矩阵 */
.pattern-dots {
  background-image: radial-gradient(circle, currentColor 1px, transparent 1px);
  background-size: 16px 16px;
  opacity: 0.1;
}

/* 网格线 */
.pattern-grid {
  background-image:
    linear-gradient(currentColor 1px, transparent 1px),
    linear-gradient(90deg, currentColor 1px, transparent 1px);
  background-size: 24px 24px;
  opacity: 0.03;
}

/* 对角线 */
.pattern-diagonal {
  background: repeating-linear-gradient(
    45deg,
    transparent,
    transparent 10px,
    currentColor 10px,
    currentColor 11px
  );
  opacity: 0.02;
}

/* 扫描线 (Cyberpunk) */
.pattern-scanlines {
  background: repeating-linear-gradient(
    0deg,
    transparent,
    transparent 2px,
    rgba(0, 0, 0, 0.3) 2px,
    rgba(0, 0, 0, 0.3) 4px
  );
  pointer-events: none;
}
```

---

## 📱 响应式组件模式

### 网格系统

```css
/* 移动优先 */
.responsive-grid {
  display: grid;
  grid-template-columns: 1fr; /* 移动: 1列 */
  gap: 16px;
}

@media (min-width: 768px) {
  .responsive-grid {
    grid-template-columns: repeat(2, 1fr); /* 平板: 2列 */
  }
}

@media (min-width: 1024px) {
  .responsive-grid {
    grid-template-columns: repeat(3, 1fr); /* 桌面: 3列 */
  }
}
```

### 隐藏/显示

```css
/* 移动隐藏，桌面显示 */
.mobile-hidden {
  display: none;
}
@media (min-width: 1024px) {
  .mobile-hidden {
    display: block;
  }
}

/* 桌面隐藏，移动显示 */
.desktop-hidden {
  display: block;
}
@media (min-width: 1024px) {
  .desktop-hidden {
    display: none;
  }
}
```

---

## ♿ 可访问性模式

### 焦点环

```css
/* 通用焦点样式 */
:focus-visible {
  outline: none;
  ring: 2px solid primary;
  ring-offset: 2px;
}

/* 风格特定焦点 */
/* Swiss - 红色环 */
.swiss-focus:focus-visible {
  ring: 2px solid #FF3000;
}

/* Cyberpunk - 霓虹发光 */
.cyber-focus:focus-visible {
  box-shadow: 0 0 0 2px #0a0a0f, 0 0 0 4px #00ff88;
}

/* Material - 涟漪效果 */
.material-focus::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: 0 0 0 4px rgba(103, 80, 164, 0.3);
}
```

### ARIA 标签

```html
<!-- 图标按钮 -->
<button aria-label="关闭">
  <icon-x />
</button>

<!-- 加载状态 -->
<div role="status" aria-live="polite">
  <div class="spinner" aria-hidden="true"></div>
  <span class="sr-only">加载中...</span>
</div>

<!-- 展开/折叠 -->
<button aria-expanded="false" aria-controls="content">
  显示更多
</button>
<div id="content" hidden>
  内容...
</div>
```

---

## 🎯 组件选择决策树

```
需要展示可点击内容?
  ├─ 是 → 卡片组件
  │   └─ 选择风格: 标准贴纸终端玻璃新拟态
  └─ 否 → 继续

需要用户输入数据?
  ├─ 是 → 输入框组件
  │   └─ 选择类型: 下划线填充轮廓终端
  └─ 否 → 继续

需要触发行动?
  ├─ 是 → 按钮组件
  │   ├─ 主要CTA? → 主按钮
  │   ├─ 次要行动? → 次按钮
  │   └─ 低优先级? → 幽灵按钮
  └─ 否 → 继续

需要导航?
  ├─ 是 → 导航组件
  │   └─ 类型: 顶部侧边底部
  └─ 否 → 其他组件...
```

---

## 📚 推荐资源

- [Tailwind UI Components](https://tailwindui.com/) - 高质量组件示例
- [Headless UI](https://headlessui.com/) - 无样式可访问组件
- [Radix UI](https://www.radix-ui.com/) - 低级UI原语
- [A11y Project Component Checklist](https://www.a11yproject.com/checklist/) - 可访问性检查

---

*最后更新: 2025-01-08*
