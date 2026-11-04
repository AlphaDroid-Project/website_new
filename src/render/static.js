/**
 * Pure helpers for build-time page generation (scripts/prerender.mjs).
 * No DOM access; everything returns strings.
 */
import { esc } from '../util/html.js';

/** Absolute URL on the public site. */
export function absUrl(siteUrl, path) {
  return new URL(path, String(siteUrl).replace(/\/?$/, '/')).href;
}

/**
 * <title>, description, canonical, Open Graph and Twitter tags.
 * `url` and `image` must be absolute.
 */
export function headTags({ title, description, url, image, type = 'website', siteName = 'AlphaDroid' }) {
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:type" content="${esc(type)}" />`,
    `<meta property="og:site_name" content="${esc(siteName)}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
  ];
  if (image) {
    tags.push(`<meta property="og:image" content="${esc(image)}" />`, `<meta name="twitter:card" content="summary_large_image" />`);
  } else {
    tags.push(`<meta name="twitter:card" content="summary" />`);
  }
  return tags.join('\n    ');
}

/**
 * Replace the default head tags of the built index.html with page-specific
 * ones. Removes the default <title>, description and og:* tags so each page
 * has exactly one of each.
 */
export function applyHead(html, tags) {
  const stripped = html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+name="description"[\s\S]*?\/>\s*/i, '')
    .replace(/<meta\s+property="og:[^"]+"[\s\S]*?\/>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/i, '');
  if (!stripped.includes('<!--app-head-->')) throw new Error('index.html is missing the <!--app-head--> marker');
  return stripped.replace('<!--app-head-->', tags);
}

/** Insert pre-rendered markup into <main id="app">. */
export function applyBody(html, markup) {
  if (!html.includes('<!--app-html-->')) throw new Error('index.html is missing the <!--app-html--> marker');
  return html.replace('<!--app-html-->', markup);
}

/** Crawlable device list for /devices (replaced by the interactive list in the browser). */
export function devicesListStatic(devices, { title = 'Devices', subtitle = '' } = {}) {
  const items = devices
    .map(
      (d) =>
        `<li><a href="/devices/${encodeURIComponent(d.key)}">${esc([d.oem, d.model].filter(Boolean).join(' '))}</a> <code>${esc(d.codename)}</code></li>`,
    )
    .join('');
  return `
    <section class="section devices-page">
      <h1 class="page-title center-align">${esc(title)}</h1>
      <p class="center-align section-lead">${esc(subtitle)}</p>
      <ul class="static-device-list">${items}</ul>
    </section>`;
}

export function sitemapXml(urls, lastmod) {
  const day = new Date(lastmod).toISOString().split('T')[0];
  const body = urls.map((u) => `  <url><loc>${esc(u)}</loc><lastmod>${day}</lastmod></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function robotsTxt(siteUrl) {
  return `User-agent: *\nAllow: /\nDisallow: /tools/\n\nSitemap: ${absUrl(siteUrl, '/sitemap.xml')}\n`;
}
