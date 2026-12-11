# Git HTML Preview

一个用于 Microsoft Edge / Chromium 浏览器的 MV3 扩展：在 GitHub、GitLab 以及各类自建 Git 站点的仓库文件页面查看 `.html` / `.htm` / `.xhtml` 文件时，一键把源码渲染成真实页面，而不是只查看语法高亮后的文本。

项目地址：<https://pa.master336.cn:3080/share/edge/edge-extensions-git-html-preview.git>

---

## 1. 功能特性

- **一键预览**：在支持的 HTML 文件页面右下角自动显示「预览 HTML」浮动按钮
- **新标签页渲染**：预览在独立标签页中打开，不干扰原仓库页面
- **相对资源可用**：自动注入 `<base>`，让 CSS / JavaScript / 图片等相对路径指向文件所在目录
- **公开 GitHub 自动加速**：检测到 `raw.githubusercontent.com` 时，自动切换到 jsDelivr CDN 作为资源源，规避 GitHub raw 服务统一返回 `text/plain` 导致 CSS/JS 被浏览器 MIME 拦截的问题；私有仓库或 CDN 不可用时自动回退到原始 Raw 地址
- **脚本完整执行**：预览内容运行在扩展的沙箱页面中，内联脚本、内联事件处理器、外部脚本和 `eval()` 均可执行
- **安全隔离**：沙箱页运行在独立 origin，无法访问扩展 API、站点 Cookie 或原仓库页面 DOM
- **交互完整**：页内 `#anchor` 锚点可正常跳转，普通链接在新标签页打开
- **多种触发方式**：页面浮动按钮、工具栏图标、键盘快捷键 `Alt+Shift+P`
- **预览页工具栏**：重新加载、复制 Raw 链接、查看源码，以及当前资源源状态提示
- **全站点权限**：申请 `<all_urls>`，支持 GitHub、GitLab（含多层 group）、Gitea / Gogs、Bitbucket / Bitbucket Server 以及任意自建 Git 服务；按钮只在实际识别到 Git 源文件页面时才出现

---

## 2. 支持的文件与站点

| 站点 | 源文件 URL 形式 | 说明 |
| --- | --- | --- |
| GitHub | `/owner/repo/blob/<ref>/path/file.html` | 支持含斜杠的分支名（优先读取页面 Raw 按钮） |
| GitLab | `/group/subgroup/repo/-/blob/<ref>/path/file.html` | 支持多层 group 与自建 GitLab |
| Gitea / Gogs | `/owner/repo/src/branch/<branch>/path/file.html` | 同时支持 `src/tag/`、`src/commit/` |
| Bitbucket | `/owner/repo/src/<ref>/path/file.html?at=...` | 同时支持 Bitbucket Server 的 `/browse/` |

支持扩展名：`.html`、`.htm`、`.xhtml`（不区分大小写）。

**查询参数不影响识别**：例如 `xxx.html?type=ddd`、`?plain=1`、`?ref_type=heads`、`#top` 等，URL 判断只看 `pathname`（忽略 `?` 后的查询串和 `#` 后的片段），因此都能正常显示预览按钮。生成 Raw 地址时也会丢弃无关查询参数；仅保留 Bitbucket 的 `at` 参数，因为它携带分支/ref 信息。

---

## 3. 安装

### Microsoft Edge

1. 打开 `edge://extensions`
2. 开启左下角「开发人员模式」
3. 点击「加载解压缩的扩展」，选择本仓库目录（包含 `manifest.json` 的那一层）
4. Edge 会提示扩展可「读取和更改您在所有网站上的数据」，这是支持自建 Git 站点所必需的权限，确认即可
5. 打开任意 Git 仓库中的 HTML 文件，点击右下角「预览 HTML」

### Chrome / Brave 等 Chromium 浏览器

1. 打开 `chrome://extensions`
2. 开启「开发者模式」
3. 「加载已解压的扩展程序」选择本目录

### 商店版本

使用本文第 5 节打包出的 ZIP，上传到 Microsoft Edge Add-ons 开发者中心即可。微软认证最长需要 7 个工作日。

---

## 4. 使用方式

### 4.1 页面按钮

打开一个 HTML 源文件页面，例如：

```
https://github.com/owner/repo/blob/main/demo/index.html
```

页面右下角出现蓝色「预览 HTML」按钮，点击后自动在新标签页打开渲染结果。

### 4.2 工具栏按钮

点击浏览器工具栏中的扩展图标，会自动识别当前标签页是否为受支持的 HTML 源文件页面并打开预览。

### 4.3 快捷键

默认快捷键为 `Alt + Shift + P`，可在浏览器扩展快捷键设置中修改。

### 4.4 预览页

预览页顶部工具栏包含：

- **重新加载**：重新下载文件并渲染
- **复制 Raw 链接**：复制当前文件的原始文件地址
- **查看源码**：跳转回 Git 站点的源文件页面

底部状态栏显示最终使用的资源源：

- `jsDelivr CDN`：相对资源走 CDN，MIME 正确，效果最好
- `原始 Raw（部分资源可能受 MIME 限制）`：回退到站点 raw 地址
- `不可用`：下载失败（常见于私有仓库未登录）

