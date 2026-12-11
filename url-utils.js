(function (root) {
  'use strict';

  function isHttpUrl(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch (e) {
      return false;
    }
  }

  /** 把任意 Git 站点的“查看源文件”页 URL 转换为原始文件 URL */
  function rawUrlFromPageUrl(pageUrl) {
    if (!isHttpUrl(pageUrl)) return null;

    let u;
    try {
      u = new URL(pageUrl);
    } catch (e) {
      return null;
    }

    // URL 判断只看 pathname，忽略 ? 查询串与 # 片段
    const path = u.pathname;
    let rawPath = null;

    if (path.includes('/-/blob/')) {
      // GitLab（含多层 group）
      rawPath = path.replace('/-/blob/', '/-/raw/');
    } else if (path.includes('/blob/')) {
      // GitHub 及多数类 GitHub 站点
      rawPath = path.replace('/blob/', '/raw/');
    } else if (path.includes('/src/branch/')) {
      // Gitea / Gogs / Bitbucket 新版
      rawPath = path.replace('/src/branch/', '/raw/branch/');
    } else if (path.includes('/src/tag/')) {
      rawPath = path.replace('/src/tag/', '/raw/tag/');
    } else if (path.includes('/src/commit/')) {
      rawPath = path.replace('/src/commit/', '/raw/commit/');
    } else if (path.includes('/src/')) {
      // Bitbucket: /src/<ref>/<path>?at=...
      rawPath = path.replace('/src/', '/raw/');
    } else if (path.includes('/browse/')) {
      // Bitbucket Server / Jira 风格
      rawPath = path.replace('/browse/', '/raw/');
    }

    if (!rawPath) return null;

    // 页面查询参数（如 ?type=ddd、?plain=1、?ref_type=heads）只影响页面视图，
    // 生成 raw 地址时应忽略。仅保留 Bitbucket 的 at 参数，它携带 ref 信息。
    let suffix = '';
    try {
      const at = new URLSearchParams(u.search).get('at');
      if (at) suffix = '?at=' + encodeURIComponent(at);
    } catch (e) {
      // ignore
    }

    try {
      return new URL(rawPath + suffix, u.origin).href;
    } catch (e) {
      return null;
    }
  }

  /** 优先使用页面上的 Raw 链接，能正确处理含斜杠的分支名 */
  function findRawLinkInDom(doc) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return null;
    const links = doc.querySelectorAll('a[href]');
    for (const a of links) {
      const href = a.getAttribute('href') || '';
      if (!href || href === '#') continue;

      const label = [
        a.textContent || '',
        a.getAttribute('aria-label') || '',
        a.getAttribute('title') || ''
      ].join(' ').trim().toLowerCase();
      if (!/\braw\b/.test(label)) continue;

      let abs;
      try {
        abs = new URL(href, doc.location.href);
      } catch (e) {
        continue;
      }
      if (!isHttpUrl(abs.href)) continue;

      // URL 判断同样忽略查询参数，只看 pathname 中是否含 raw 路径段
      const parts = abs.pathname.split('/').filter(Boolean);
      if (parts.some((p) => p.toLowerCase() === 'raw')) return abs.href;
    }
    return null;
  }

  root.GitHtmlPreviewUrl = { rawUrlFromPageUrl, findRawLinkInDom, isHttpUrl };
})(globalThis);
