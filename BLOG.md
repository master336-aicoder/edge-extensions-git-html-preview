# 从 0 到上架：Microsoft Edge 扩展开发实战

> 以 **Git HTML Preview** 为例，完整记录一个 Manifest V3 扩展从需求、技术选型、核心代码实现、加固、打包，到提交 Microsoft Edge Add-ons 商店的全过程。本文中的配置与代码均来自真实项目，可直接作为同类扩展的参考模板。

---

## 一、背景与目标

在 GitHub、GitLab 上查看仓库里的 `.html` 文件时，浏览器展示的是语法高亮后的源码，而不是渲染结果。对于前端示例、静态页面 Demo、邮件模板等场景，开发者经常需要“先渲染看看效果”。

我们的目标是开发一个 Edge 插件：

- 在 Git 仓库的 HTML 文件页面一键预览渲染结果
- 支持 GitHub、GitLab，以及自建 GitLab / Gitea / Gogs / Bitbucket 等任意域名 Git 服务
- 相对路径的 CSS / JS / 图片能够正常加载
- 预览页面里的内联脚本、外部脚本、事件处理器能够执行
- 最终打包为 ZIP，提交到 Edge 扩展商店

项目最终版本为 `1.1.0`，源码仓库：

```
https://pa.master336.cn:3080/share/edge/edge-extensions-git-html-preview.git
```

---

## 二、技术方案选型

### 2.1 为什么不能用 `srcdoc` 或 `data:` URL

最直观的做法是把抓到的 HTML 塞进 iframe：

```js
iframe.srcdoc = html;
// 或
iframe.src = 'data:text/html;base64,' + btoa(html);
```

但这两条路都走不通：

- **`srcdoc` 会继承宿主页面的 CSP**。GitHub 的 CSP 中有严格的 `script-src ... 'strict-dynamic'`，预览 HTML 里的脚本会被全部拦截。
- **`data:` URL 同样是“全局唯一标识符”**，按 CSP 规范也会继承创建方 CSP。在扩展页里，默认 CSP 是 `script-src 'self'; object-src 'self';`，因此会出现如下错误：

```
Executing inline script violates the following Content Security Policy directive
'script-src 'self' 'wasm-unsafe-eval' 'inline-speculation-rules' ...'
```

### 2.2 最终方案：manifest 沙箱页

Chrome / Edge 为 MV3 提供了一个“逃逸舱”：在 `manifest.json` 中声明 `sandbox.pages` 的页面：

- 运行在**独立 opaque origin**
- 使用**单独的、宽松的 CSP**（默认允许 `unsafe-inline` 和 `unsafe-eval`）
- **无法访问扩展 API、Cookie、其他扩展页 DOM**
- 只能通过 `postMessage` 与扩展页通信

这正是渲染“不可信 HTML”的理想场所。

### 2.3 相对资源的 MIME 问题

`raw.githubusercontent.com` 对所有文件都返回 `Content-Type: text/plain; charset=utf-8`，并带有 `X-Content-Type-Options: nosniff`。浏览器会因为 MIME 不匹配而拒绝加载相对路径的 CSS 和 JS。

解决方案：检测到 final URL 是 `raw.githubusercontent.com` 时，自动尝试 `cdn.jsdelivr.net/gh/owner/repo@ref/path`，jsDelivr 会返回正确 MIME 类型。探测失败则回退到 raw 地址。

### 2.4 全站点权限

由于要支持用户自建 Git 服务，构建时无法枚举所有域名，因此申请 `<all_urls>`。为降低风险，代码中做了约束：

- 内容脚本只在 URL 命中 Git 源文件路径且扩展名为 `.html/.htm/.xhtml` 时才显示按钮
- URL 判断只看 `pathname`，忽略查询参数与片段
- 只接受 `http:` / `https:` 协议
- 不收集、不上传任何用户数据

---

## 三、项目结构与关键文件

```
.
├── manifest.json       # 扩展配置
├── background.js       # MV3 Service Worker
├── content.js          # 内容脚本：注入按钮
├── url-utils.js        # URL 解析公共模块
├── preview.html        # 预览页结构
├── preview.css         # 预览页样式
├── preview.js          # 下载、改写、渲染调度
├── sandbox.html        # 沙箱渲染页
├── icons/              # 扩展图标 16/48/128
├── store-icon.png      # 商店展示图 300x300
├── pack.ps1            # 打包脚本
├── 打包.bat            # Windows 一键打包入口
├── package.json        # npm run pack
├── README.md           # 使用文档
└── BLOG.md             # 本文
```

---

## 四、重点配置详解：`manifest.json`

