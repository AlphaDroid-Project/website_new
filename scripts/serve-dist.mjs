#!/usr/bin/env node
/**
 * Serve dist/ the way the target static hosts do (Cloudflare Pages, Netlify,
 * Vercel with cleanUrls): /devices/grus -> devices/grus.html, directory
 * index.html, _redirects 301s, otherwise 404.html with status 404.
 * Used by the e2e tests and for a production-like local preview.
 *
 *   npm run build && npm run serve          (PORT=4173 by default)
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '..', 'dist');
const port = Number(process.env.PORT || process.argv[2] || 4173);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp',
};

const redirects = existsSync(join(dist, '_redirects'))
  ? readFileSync(join(dist, '_redirects'), 'utf8').split('\n')
      .map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
      .map((l) => l.split(/\s+/)).filter(([, , code]) => /^30[1278]$/.test(code))
  : [];

const isFile = (p) => existsSync(p) && statSync(p).isFile();

function resolveFile(pathname) {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const base = join(dist, rel);
  if (!base.startsWith(dist)) return null;
  if (isFile(base)) return base;
  if (isFile(`${base.replace(/\/$/, '')}.html`)) return `${base.replace(/\/$/, '')}.html`;
  if (isFile(join(base, 'index.html'))) return join(base, 'index.html');
  return null;
}

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const rule = redirects.find(([from]) => from === url.pathname);
  if (rule) {
    res.writeHead(Number(rule[2]), { Location: rule[1] + url.search });
    return res.end();
  }
  // Clean URLs: /devices/grus.html -> /devices/grus, trailing slash removed.
  if (url.pathname.endsWith('.html') && url.pathname !== '/404.html' && !url.pathname.startsWith('/tools/')) {
    res.writeHead(308, { Location: url.pathname.replace(/(index)?\.html$/, '') + url.search });
    return res.end();
  }
  if (url.pathname.length > 1 && url.pathname.endsWith('/') && !isFile(join(dist, url.pathname, 'index.html'))) {
    res.writeHead(308, { Location: url.pathname.replace(/\/+$/, '') + url.search });
    return res.end();
  }
  const file = resolveFile(url.pathname);
  const status = file ? 200 : 404;
  const body = readFileSync(file || join(dist, '404.html'));
  res.writeHead(status, { 'Content-Type': (file ? TYPES[extname(file)] : TYPES['.html']) || 'application/octet-stream' });
  res.end(req.method === 'HEAD' ? undefined : body);
}).listen(port, () => console.log(`Serving ${dist} at http://localhost:${port}`));
