importScripts('url-utils.js');

'use strict';

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (e) {
    return false;
  }
}

/**
 * 打开预览标签页。参数都经过 URLSearchParams 编码，避免特殊字符破坏查询串。
 * 同时校验 URL 协议，拒绝 javascript: 等非 http(s) 地址。
 */
function openPreviewTab(info) {
  if (!info || !isHttpUrl(info.rawUrl)) return;

  const page = isHttpUrl(info.pageUrl) ? info.pageUrl : '';
  const name = typeof info.fileName === 'string' ? info.fileName.slice(0, 200) : 'preview.html';
  const query = new URLSearchParams({
    url: info.rawUrl,
    name: name || 'preview.html',
    page
  });
  const previewUrl = chrome.runtime.getURL('preview.html') + '?' + query.toString();
  try {
    const result = chrome.tabs.create({ url: previewUrl });
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch (e) {
    // ignore
  }
}

/** 从标签页 URL 兜底推导 raw 地址（未注入内容脚本或站点不支持时使用） */
const rawUrlFromPageUrl = (pageUrl) => GitHtmlPreviewUrl.rawUrlFromPageUrl(pageUrl);

async function previewActiveTab(tab) {
  if (!tab || !tab.id) return;
  let delivered = false;
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'preview-current' });
    delivered = !!(res && res.ok);
  } catch (e) {
    delivered = false;
  }

  if (!delivered) {
    // 权限页面、新标签页等无法注入内容脚本，直接用 URL 兜底推导。
    // 注意只看 pathname，忽略 ? 查询参数与 # 片段。
    let pathname = '';
    try {
      pathname = new URL(tab.url || '').pathname;
    } catch (e) {
      // ignore
    }
    const fallback = /\.(html?|xhtml)$/i.test(pathname) ? rawUrlFromPageUrl(tab.url || '') : null;
    if (fallback) {
      let fileName = 'preview.html';
      try {
        const parts = new URL(tab.url || '').pathname.split('/').filter(Boolean);
        fileName = decodeURIComponent(parts[parts.length - 1] || fileName);
      } catch (e) {
        // keep default
      }
      openPreviewTab({ rawUrl: fallback, pageUrl: tab.url, fileName });
      return;
    }
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['url-utils.js', 'content.js'] });
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'preview-current' });
      delivered = !!(res && res.ok);
    } catch (e) {
      delivered = false;
    }
  }

  // 非支持的页面静默返回；按钮本身也不会出现在那些页面上。
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'open-preview') {
    openPreviewTab(message.info || {});
    sendResponse({ ok: true });
    return true;
  }
});

chrome.action.onClicked.addListener((tab) => {
  previewActiveTab(tab);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'preview-html' && tab) {
    previewActiveTab(tab);
  }
});
