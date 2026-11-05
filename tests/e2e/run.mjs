/**
 * End-to-end checks against the production build, using real data.
 *
 *   npm run build && npm run test:e2e
 *
 * Starts scripts/serve-dist.mjs, which serves dist/ like the target hosts
 * (clean URLs, real 404s), unless BASE_URL is set. Drives Chromium with
 * Playwright, and exits non-zero on any failure. Uses the globally available
 * `playwright` package (preinstalled in the cloud environment; locally run
 * `npx playwright install chromium` once). Network-dependent checks
 * (changelogs from raw.githubusercontent.com) are reported as SKIP when the
 * host is unreachable instead of failing.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = new URL('../../', import.meta.url);
const db = JSON.parse(readFileSync(new URL('public/data/device_db.json', root)));
const devicesFile = JSON.parse(readFileSync(new URL('public/data/devices.json', root)));

const ov = Object.entries(db.overrides);
const hidden = new Set(ov.filter(([, v]) => v.hide || v.hidden).map(([k]) => k));
const aliases = new Set(ov.filter(([k, v]) => !hidden.has(k) && v.aliases).flatMap(([, v]) => v.aliases.map((a) => a.toLowerCase())));
const expectedCount = ov.filter(([k]) => !hidden.has(k) && !aliases.has(k.toLowerCase())).length;
const grusBuilds = devicesFile.devices.find((d) => d.name === 'grus.json').data.response;

let server;
let base = process.env.BASE_URL;
if (!base) {
  const port = 4180 + Math.floor(Math.random() * 100);
  base = `http://localhost:${port}`;
  server = spawn(process.execPath, ['scripts/serve-dist.mjs', String(port)], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

const results = [];
const check = async (name, fn) => {
  try {
    const r = await fn();
    results.push([r === 'skip' ? 'SKIP' : 'PASS', name]);
  } catch (e) {
    results.push(['FAIL', `${name}: ${e.message}`]);
  }
};
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const browser = await chromium.launch();
const pageErrors = [];
const badResponses = [];
const newPage = async (viewport = { width: 1280, height: 900 }) => {
  const p = await browser.newPage({ viewport });
  p.on('pageerror', (e) => pageErrors.push(e.message));
  p.on('response', (r) => {
    // Changelog probes 404 by design (several filename/branch candidates).
    if (r.status() >= 400 && !/_changelog\.txt|changelog_/.test(r.url())) badResponses.push(`${r.status()} ${r.url()}`);
  });
  return p;
};

try {
  const page = await newPage();

  await check('home: factual hero and the 9 latest builds, newest first', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    assert((await page.locator('h1').textContent()) === 'AlphaDroid', 'h1');
    await page.waitForSelector('#latest .device-tile');
    const facts = await page.locator('.hero-facts').textContent();
    assert(/v\d+(\.\d+)*/.test(facts) && facts.includes(`${expectedCount} devices`) && facts.includes('Android'), `facts: ${facts}`);
    const tiles = page.locator('#latest .device-tile');
    assert((await tiles.count()) === 9, `expected 9 tiles, got ${await tiles.count()}`);
    const shown = await tiles.evaluateAll((els) => els.map((e) => e.dataset.codename));
    const ts = (code) => {
      const f = devicesFile.devices.find((d) => d.name.replace(/\.json$/, '').toLowerCase() === code);
      return Number(f?.data?.response?.[0]?.timestamp || 0);
    };
    for (let i = 1; i < shown.length; i++) assert(ts(shown[i - 1]) >= ts(shown[i]), `order at ${shown[i]}`);
    const newest = [...devicesFile.devices]
      .filter((d) => db.overrides[d.name.replace(/\.json$/, '').toLowerCase()] && !hidden.has(d.name.replace(/\.json$/, '').toLowerCase()))
      .sort((a, b) => (b.data.response?.[0]?.timestamp || 0) - (a.data.response?.[0]?.timestamp || 0))[0];
    assert(shown[0] === newest.name.replace(/\.json$/, '').toLowerCase(), `newest should be ${newest.name}, got ${shown[0]}`);
  });

  await check('no marketing slogans or copyright on any page', async () => {
    for (const path of ['/', '/devices', '/devices/grus']) {
      await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
      // Site chrome and copy only; changelogs are maintainers' own text.
      const text = await page.evaluate(() => {
        const clone = document.body.cloneNode(true);
        clone.querySelectorAll('.changelog-text').forEach((e) => e.remove());
        return clone.innerText;
      });
      for (const bad of ['Experience the Future', 'Powerful Features', 'Blazing Performance', '©', 'Copyright', 'Site by']) {
        assert(!text.includes(bad), `${path} contains "${bad}"`);
      }
    }
  });

  await check(`devices page lists ${expectedCount} devices from device_db.json`, async () => {
    await page.goto(`${base}/devices`, { waitUntil: 'networkidle' });
    assert((await page.locator('.device-tile').count()) === expectedCount, `count ${await page.locator('.device-tile').count()}`);
    assert((await page.locator('.result-line').textContent()).includes(String(expectedCount)), 'result count text');
    assert((await page.locator('.page-title .count').textContent()) === String(expectedCount), 'title count');
  });

  await check('search filters by codename and alias, and updates ?q=', async () => {
    await page.fill('#device-search', 'aston');
    await page.press('#device-search', 'Enter');
    const visible = await page.locator('.device-tile:not([hidden])').evaluateAll((els) => els.map((e) => e.dataset.codename));
    assert(visible.includes('aston') && visible.includes('astonc'), `visible ${visible}`);
    assert(new URL(page.url()).searchParams.get('q') === 'aston', page.url());
    await page.fill('#device-search', 'citrine');
    await page.press('#device-search', 'Enter');
    const v2 = await page.locator('.device-tile:not([hidden])').evaluateAll((els) => els.map((e) => e.dataset.codename));
    assert(v2.length === 1 && v2[0] === 'beryl', `alias search ${v2}`);
    await page.press('#device-search', 'Escape');
    assert((await page.locator('.device-tile:not([hidden])').count()) === expectedCount, 'escape clears');
  });

  await check('OEM filter chips', async () => {
    await page.click('.oem-option[data-oem="OnePlus"]');
    const oems = await page.locator('.device-tile:not([hidden]) .oem').allTextContents();
    assert(oems.length > 0 && oems.every((o) => o === 'OnePlus'), `oems ${oems}`);
    assert(new URL(page.url()).searchParams.get('oem') === 'OnePlus', page.url());
    await page.click('.oem-option[data-oem=""]');
  });

  await check('generated /devices/grus HTML has device title, preview tags and details (no JS)', async () => {
    const res = await fetch(`${base}/devices/grus`);
    assert(res.status === 200, `status ${res.status}`);
    const html = await res.text();
    const model = db.overrides.grus.model;
    assert(html.includes(`<title>${model} (grus) | AlphaDroid</title>`), 'title');
    assert(html.includes(`property="og:title" content="${model} (grus) | AlphaDroid"`), 'og:title');
    assert(/property="og:image" content="https:\/\/[^"]+\/images\/devices\/grus\.png"/.test(html), 'absolute og:image');
    assert(/<link rel="canonical" href="https:\/\/[^"]+\/devices\/grus"/.test(html), 'canonical');
    assert(html.includes(`href="${grusBuilds[0].download}"`), 'download link in HTML');
    assert(html.includes(grusBuilds[0].sha256), 'sha256 in HTML');
    assert((html.match(/<title>/g) || []).length === 1, 'single title');
  });

  await check('alias page is canonical to its parent; sitemap and robots exist', async () => {
    const html = await (await fetch(`${base}/devices/citrine`)).text();
    assert(/<link rel="canonical" href="https:\/\/[^"]+\/devices\/beryl"/.test(html), 'alias canonical');
    const xml = await (await fetch(`${base}/sitemap.xml`)).text();
    assert((xml.match(/<url>/g) || []).length === expectedCount + 2, `sitemap urls ${(xml.match(/<url>/g) || []).length}`);
    assert((await (await fetch(`${base}/robots.txt`)).text()).includes('Sitemap:'), 'robots');
  });

  await check('direct link /devices/grus shows the full device page', async () => {
    await page.goto(`${base}/devices/grus`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.device-page .det-download');
    assert((await page.locator('dialog[open]').count()) === 0, 'dialog should not be open');
    assert((await page.locator('h1').textContent()) === db.overrides.grus.model, 'h1');
    assert((await page.locator('.det-download').getAttribute('href')) === grusBuilds[0].download, 'download url');
    assert((await page.locator('.hash-value').nth(1).textContent()) === grusBuilds[0].md5, 'md5');
    assert((await page.title()).startsWith(db.overrides.grus.model), 'document title');
  });

  await check('variant switch updates download, size and hashes', async () => {
    if (grusBuilds.length < 2) return 'skip';
    await page.click('.variant[data-index="1"]');
    assert((await page.locator('.det-download').getAttribute('href')) === grusBuilds[1].download, 'download url');
    assert((await page.locator('.hash-value').first().textContent()) === grusBuilds[1].sha256, 'sha256');
    assert((await page.locator('.variant[data-index="1"]').getAttribute('aria-pressed')) === 'true', 'pressed');
  });

  await check('changelog loads from the OTA repository', async () => {
    let reachable = true;
    try {
      reachable = (await fetch('https://raw.githubusercontent.com/AlphaDroid-devices/OTA/main/README.md', { method: 'HEAD' })).ok;
    } catch {
      reachable = false;
    }
    if (!reachable) return 'skip';
    await page.waitForFunction(() => document.querySelector('.changelog-text')?.textContent.trim().length > 0, null, { timeout: 15000 });
    const txt = await page.locator('.changelog-text').textContent();
    assert(!/No changelog|could not be reached/.test(txt), txt.slice(0, 80));
  });

  await check('legacy #devices?codename=grus link lands on the device page', async () => {
    await page.goto(`${base}/#devices?codename=grus`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.device-page .det-download');
    assert(new URL(page.url()).pathname === '/devices/grus', page.url());
    assert((await page.locator('dialog[open]').count()) === 0, 'no dialog');
  });

  await check('list card opens the quick-view dialog; Escape returns to /devices', async () => {
    await page.goto(`${base}/devices`, { waitUntil: 'networkidle' });
    await page.click('.device-tile[data-codename="grus"] .tile-link');
    await page.waitForSelector('dialog[open] .det-download');
    assert(new URL(page.url()).pathname === '/devices/grus', page.url());
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert((await page.locator('dialog[open]').count()) === 0, 'still open');
    assert(new URL(page.url()).pathname === '/devices', page.url());
    assert((await page.locator('.device-tile').count()) === expectedCount, 'list still shown');
  });

  await check('dialog Back closes it; "Device page" link opens the full page', async () => {
    await page.click('.device-tile[data-codename="grus"] .tile-link');
    await page.waitForSelector('dialog[open] .det-download');
    await page.goBack();
    await page.waitForTimeout(200);
    assert((await page.locator('dialog[open]').count()) === 0, 'dialog open after back');
    assert(new URL(page.url()).pathname === '/devices', page.url());
    await page.click('.device-tile[data-codename="grus"] .tile-link');
    await page.waitForSelector('dialog[open] [data-full-page]');
    await page.click('dialog[open] [data-full-page]');
    await page.waitForSelector('.device-page .det-download');
    assert((await page.locator('dialog[open]').count()) === 0, 'dialog closed');
    assert(new URL(page.url()).pathname === '/devices/grus', page.url());
    await page.goBack();
    await page.waitForSelector('.devices-page .device-tile');
    assert(new URL(page.url()).pathname === '/devices', `back -> ${page.url()}`);
  });

  await check('home card opens the full device page', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    const codename = await page.locator('#latest .device-tile').first().getAttribute('data-codename');
    await page.click('#latest .device-tile .tile-link >> nth=0');
    await page.waitForSelector('.device-page .det-download');
    assert(new URL(page.url()).pathname.toLowerCase() === `/devices/${codename}`, page.url());
  });

  await check('alias codename resolves to its parent device page', async () => {
    await page.goto(`${base}/devices/citrine`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.device-page h1');
    assert((await page.locator('h1').textContent()) === db.overrides.beryl.model, 'beryl model');
    assert(new URL(page.url()).pathname === '/devices/beryl', `url ${page.url()}`);
    assert((await page.locator('.det-unified').textContent()).includes('citrine'), 'unified codenames');
  });

  await check('unknown device and page return HTTP 404', async () => {
    assert((await fetch(`${base}/devices/not-a-device`)).status === 404, 'device 404');
    const res = await page.goto(`${base}/does/not/exist`, { waitUntil: 'networkidle' });
    assert(res.status() === 404, `status ${res.status()}`);
    assert((await page.locator('h1').textContent()) === 'Page not found', 'page not found');
  });

  await check('in-app link to an unknown device shows "Device not found"', async () => {
    await page.goto(`${base}/devices`, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      const a = Object.assign(document.createElement('a'), { href: '/devices/not-a-device', textContent: 'x' });
      document.querySelector('#app').append(a);
      a.click();
    });
    await page.waitForSelector('dialog[open] #device-dialog-title');
    assert((await page.locator('#device-dialog-title').textContent()) === 'Device not found', 'not found');
    await page.keyboard.press('Escape');
  });

  await check('"/" focuses the device search', async () => {
    await page.goto(`${base}/devices`, { waitUntil: 'networkidle' });
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('/');
    assert((await page.evaluate(() => document.activeElement?.id)) === 'device-search', 'focused');
  });

  await check('header: no logo, Home/Devices links, current page tinted', async () => {
    const state = async () =>
      page.evaluate(() => {
        const links = [...document.querySelectorAll('.site-header .nav-link')];
        return {
          headerLogo: document.querySelectorAll('.site-header .logo-mark').length,
          footerLogo: document.querySelectorAll('.site-footer .logo-mark').length,
          labels: links.map((a) => a.textContent),
          current: links.filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent),
          bg: Object.fromEntries(links.map((a) => [a.textContent, getComputedStyle(a).backgroundColor])),
        };
      });
    const transparent = (c) => c === 'rgba(0, 0, 0, 0)' || c === 'transparent';
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    let s = await state();
    assert(s.headerLogo === 0 && s.footerLogo === 1, `logos header=${s.headerLogo} footer=${s.footerLogo}`);
    assert(s.labels.join(',') === 'Home,Devices', `labels ${s.labels}`);
    assert(s.current.join() === 'Home', `home current ${s.current}`);
    assert(!transparent(s.bg.Home) && transparent(s.bg.Devices), `bg ${JSON.stringify(s.bg)}`);
    for (const path of ['/devices', '/devices/grus']) {
      await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
      s = await state();
      assert(s.current.join() === 'Devices', `${path} current ${s.current}`);
      assert(!transparent(s.bg.Devices) && transparent(s.bg.Home), `${path} bg ${JSON.stringify(s.bg)}`);
    }
    await page.click('.site-header .nav-link[href="/"]');
    await page.waitForSelector('.hero');
    s = await state();
    assert(s.current.join() === 'Home', `after click ${s.current}`);
    await page.goto(`${base}/does/not/exist`, { waitUntil: 'networkidle' });
    // static 404.html has no header; in-app not-found is covered by the router
  });

  await check('legacy /home and #devices paths redirect', async () => {
    await page.goto(`${base}/home`, { waitUntil: 'networkidle' });
    assert(new URL(page.url()).pathname === '/', page.url());
    // Same-document hash navigation: the rewrite happens on hashchange.
    await page.goto(`${base}/#devices`, { waitUntil: 'networkidle' });
    await page.waitForURL((u) => new URL(u).pathname === '/devices', { timeout: 3000 });
    await page.waitForSelector('.devices-page');
  });

  for (const width of [360, 768, 1280]) {
    await check(`no horizontal overflow at ${width}px`, async () => {
      const p = await newPage({ width, height: 800 });
      for (const path of ['/', '/devices', '/devices/grus']) {
        await p.goto(`${base}${path}`, { waitUntil: 'networkidle' });
        const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert(over <= 0, `${path} overflows by ${over}px`);
      }
      await p.close();
    });
  }

  await check('theme toggle switches light/dark', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    // auto -> dark -> light
    await page.click('.theme-toggle');
    assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'dark');
    await page.click('.theme-toggle');
    assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'light');
    await page.reload({ waitUntil: 'networkidle' });
    assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'persisted');
    await page.click('.theme-toggle');
  });

  await check('no uncaught page errors', async () => assert(!pageErrors.length, pageErrors.join(' | ')));
  await check('no failed same-site requests', async () => {
    const own = badResponses.filter((r) => r.includes(base) && !/does\/not\/exist|not-a-device/.test(r));
    assert(!own.length, own.join(' | '));
  });
} finally {
  await browser.close();
  server?.kill();
}

for (const [s, n] of results) console.log(`${s.padEnd(4)}  ${n}`);
const failed = results.filter(([s]) => s === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} checks passed or skipped`);
const external = [...new Set(badResponses.filter((r) => !r.includes(base)))];
if (external.length) console.log(`External non-2xx responses (informational):\n  ${external.join('\n  ')}`);
process.exit(failed ? 1 : 0);
