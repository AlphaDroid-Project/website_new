#!/usr/bin/env node
/**
 * Build-time page generation, run after `vite build` (see `npm run build`).
 *
 * Writes into dist/:
 *   devices/<key>.html     one page per listed device (title, description,
 *                          canonical, Open Graph tags, device details)
 *   devices/<alias>.html   alias codenames: the parent's page, canonical to it
 *   devices.html           device list page with crawlable links
 *   index.html             home page with absolute canonical/og tags
 *   sitemap.xml, robots.txt
 *
 * Hosts serve devices/grus.html at /devices/grus (Cloudflare Pages and Netlify
 * do this by default; vercel.json sets cleanUrls). In the browser the app
 * re-renders these pages from the same deployed data and adds the live parts
 * (variant switching, changelog).
 *
 * The source modules are loaded through Vite's SSR loader so their imports
 * (including config.json) work unchanged.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');

const vite = await createServer({
  root,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
});

try {
  const load = (p) => vite.ssrLoadModule(p);
  const { default: config } = await load('/src/config.json');
  const { buildDeviceIndex, normalizeDevicesFile } = await load('/src/data/devices.js');
  const { devicePageHtml, devicePageTitle } = await load('/src/views/devicePage.js');
  const { deviceDescription } = await load('/src/views/deviceDetails.js');
  const S = await load('/src/render/static.js');

  const site = config.site || {};
  const siteUrl = site.url || 'https://alphadroid.org';
  const logo = S.absUrl(siteUrl, site.logo?.path || '/images/logo.jpg');

  const readJson = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
  const db = readJson('public/data/device_db.json');
  const devicesFile = readJson('public/data/devices.json');
  const index = buildDeviceIndex(db, normalizeDevicesFile(devicesFile));
  const lastmod = devicesFile.metadata?.fetchedAt || new Date().toISOString();

  const template = readFileSync(join(dist, 'index.html'), 'utf8');
  const stripNoscript = (html) => html.replace(/<noscript>[\s\S]*?<\/noscript>\s*/i, '');
  const page = ({ title, description, path, image = logo, body = '', type }) => {
    const head = S.headTags({ title, description, url: S.absUrl(siteUrl, path), image, type, siteName: site.logo?.alt || 'AlphaDroid' });
    let html = S.applyBody(S.applyHead(template, head), body);
    if (body) html = stripNoscript(html);
    return html;
  };
  const write = (rel, content) => {
    const file = join(dist, rel);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, content);
  };
  const imageFor = (device) => {
    const local = join(dist, device.image.replace(/^\//, ''));
    return device.image.startsWith('/') && existsSync(local) ? S.absUrl(siteUrl, device.image) : logo;
  };

  // Home
  write('index.html', page({ title: site.title || 'AlphaDroid', description: site.description || '', path: '/' }));

  // Device list
  const devicesText = config.content?.devices || {};
  write(
    'devices.html',
    page({
      title: `Devices | ${site.logo?.alt || 'AlphaDroid'}`,
      description: `AlphaDroid is available for ${index.devices.length} devices. Find yours for downloads, build variants and changelogs.`,
      path: '/devices',
      body: S.devicesListStatic(index.devices, { title: devicesText.title, subtitle: devicesText.subtitle }),
    }),
  );

  // Device pages (+ aliases pointing at their parent)
  let aliasCount = 0;
  const written = new Set();
  for (const device of index.devices) {
    const html = page({
      title: devicePageTitle(device),
      description: deviceDescription(device),
      path: `/devices/${encodeURIComponent(device.key)}`,
      image: imageFor(device),
      body: devicePageHtml(device),
    });
    write(`devices/${device.key}.html`, html);
    written.add(device.key.toLowerCase());
    for (const alias of device.aliases) {
      if (written.has(alias.toLowerCase())) continue;
      write(`devices/${alias}.html`, html);
      written.add(alias.toLowerCase());
      aliasCount++;
    }
  }

  const urls = ['/', '/devices', ...index.devices.map((d) => `/devices/${encodeURIComponent(d.key)}`)].map((p) => S.absUrl(siteUrl, p));
  write('sitemap.xml', S.sitemapXml(urls, lastmod));
  write('robots.txt', S.robotsTxt(siteUrl));

  console.log(`Prerendered ${index.devices.length} device pages, ${aliasCount} alias pages, devices.html, sitemap.xml (${urls.length} URLs), robots.txt`);
} finally {
  await vite.close();
}