```json
{
  "manifest_version": 3,
  "name": "Git HTML Preview",
  "version": "1.1.0",
  "description": "在 GitHub、GitLab 及各类自建 Git 站点中一键预览 HTML 文件的渲染效果。",
  "permissions": ["scripting", "tabs"],
  "host_permissions": ["<all_urls>"],
  "background": { "service_worker": "background.js" },
  "sandbox": { "pages": ["sandbox.html"] },
  "content_security_policy": {
    "sandbox": "sandbox allow-scripts allow-forms allow-popups allow-modals allow-popups-to-escape-sandbox; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: http: data:; object-src 'self'; child-src 'self' https: http:; connect-src 'self' https: http:; img-src 'self' https: http: data: blob:; style-src 'self' 'unsafe-inline' https: http:; font-src 'self' https: http: data:; media-src 'self' https: http: data:"
  },
  "action": { "default_title": "预览当前页面的 HTML 文件" },
  "commands": {
    "preview-html": {
      "suggested_key": { "default": "Alt+Shift+P" },
      "description": "预览当前 HTML 文件"
    }
  },
  "content_scripts": [{
    "matches": ["<all_urls>"],
    "js": ["url-utils.js", "content.js"],
    "run_at": "document_idle"
  }],
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
```

### 逐项说明

| 字段 | 作用 |
| --- | --- |
| `manifest_version: 3` | MV3，禁止远程托管代码，后台改为 Service Worker |
| `permissions: scripting` | 工具栏/快捷键触发时，按需注入内容脚本 |
| `permissions: tabs` | 读取活动标签页 URL/ID，打开预览标签页 |
| `host_permissions: <all_urls>` | 支持任意域名 Git 站点，并 fetch 原始文件 |
| `background.service_worker` | 扩展的事件中枢 |
| `sandbox.pages` | 声明 `sandbox.html` 为沙箱页，获得宽松 CSP |
| `content_security_policy.sandbox` | 放行的脚本/样式/图片/连接/子框架来源；**必须包含 `sandbox` 指令且不能含 `allow-same-origin`** |
| `commands` | 注册 `Alt+Shift+P` 快捷键 |
| `content_scripts.matches` | 全局注入，但按钮只在识别到 Git 源文件时显示 |
| `icons` | 工具栏与扩展管理页图标 |

> 注意：`content_security_policy` 只写 `sandbox` 一个键是合法的，未指定的 `extension_pages` 使用默认值。

---

## 五、核心文件实现

### 5.1 `url-utils.js`：统一 URL 解析

职责是把各种 Git 站点 URL 转换成 raw 地址：

```js
function rawUrlFromPageUrl(pageUrl) {
  // 只接受 http(s)
  const u = new URL(pageUrl);
  const path = u.pathname; // 关键：忽略 ? 查询串与 # 片段

  let rawPath = null;
  if (path.includes('/-/blob/')) rawPath = path.replace('/-/blob/', '/-/raw/');           // GitLab
  else if (path.includes('/blob/')) rawPath = path.replace('/blob/', '/raw/');             // GitHub
  else if (path.includes('/src/branch/')) rawPath = path.replace('/src/branch/', '/raw/branch/'); // Gitea
  else if (path.includes('/src/')) rawPath = path.replace('/src/', '/raw/');               // Bitbucket
  else if (path.includes('/browse/')) rawPath = path.replace('/browse/', '/raw/');         // Bitbucket Server

  if (!rawPath) return null;

  // 页面查询参数（?type=ddd、?plain=1、?ref_type=heads）一律丢弃；
  // 仅保留 Bitbucket 的 at，因为它携带 ref 信息
  const at = new URLSearchParams(u.search).get('at');
  const suffix = at ? '?at=' + encodeURIComponent(at) : '';
  return new URL(rawPath + suffix, u.origin).href;
}
```

`findRawLinkInDom()` 优先取页面上的 Raw 按钮，因为它可以正确处理含斜杠的分支名（如 `feature/new-ui`）。识别依据包括链接文本、`aria-label`、`title`，且同样只看 `pathname` 中是否含 `raw` 路径段。

### 5.2 `background.js`：事件中枢

```js
importScripts('url-utils.js');

function openPreviewTab(info) {
  // 校验协议，拒绝 javascript: 等地址
  if (!info || !isHttpUrl(info.rawUrl)) return;

  const query = new URLSearchParams({
    url: info.rawUrl,
    name: info.fileName.slice(0, 200),
    page: info.pageUrl
  });
  chrome.tabs.create({
    url: chrome.runtime.getURL('preview.html') + '?' + query.toString()
  });
}

async function previewActiveTab(tab) {
  // 1) 先尝试给当前标签页发消息（内容脚本已存在）
  // 2) 失败则注入 url-utils.js + content.js 再发一次
  // 3) 仍失败则从 tab.url 兜底推导 raw 地址
}
```

要点：