---

## 5. 打包方式

### 方式一：双击打包（推荐）

直接双击仓库根目录下的：

```
打包.bat
```

脚本会自动读取 `manifest.json` 中的版本号，生成：

```
dist/git-html-preview-v<版本号>.zip
```

例如当前版本会生成 `dist/git-html-preview-v1.1.0.zip`。

### 方式二：npm 命令

在仓库根目录执行：

```bash
npm run pack
```

### 方式三：PowerShell

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File pack.ps1
```

### 打包内容

ZIP 内 `manifest.json` 位于压缩包**根目录**，可直接上传 Edge 附加组件商店，或解压后用「加载解压缩的扩展」安装。

包含文件：

```
manifest.json
background.js
content.js
url-utils.js
preview.html
preview.css
preview.js
sandbox.html
icons/icon16.png
icons/icon48.png
icons/icon128.png
```

自动排除：`README.md`、`pack.ps1`、`打包.bat`、`package.json`、`dist/` 自身以及旧版本 ZIP。脚本每次运行会清理 `dist` 中的旧版本包，只保留当前版本。

### 版本升级

1. 修改 `manifest.json` 中的 `version`
2. 重新运行打包脚本
3. 在 Partner Center 上传新 ZIP

---

## 6. 工作原理

1. **识别页面**：`content.js` 注入到所有站点，但只在 URL 命中 Git 源文件路径且扩展名为 HTML 时才显示按钮。Raw 地址优先取页面上的 Raw 链接，从而正确处理含斜杠的分支名；找不到时用 `url-utils.js` 按站点规则推导。
2. **下载源码**：`background.js` 打开 `preview.html`，由插件页使用 `fetch`（携带登录态、跟随重定向）取得文件文本。
3. **兼容处理**：移除源 HTML 中已有的 `<base>` 和 CSP meta 标签，注入指向 raw/CDN 目录的 `<base>`，并注入少量辅助脚本用于锚点跳转和链接新窗口打开。
4. **沙箱渲染**：通过 `postMessage` 把 HTML 交给 `sandbox.html`。该页面在 manifest 的 `sandbox.pages` 中声明，拥有独立 origin 和宽松 CSP，因此内联/外部脚本都能执行，同时无法访问扩展 API 与站点数据。
5. **就绪握手**：父页带代际编号 `ping`，沙箱页回 `ready`，父页收到后才发送渲染内容，避免首次打开时消息发进旧文档导致空白。

### 健壮性加固

- 所有 URL 判断只看 `pathname`，忽略查询参数与片段；只接受 `http:` / `https:` 地址，拒绝 `javascript:` 等协议
- 工具栏图标的兜底逻辑会再次校验扩展名，避免把 `.js` 等非 HTML 文件误当作预览目标
- 下载与 CDN 探测均设置超时，网络异常不会让预览页一直卡在 loading
- 内容脚本按 URL 缓存解析结果，并只在疑似 Git 源文件页面监听 DOM 变化，降低全站点注入的性能开销
- 扩展重载后消息发送失败会被安全处理，不再产生未捕获异常
- 页内锚点解码和 Raw 链接检索都做了异常兜底

> 为什么不用 `srcdoc` 或 `data:` URL：两者都会继承创建方的 CSP。GitHub 的严格 CSP 和扩展页默认 `script-src 'self'` 都会阻止预览文件中的脚本执行。

---

## 7. 已知限制

- 私有仓库需要已经在对应站点登录；若 raw 地址返回登录页，预览会显示登录页内容
- jsDelivr 仅覆盖公开 GitHub 仓库；GitLab / 私有仓库回退到 raw 源，其 `text/plain` 可能让相对 CSS/JS 被浏览器拒绝加载
- 根路径引用（如 `/assets/app.css`）会指向资源域名根目录，可能无法正确加载
- 使用 ES Module 的脚本可能因跨源 CORS 限制无法加载
- 页面自身自带的 CSP meta 会被移除，以还原「本地打开 HTML」的效果

---

## 8. 项目结构

```
.
├── manifest.json       # 扩展配置：权限、后台、内容脚本、沙箱页与 CSP
├── background.js       # 后台脚本：打开预览标签、响应工具栏按钮/快捷键
├── content.js          # 内容脚本：注入浮动按钮、识别 HTML 文件
├── url-utils.js        # 通用 URL 解析：blob/src/browse 路径转 raw 地址
├── preview.html        # 预览页结构
├── preview.css         # 预览页样式（支持深色模式）
├── preview.js          # 下载源码、兼容处理、与沙箱页通信
├── sandbox.html        # 沙箱渲染页，执行预览文件中的脚本
├── icons/              # 扩展图标（16 / 48 / 128）
├── pack.ps1            # PowerShell 打包脚本
├── 打包.bat            # Windows 一键打包入口
├── package.json        # npm run pack 入口
└── README.md           # 本文档
```

---

## 9. 调试与开发

1. 修改源码后，到 `edge://extensions` 点击该扩展的「重新加载」
2. 内容脚本调试：在 Git 文件页面按 `F12`，在 Sources 中找到内容脚本的 isolated world
3. 预览页调试：在预览标签页按 `F12`，查看 `postMessage` 与 `sandbox.html` 的执行情况
4. 后台脚本调试：在 `edge://extensions` 打开该扩展的「Service Worker」检查器

