'use strict';

const params = new URLSearchParams(location.search);

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (e) {
    return false;
  }
}

// 只接受 http(s) 地址，避免恶意构造的预览链接把 javascript: 等写入页面
const rawUrl = isHttpUrl(params.get('url') || '') ? params.get('url') : '';
const pageUrl = isHttpUrl(params.get('page') || '') ? params.get('page') : '';
const fileName = (params.get('name') || 'preview.html').slice(0, 200);

const frame = document.getElementById('frame');
const statusEl = document.getElementById('status');
const fileNameEl = document.getElementById('file-name');
const finalUrlEl = document.getElementById('final-url');
const sourceModeEl = document.getElementById('source-mode');
const sourceLink = document.getElementById('btn-source');
const btnReload = document.getElementById('btn-reload');
const btnCopy = document.getElementById('btn-copy');

fileNameEl.textContent = fileName;
fileNameEl.title = fileName;
if (pageUrl || rawUrl) {
  sourceLink.href = pageUrl || rawUrl;
  sourceLink.style.display = '';
} else {
  sourceLink.removeAttribute('href');
  sourceLink.style.display = 'none';
}

/**
 * 把远程 HTML 调整为适合本地预览的形式：
 *  - 移除原页面的 base / CSP meta，避免干扰我们的 base 与脚本执行
 *  - 注入 <base>，让 CSS / JS / 图片等相对资源指向仓库原始目录
 *  - 注入少量辅助脚本：页内锚点跳转 + 普通链接在新标签打开
 */
function buildPreviewDocument(source, baseUrl) {
  let html = source
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy\b[^>]*>/gi, '');

  const safeBase = baseUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const baseTag = `<base href="${safeBase}">`;

  const headMatch = html.match(/<head\b[^>]*>/i);
  if (headMatch) {
    const at = headMatch.index + headMatch[0].length;
    html = html.slice(0, at) + '\n' + baseTag + html.slice(at);
  } else {
    const doctypeMatch = html.match(/<!doctype\b[^>]*>/i);
    if (doctypeMatch) {
      const at = doctypeMatch.index + doctypeMatch[0].length;
      html = html.slice(0, at) + '\n' + baseTag + html.slice(at);
    } else {
      html = baseTag + html;
    }
  }

  const helper = `
<script>
(function () {
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var a = t.closest('a[href]');
    if (!a) return;
    var raw = a.getAttribute('href') || '';
    if (raw.charAt(0) === '#') {
      e.preventDefault();
      var id = raw.slice(1);
      try { id = decodeURIComponent(id); } catch (err) {}
      var el = document.getElementById(id) || document.getElementsByName(id)[0];
      if (el) el.scrollIntoView({ block: 'start' });
      return;
    }
    var href = a.href;
    if (/^https?:\\/\\//i.test(href) && a.target !== '_blank' && !a.hasAttribute('download')) {
      e.preventDefault();
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  }, true);
})();
<\/script>`;

  const bodyClose = html.search(/<\/body\s*>/i);
  if (bodyClose !== -1) {
    html = html.slice(0, bodyClose) + helper + html.slice(bodyClose);
  } else {
    html += helper;
  }
  return html;
}

/** 带超时的 fetch，避免网络卡死导致预览页一直 loading */
function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, Object.assign({}, options, { signal: controller.signal }))
    .finally(() => clearTimeout(timer));
}

let sandboxReady = false;
let pendingHtml = null;
let renderGeneration = 0;

/** 把渲染内容交给沙箱页：沙箱页有自己的宽松 CSP，允许内联 / 外部脚本执行 */
function postToSandbox(html) {
  if (!frame.contentWindow) return false;
  frame.contentWindow.postMessage({ type: 'git-html-preview:render', html }, '*');
  return true;
}

/**
 * 用带代际编号的就绪握手，而不是直接依赖 frame 的 load 事件：
 * load 可能属于正在被替换的旧文档，直接发消息会丢失，
 * 这正是“第一次打开空白、刷新后恢复”的原因。
 */
window.addEventListener('message', (event) => {
  if (event.source !== frame.contentWindow) return;
  const data = event.data;
  if (!data || data.type !== 'git-html-preview:ready') return;
  if (data.generation !== renderGeneration) return; // 忽略旧文档的迟到消息

  sandboxReady = true;
  if (pendingHtml !== null) {
    const html = pendingHtml;
    pendingHtml = null;
    postToSandbox(html);
  }
});

function pingSandbox() {
  if (!frame.contentWindow) return;
  frame.contentWindow.postMessage({ type: 'git-html-preview:ping', generation: renderGeneration }, '*');
}

// 多次 ping 兜底：覆盖 load 事件先于监听器、沙箱脚本尚未就绪等情况
function pingSandboxWithRetries() {
  pingSandbox();
  setTimeout(pingSandbox, 150);
  setTimeout(pingSandbox, 500);
}