- `importScripts('url-utils.js')` 让 Service Worker 复用 URL 解析逻辑
- `openPreviewTab` 用 `URLSearchParams` 编码，避免特殊字符破坏查询串
- 兜底路径会再次按 `pathname` 校验扩展名，避免把 `.js` 文件误当成 HTML

### 5.3 `content.js`：页面按钮与识别

- 用 **Shadow DOM** 注入按钮，避免被站点 CSS 污染
- 按 `location.href` 缓存 `getPageInfo()`，不重复遍历 DOM
- 监听 `pushState` / `replaceState` / `popstate` / `pjax:end` / `turbo:load`，适配 SPA
- MutationObserver 只在疑似 Git 源文件路径时启用，200ms 节流
- `sendMessage` 使用回调形式读取 `chrome.runtime.lastError`，避免扩展重载后未捕获异常

```js
function getPageInfo() {
  const href = location.href;
  if (cachedHref === href && cachedInfo) return cachedInfo;
  // ...解析文件名、rawUrl
}
```

### 5.4 `preview.js`：下载、改写与渲染调度

三个关键函数：

#### （1）`fetchWithTimeout`

```js
function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(timer));
}
```

主文件下载 30 秒超时，CDN 探测每次 4 秒，避免网络卡死。

#### （2）`buildPreviewDocument`

```js
let html = source
  .replace(/<base\b[^>]*>/gi, '')
  .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy\b[^>]*>/gi, '');

const baseTag = `<base href="${safeBase}">`;
// 插入到 <head> 之后；没有 head 则插入到 <!doctype> 之后
```

随后注入辅助脚本：

- `a[href^="#"]`：阻止默认行为并 `scrollIntoView`
- 普通 `http(s)` 链接：在新标签页打开

#### （3）就绪握手

```js
let sandboxReady = false;
let pendingHtml = null;
let renderGeneration = 0;

window.addEventListener('message', (event) => {
  if (event.source !== frame.contentWindow) return;
  if (event.data?.type !== 'git-html-preview:ready') return;
  if (event.data.generation !== renderGeneration) return; // 忽略旧文档

  sandboxReady = true;
  if (pendingHtml !== null) postToSandbox(pendingHtml);
});

function resetSandbox() {
  renderGeneration++;
  sandboxReady = false;
  pendingHtml = null;
  frame.src = `sandbox.html?g=${renderGeneration}&t=${Date.now()}`;
  pingSandboxWithRetries();
}
```

### 5.5 `sandbox.html`：安全渲染

```html
<script>
  var myGeneration = new URLSearchParams(location.search).get('g') || '';
  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (data.type === 'git-html-preview:ping' &&
        String(data.generation) === myGeneration) {
      window.parent.postMessage({
        type: 'git-html-preview:ready',
        generation: data.generation
      }, '*');
    }
    if (data.type === 'git-html-preview:render' && typeof data.html === 'string') {
      document.open();
      document.write(data.html);
      document.close();
    }
  });
</script>
```

`myGeneration` 来自 URL，保证旧文档即使迟到地回应 ping，也不会被父页误认为当前文档就绪。

---

## 六、踩过的坑与修复

| 问题 | 现象 | 修复 |
| --- | --- | --- |
| CSP 拦截内联脚本 | 预览缺样式/脚本，控制台报 `script-src 'self'` | 改用 manifest 沙箱页，自定义 sandbox CSP |
| 首次打开空白，刷新恢复 | 消息发进正在被替换的旧 iframe 文档 | 增加 generation 就绪握手 + 多次 ping |
| `.html?type=ddd` 识别 | 查询参数干扰 | 所有 URL 判断只取 `pathname` |
| 工具栏误预览 `.js` | 兜底逻辑未校验扩展名 | 兜底路径增加 HTML 扩展名校验 |
| PowerShell 脚本乱码 | Win PS 5.1 把无 BOM UTF-8 当 ANSI | 打包脚本改为纯 ASCII |
| AI 生成图标失败 | `Invalid credential` | 用 System.Drawing 本地绘制 300×300 PNG |
| raw 文件 MIME 错误 | CSS/JS 被拒 | 自动探测 jsDelivr CDN 作为资源 base |

---

## 七、打包与版本管理

`pack.ps1` 要点：

1. 读取 `manifest.json` 的 `version`
2. 校验所有必需文件存在
3. 复制到临时 staging 目录
4. 清理 `dist/` 中的旧版本 ZIP
5. `Compress-Archive` 生成 `git-html-preview-v<version>.zip`
6. `finally` 中删除 staging 目录

一键入口：

```bat
@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0pack.ps1"
pause
```

也可运行 `npm run pack`。

**版本升级规则**：商店要求每次上传的包版本号递增。本文项目从 `1.0.0` 升到 `1.1.0`，下次更新应为 `1.1.1` 或更高。

输出包：

```
dist/git-html-preview-v1.1.0.zip
```

---