---

## 10. 上传商店提示

申请 `<all_urls>` 权限时，建议在提交说明中写明：

> 该扩展用于预览任意 Git 托管平台（包括用户自建 GitLab / Gitea / Bitbucket）仓库中的 HTML 文件，需要在这些站点注入按钮并读取原始文件内容，因此申请所有站点权限。

同时建议提供测试账号（如需要）和测试步骤：

1. 打开任意公开仓库的 `.html` 文件页面
2. 点击右下角「预览 HTML」
3. 确认新标签页渲染出页面，且样式与脚本正常加载

---

# 关于作者

> 源码猿（master336）—— 一个把「踩过的坑」写成「别人脚下的路」的技术作者。

## 一句话介绍

**源码猿（master336）**，现就职于**某公司**，担任**高级技术架构师 / 产品售前专家**（腾讯云开发者社区认证）。长期深耕 Java 后端与分布式架构，近年将主要精力投向 **AI Agent、大模型私有化部署与工程化落地**，坚持用「能跑通、可复现、讲原理」的标准写每一篇文章。

## 身份与平台

| 平台 | 主页 | 身份 / 荣誉 |
| --- | --- | --- |
| CSDN 博客 | [master336.blog.csdn.net](https://master336.blog.csdn.net) | 人工智能领域**新星创作者**，原力等级 **298**，累计获赞 **461** 次、评论 **86** 条 |
| 腾讯云开发者社区 | [cloud.tencent.com/developer/user/1558800](https://cloud.tencent.com/developer/user/1558800) | 认证作者 · 某公司｜高级技术架构师、产品售前专家 |

## 技术视野

作者的写作版图横跨「从底层到应用、从传统工程到 AI 原生」的完整链路：

- **后端与架构**：Java、Spring / SpringBoot / SpringCloud、微服务架构、Maven
- **数据与存储**：MySQL、Redis、PostgreSQL、Greenplum、GaussDB、ETL 与大数据处理
- **运维与基础设施**：Linux、Nginx、操作系统、网络协议（TCP/UDP、HTTP/HTTPS、OSI 七层模型）、RabbitMQ
- **前端与客户端**：JavaScript、CSS、Vue.js、HTML、Android、微信小程序
- **AI 与智能化**：机器学习、NLP、图像处理、数据分析、AIGC
- **AI 工程化（近期主线）**：AI Agent 架构与多智能体协同、Ollama / ComfyUI 私有大模型部署、MCP 协议、Skill 资产化、大模型评测与上下文召回

## 写作风格

不同于「Hello World 式」的速食教程，作者的文章有三个鲜明特点：

1. **讲透原理** —— 不满足于告诉你「怎么做」，更在意解释「为什么这么做」；
2. **给出可落地的工程** —— 完整目录结构、核心代码、硬件选型、避坑清单，拿来就能改；
3. **有数据、有出处** —— 明确区分哪些是实测、哪些是预测、哪些不可横向比较，拒绝拍脑袋结论。

近期在腾讯云开发者社区连续产出《用 CodeArts 把一个自托管云相册真正做完》《Ollama 私有大模型部署与生态配置完全指南》《从零构建 AI Agent：一份写给工程师的深度开发指南》《一次讲透 HTTP 与 HTTPS》等长文，几乎保持日更节奏。

## 联系方式

- CSDN：[https://master336.blog.csdn.net](https://master336.blog.csdn.net)
- 腾讯云开发者社区：[https://cloud.tencent.com/developer/user/1558800](https://cloud.tencent.com/developer/user/1558800)

---

## ☕ 支持作者

看到这里，说明你已经陪我读到了文章的最后。

如果这些文字曾经帮你**少踩一个坑、少熬一个夜、少走一次弯路**，那它就是有价值的。写作这件事，靠的不只是兴趣，还有一台够用的机器、几个付费的实验环境、以及愿意花在查证与实测上的时间。

**你的每一份支持，都会变成下一篇文章里的一个真实实验、一次更深入的拆解。**

> 不用有压力 —— 一杯咖啡的钱，就足够让我开心很久。
> 当然，一个点赞、一条评论、一次转发，同样是最好的鼓励。

### 打赏渠道

<div align="center">

| 微信支付 | 支付宝 |
| :---: | :---: |
| ![微信支付二维码](images/wx.png) | ![支付宝二维码](images/zfb.jpg) |
| *推荐使用微信支付* | *支持信用卡 / 花呗付款* |

</div>

### 不打烊的支持方式

如果不方便打赏，下面这些同样珍贵：

- 👍 **点赞** —— 让更多人看到这篇内容
- ⭐ **收藏** —— 下次要用时能第一时间找到
- 💬 **评论** —— 你的问题常常是下一篇选题的起点
- 🔗 **转发** —— 把有用的东西分享给需要的朋友

感谢每一位读到这里的人。我们下篇文章见。

---

*Made with ❤️ by 源码猿（master336）*