frame.addEventListener('load', pingSandboxWithRetries);

function renderInSandbox(html) {
  pendingHtml = html;
  if (sandboxReady) {
    pendingHtml = null;
    postToSandbox(html);
  } else {
    setTimeout(pingSandbox, 1000);
  }
}

function resetSandbox() {
  renderGeneration++;
  sandboxReady = false;
  pendingHtml = null;
  frame.src = 'sandbox.html?g=' + renderGeneration + '&t=' + Date.now();
  pingSandboxWithRetries();
}

/**
 * raw.githubusercontent.com 把所有文件都以 text/plain 返回，浏览器会拒绝加载
 * 相对路径的 CSS / JS。jsDelivr 的 GitHub CDN 会返回正确 MIME，因此尽量用它
 * 作为资源 base；找不到（私有仓库、超大文件、网络失败）时退回 raw 地址。
 */
async function resolveCdnBase(rawFileUrl) {
  let u;
  try {
    u = new URL(rawFileUrl);
  } catch (e) {
    return null;
  }
  if (u.hostname !== 'raw.githubusercontent.com') return null;

  const segments = u.pathname.split('/').filter(Boolean);
  if (segments.length < 4) return null;
  const owner = segments[0];
  const repo = segments[1];
  const rest = segments.slice(2);

  // ref 可能包含斜杠，逐个尝试“前 i 段作为 ref”的切分方式（限制次数避免过多请求）
  const candidates = [];
  for (let i = 1; i < rest.length && candidates.length < 8; i++) {
    const ref = rest.slice(0, i).join('/');
    const file = rest.slice(i).join('/');
    candidates.push(`https://cdn.jsdelivr.net/gh/${owner}/${repo}@${ref}/${file}`);
  }

  for (const candidate of candidates) {
    try {
      const response = await fetchWithTimeout(candidate, { method: 'HEAD', cache: 'no-store' }, 4000);
      if (response.ok) {
        return candidate.slice(0, candidate.lastIndexOf('/') + 1);
      }
    } catch (e) {
      // 单次探测失败不影响后续候选与最终回退
    }
  }
  return null;
}

function setStatus(message, isError) {
  statusEl.textContent = message || '';
  statusEl.classList.toggle('error', !!isError);
  statusEl.hidden = !message;
}

async function load() {
  if (!rawUrl) {
    setStatus('缺少有效的文件地址参数，请从 Git 文件页面重新打开预览。', true);
    return;
  }

  setStatus('正在获取文件内容…', false);
  btnReload.disabled = true;
  resetSandbox();

  // 沙箱长时间未就绪时给出可操作的提示
  setTimeout(() => {
    if (pendingHtml !== null && !sandboxReady) {
      setStatus('预览沙箱加载超时，请点击「重新加载」重试。', true);
    }
  }, 10000);

  try {
    const response = await fetchWithTimeout(rawUrl, {
      credentials: 'include',
      redirect: 'follow',
      cache: 'no-store'
    }, 30000);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim());
    }

    const source = await response.text();
    const finalUrl = isHttpUrl(response.url) ? response.url : rawUrl;
    const lastSlash = finalUrl.lastIndexOf('/');
    const rawBase = lastSlash === -1 ? finalUrl + '/' : finalUrl.slice(0, lastSlash + 1);

    sourceModeEl.textContent = '检测中…';
    const cdnBase = await resolveCdnBase(finalUrl);
    const baseUrl = cdnBase || rawBase;
    sourceModeEl.textContent = cdnBase ? 'jsDelivr CDN' : '原始 Raw（部分资源可能受 MIME 限制）';

    renderInSandbox(buildPreviewDocument(source, baseUrl));
    finalUrlEl.textContent = finalUrl;
    finalUrlEl.title = finalUrl;
    setStatus('', false);
  } catch (error) {
    resetSandbox();
    sourceModeEl.textContent = '不可用';
    setStatus('无法加载文件：' + (error && error.message ? error.message : String(error)) +
      '。私有仓库或需要登录的文件，请先确保已在该站点登录。', true);
    finalUrlEl.textContent = rawUrl;
    finalUrlEl.title = rawUrl;
  } finally {
    btnReload.disabled = false;
  }
}

btnReload.addEventListener('click', load);
btnCopy.addEventListener('click', async () => {
  if (!rawUrl) return;
  try {
    await navigator.clipboard.writeText(rawUrl);
    const old = btnCopy.textContent;
    btnCopy.textContent = '已复制';
    setTimeout(() => { btnCopy.textContent = old; }, 1200);
  } catch (e) {
    // 退回到 execCommand
    const input = document.createElement('textarea');
    input.value = rawUrl;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    input.remove();
  }
});

load();