## 八、发布到 Microsoft Edge Add-ons

### 8.1 开发者账号

- 在 <https://partner.microsoft.com/dashboard/microsoftedge/public/login> 注册
- 必须用**个人 Microsoft 账户（MSA）**，Work/School 账户不支持直接注册
- 状态 `Enrolled / 已报名` 只表示提交注册，微软仍会做 enrollment verification，通常 3–5 个工作日

### 8.2 创建提交

1. Home → Workspaces → **Edge** 卡片
2. **Create new extension**
3. 上传 ZIP；包内 `manifest.json` 必须在根目录
4. 依次填写 Availability、Properties、Store listing、Privacy

### 8.3 隐私页填写模板

#### Single Purpose

> 在 GitHub、GitLab 及自建 Git 站点中，将仓库内的 HTML 源文件渲染为可交互的预览页面。

#### 权限理由（Permission justification）

**`scripting`**

> 仅当用户点击工具栏图标或按 Alt+Shift+P，且当前标签页没有已注入的内容脚本时，后台才注入 url-utils.js 和 content.js 以显示预览按钮。不会自动向任意页面注入脚本。

**`tabs`**

> 用于读取活动标签页 URL/ID 判断是否为受支持的 Git 源文件页面，并打开预览标签页。不读取或存储浏览历史。

**`<all_urls>`（主机权限理由）**

> 支持自建 GitLab / Gitea / Gogs / Bitbucket 等任意域名 Git 服务，构建时无法枚举所有主机。内容脚本只在 URL 命中 Git 源文件路径且以 .html/.htm/.xhtml 结尾时显示按钮；扩展只读取该文件原始文本用于渲染，不收集或上传任何用户数据。公开 GitHub 的相对资源可能从 cdn.jsdelivr.net 加载以获得正确 MIME，请求中不含用户数据。

#### 远程代码

选择 **No / 否**，并说明：

> 所有扩展 JavaScript 均随包分发；被预览的 HTML 是不可信内容，仅在独立 origin 的沙箱 iframe 中渲染，沙箱无扩展 API 与 Cookie 权限。

#### 脚本说明（制表符分隔）

```text
脚本文件	类型	作用	触发方式	网络/数据访问
background.js	MV3 Service Worker	响应工具栏点击和快捷键，打开预览标签页	用户主动触发	无外部请求
content.js	Content Script	注入预览按钮，识别 HTML 文件与 Raw 地址	注入后自动判断	无网络请求
url-utils.js	URL 解析模块	blob/src/browse 路径转 raw 地址	被其他脚本调用	无
preview.js	扩展页脚本	下载源码、改写 HTML、沙箱通信	用户点击预览后	Git raw / jsDelivr
sandbox.html	沙箱渲染页	渲染并执行预览 HTML 中的脚本	由 preview.js 调用	仅加载相对资源
```

#### 认证说明（Notes for certification）

> 测试步骤：打开任意公开 Git 仓库中的 .html 文件页面 → 点击右下角「预览 HTML」→ 新标签页应渲染出页面。私有仓库需提供测试账号。

### 8.4 图标要求

- 推荐 **300 × 300 px**，最小 128 × 128，比例 1:1
- 本文生成了 `store-icon.png`，蓝色底 + 白色眼睛 + `< >` 代码括号

### 8.5 状态流转

| 状态 | 含义 |
| --- | --- |
| In draft | 草稿 |
| **In review** | 审核中，最长 7 个工作日 |
| Waiting to publish | 审核通过，等待发布 |
| In the store | 已上架 |
| Review failed | 审核失败，需改版本重新提交 |

---

## 九、Git 协作

源码托管在内网 Git 服务：

```bash
git init -b main
git remote add origin https://pa.master336.cn:3080/share/edge/edge-extensions-git-html-preview.git
git add .
git commit -m "Initial commit"
git push -u origin main
```

`.gitignore` 排除 `dist/`、`*.zip`、`node_modules/` 等生成物，只提交源码与文档。

---

## 十、总结

本文完整还原了一个 MV3 扩展从需求到上架的全过程。几个最值得复用的经验：

1. **预览不可信 HTML 必须用 manifest 沙箱页**，`srcdoc` 和 `data:` URL 都会继承 CSP。
2. **URL 判断只看 `pathname`**，永远显式忽略查询参数和片段。
3. **iframe 通信要靠带代际编号的握手**，不能只依赖 `load` 事件，否则首开空白。
4. **权限要能讲清楚理由**：`<all_urls>` 必须有明确、单一用途和最小行为约束，否则审核容易被拒。
5. **打包脚本用纯 ASCII**，避免 Windows PowerShell 5.1 的编码坑。
6. **版本号每次提交都要递增**，这是商店更新的硬性要求。

希望这篇实战记录能帮你少踩几个我们踩过的坑。
