import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDeviceIndex, normalizeDevicesFile } from '../../src/data/devices.js';
import { absUrl, applyBody, applyHead, devicesListStatic, headTags, robotsTxt, sitemapXml } from '../../src/render/static.js';

const db = JSON.parse(readFileSync(new URL('../../public/data/device_db.json', import.meta.url)));
const index = buildDeviceIndex(db, normalizeDevicesFile(JSON.parse(readFileSync(new URL('../../public/data/devices.json', import.meta.url)))));
const template = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

describe('headTags / applyHead', () => {
  const tags = headTags({ title: 'A "B" <C>', description: 'x & y', url: 'https://alphadroid.org/devices/grus', image: 'https://alphadroid.org/i.png' });
  it('escapes values and includes canonical + Open Graph tags', () => {
    expect(tags).toContain('<title>A &quot;B&quot; &lt;C&gt;</title>');
    expect(tags).toContain('content="x &amp; y"');
    expect(tags).toContain('<link rel="canonical" href="https://alphadroid.org/devices/grus" />');
    expect(tags).toContain('property="og:image" content="https://alphadroid.org/i.png"');
  });
  it('replaces the default head tags so each appears once', () => {
    const html = applyHead(template, tags);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html.match(/property="og:title"/g)).toHaveLength(1);
    expect(html.match(/property="og:image"/g)).toHaveLength(1);
    expect(html).not.toContain('<!--app-head-->');
    expect(html).toContain('name="theme-color"');
  });
  it('inserts body markup into main', () => {
    const html = applyBody(template, '<p id="x">hi</p>');
    expect(html).toMatch(/<main id="app"[^>]*>[\s\S]*<p id="x">hi<\/p>[\s\S]*<\/main>/);
  });
  it('builds absolute URLs', () => {
    expect(absUrl('https://alphadroid.org', '/devices/grus')).toBe('https://alphadroid.org/devices/grus');
    expect(absUrl('https://alphadroid.org/', 'images/x.png')).toBe('https://alphadroid.org/images/x.png');
  });
});

describe('sitemap and device list', () => {
  const urls = ['/', '/devices', ...index.devices.map((d) => `/devices/${d.key}`)].map((p) => absUrl('https://alphadroid.org', p));
  const xml = sitemapXml(urls, '2026-11-04T03:58:46.216Z');
  it('lists home, /devices and every visible device (no aliases or hidden)', () => {
    expect(xml.match(/<url>/g)).toHaveLength(index.devices.length + 2);
    expect(xml).toContain('<loc>https://alphadroid.org/devices/grus</loc>');
    expect(xml).not.toContain('/devices/citrine<');
    for (const [k, v] of Object.entries(db.overrides)) if (v.hide || v.hidden) expect(xml).not.toContain(`/devices/${k}<`);
    expect(xml).toContain('<lastmod>2026-11-04</lastmod>');
  });
  it('robots.txt points at the sitemap', () => {
    expect(robotsTxt('https://alphadroid.org')).toContain('Sitemap: https://alphadroid.org/sitemap.xml');
  });
  it('static list links to every device page', () => {
    const html = devicesListStatic(index.devices, { title: 'Devices' });
    expect(html.match(/<li>/g)).toHaveLength(index.devices.length);
    expect(html).toContain('href="/devices/aston"');
  });
});
