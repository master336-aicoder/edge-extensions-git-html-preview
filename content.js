(() => {
  'use strict';

  // 防止 manifest 注入与 background 按需注入重复执行
  if (window.__gitHtmlPreviewInjected) return;
  window.__gitHtmlPreviewInjected = true;

  const HTML_RE = /\.(html?|xhtml)$/i;

  // 已申请 <all_urls>，因此任意 Git 站点（含自建 GitLab / Gitea / Bitbucket）均可使用
  function isSupportedPage(url) {
    try {
      const u = new URL(url);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch (e) {
      return false;
    }
  }

  /** 页面上的 Raw 链接最准确，能正确处理含斜杠的分支名 */
  function findRawLinkInDom() {
    return GitHtmlPreviewUrl.findRawLinkInDom(document);
  }

  /** 兜底：根据 blob / src / browse 等路径推导 raw 地址 */
  function rawUrlFromLocation() {
    return GitHtmlPreviewUrl.rawUrlFromPageUrl(location.href);
  }

  function getPageInfo() {
    const u = new URL(location.href);
    const segments = u.pathname.split('/').filter(Boolean);
    let fileName = segments.length ? segments[segments.length - 1] : 'preview.html';
    try {
      fileName = decodeURIComponent(fileName);
    } catch (e) {
      // keep as-is
    }
    return {
      rawUrl: findRawLinkInDom() || rawUrlFromLocation(),
      fileName,
      pageUrl: location.href
    };
  }

  function isHtmlFilePage() {
    let pathname;
    try {
      pathname = new URL(location.href).pathname;
    } catch (e) {
      return false;
    }
    return isSupportedPage(location.href) && HTML_RE.test(pathname) && !!getPageInfo().rawUrl;
  }

  function openPreview() {
    const info = getPageInfo();
    if (!info.rawUrl) {
      flashButton('未找到 Raw 地址');
      return;
    }
    chrome.runtime.sendMessage({ type: 'open-preview', info });
  }

  const BUTTON_HTML = `
    <style>
      :host {
        position: fixed;
        right: 22px;
        bottom: 22px;
        z-index: 2147483647;
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
      }
      button {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 9px 14px;
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 999px;
        background: #2f81f7;
        color: #fff;
        font-size: 13px;
        font-weight: 600;
        line-height: 1;
        cursor: pointer;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
        transition: transform .12s ease, background .12s ease;
      }
      button:hover { background: #1f6feb; transform: translateY(-1px); }
      button:active { transform: translateY(0); }
      button svg { width: 16px; height: 16px; flex: none; }
      button.warn { background: #b62324; }
    </style>
    <button type="button" title="在新标签页中渲染预览该 HTML 文件 (Alt+Shift+P)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"></path>
        <circle cx="12" cy="12" r="3"></circle>
      </svg>
      <span class="label">预览 HTML</span>
    </button>
  `;

  let buttonEl = null;
  let labelEl = null;
  let flashTimer = null;

  function flashButton(text) {
    if (!buttonEl || !labelEl) return;
    labelEl.textContent = text;
    buttonEl.classList.add('warn');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      labelEl.textContent = '预览 HTML';
      buttonEl.classList.remove('warn');
    }, 1800);
  }

  function syncButton() {
    const visible = isHtmlFilePage();
    if (visible && !buttonEl) {
      const host = document.createElement('div');
      host.id = 'git-html-preview-host';
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = BUTTON_HTML;
      buttonEl = shadow.querySelector('button');
      labelEl = shadow.querySelector('.label');
      buttonEl.addEventListener('click', openPreview);
      (document.body || document.documentElement).appendChild(host);
    } else if (!visible && buttonEl) {
      buttonEl.getRootNode().host.remove();
      buttonEl = null;
      labelEl = null;
    }
  }

  // GitHub / GitLab 都是 SPA，监听 history 变化与框架事件
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;
  function patchHistory(method, original) {
    history[method] = function (...args) {
      const result = original.apply(this, args);
      window.dispatchEvent(new CustomEvent('git-preview:navigate'));
      return result;
    };
  }
  patchHistory('pushState', originalPushState);
  patchHistory('replaceState', originalReplaceState);
  window.addEventListener('popstate', syncButton);
  ['git-preview:navigate', 'pjax:end', 'turbo:load', 'turbo:render', 'gitlab:loaded'].forEach((evt) => {
    document.addEventListener(evt, syncButton);
  });

  // 兜底：MutationObserver 捕获站点自行替换 DOM 的情况（全站点注入，做节流）
  let syncTimer = null;
  const scheduleSync = () => {
    if (syncTimer) return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      syncButton();
    }, 150);
  };
  const observer = new MutationObserver(scheduleSync);
  observer.observe(document.documentElement, { childList: true, subtree: true });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message && message.type === 'preview-current') {
      if (isHtmlFilePage()) {
        openPreview();
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
      return true;
    }
  });

  syncButton();
})();
