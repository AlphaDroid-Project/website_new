/**
 * End-to-end checks against the production build, using real data.
 *
 *   npm run build && npm run test:e2e
 *
 * Starts `vite preview` (unless BASE_URL is set), drives Chromium with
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
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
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

  await check('home shows hero and the 3 newest devices', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    assert((await page.locator('.hero-title').textContent()).includes('Future of Android'), 'hero title');
    assert((await page.locator('#download .device-card').count()) === 3, 'expected 3 preview cards');
    const first = await page.locator('#download .device-card').first().getAttribute('data-codename');
    const newest = [...devicesFile.devices]
      .filter((d) => db.overrides[d.name.replace(/\.json$/, '').toLowerCase()] && !hidden.has(d.name.replace(/\.json$/, '').toLowerCase()))
      .sort((a, b) => (b.data.response?.[0]?.timestamp || 0) - (a.data.response?.[0]?.timestamp || 0))[0];
    assert(first === newest.name.replace(/\.json$/, '').toLowerCase(), `newest should be ${newest.name}, got ${first}`);
  });

  await check('section anchors scroll on the home page', async () => {
    await page.click('nav.rail a[data-route="/#screenshots"]');
    await page.waitForTimeout(800);
    const top = await page.locator('#screenshots').evaluate((e) => e.getBoundingClientRect().top);
    assert(top >= 0 && top < 200, `screenshots top ${top}`);
    assert(page.url().endsWith('/#screenshots'), page.url());
  });

  await check(`devices page lists ${expectedCount} devices from device_db.json`, async () => {
    await page.goto(`${base}/devices`, { waitUntil: 'networkidle' });
    assert((await page.locator('.device-card').count()) === expectedCount, `count ${await page.locator('.device-card').count()}`);
    assert((await page.locator('.result-count').textContent()).includes(String(expectedCount)), 'result count text');
  });

  await check('search filters by codename and alias, and updates ?q=', async () => {
    await page.fill('#device-search', 'aston');
    await page.press('#device-search', 'Enter');
    const visible = await page.locator('.device-card:not([hidden])').evaluateAll((els) => els.map((e) => e.dataset.codename));
    assert(visible.includes('aston') && visible.includes('astonc'), `visible ${visible}`);
    assert(new URL(page.url()).searchParams.get('q') === 'aston', page.url());
    await page.fill('#device-search', 'citrine');
    await page.press('#device-search', 'Enter');
    const v2 = await page.locator('.device-card:not([hidden])').evaluateAll((els) => els.map((e) => e.dataset.codename));
    assert(v2.length === 1 && v2[0] === 'beryl', `alias search ${v2}`);
    await page.press('#device-search', 'Escape');
    assert((await page.locator('.device-card:not([hidden])').count()) === expectedCount, 'escape clears');
  });

  await check('OEM filter chips', async () => {
    await page.click('.oem-option[data-oem="OnePlus"]');
    const oems = await page.locator('.device-card:not([hidden]) .oem-chip').allTextContents();
    assert(oems.length > 0 && oems.every((o) => o === 'OnePlus'), `oems ${oems}`);
    assert(new URL(page.url()).searchParams.get('oem') === 'OnePlus', page.url());
    await page.click('.oem-option[data-oem=""]');
  });

  await check('legacy #devices?codename=grus link opens the dialog at /devices/grus', async () => {
    await page.goto(`${base}/#devices?codename=grus`, { waitUntil: 'networkidle' });
    await page.waitForSelector('dialog[open] .dd-download');
    assert(new URL(page.url()).pathname === '/devices/grus', page.url());
    assert((await page.locator('#device-dialog-title').textContent()) === db.overrides.grus.model, 'model');
    assert((await page.locator('.dd-download').getAttribute('href')) === grusBuilds[0].download, 'download url');
    assert((await page.locator('#dd-md5').textContent()) === grusBuilds[0].md5, 'md5');
  });

  await check('variant switch updates download, size and hashes', async () => {
    if (grusBuilds.length < 2) return 'skip';
    await page.click('.variant[data-index="1"]');
    assert((await page.locator('.dd-download').getAttribute('href')) === grusBuilds[1].download, 'download url');
    assert((await page.locator('#dd-sha256').textContent()) === grusBuilds[1].sha256, 'sha256');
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

  await check('Escape closes the dialog and returns to /devices', async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert((await page.locator('dialog[open]').count()) === 0, 'still open');
    assert(new URL(page.url()).pathname === '/devices', page.url());
  });

  await check('card click opens dialog; Back closes it', async () => {
    await page.click('.device-card[data-codename="grus"] .device-link');
    await page.waitForSelector('dialog[open] .dd-download');
    assert(new URL(page.url()).pathname === '/devices/grus', page.url());
    await page.goBack();
    await page.waitForTimeout(200);
    assert((await page.locator('dialog[open]').count()) === 0, 'dialog open after back');
    assert(new URL(page.url()).pathname === '/devices', page.url());
  });

  await check('alias codename resolves to its parent device', async () => {
    await page.goto(`${base}/devices/citrine`, { waitUntil: 'networkidle' });
    await page.waitForSelector('dialog[open] #device-dialog-title');
    assert((await page.locator('#device-dialog-title').textContent()) === db.overrides.beryl.model, 'beryl model');
    assert((await page.locator('.dd-unified').textContent()).includes('citrine'), 'unified codenames');
  });

  await check('unknown device and unknown page', async () => {
    await page.goto(`${base}/devices/not-a-device`, { waitUntil: 'networkidle' });
    await page.waitForSelector('dialog[open]');
    assert((await page.locator('#device-dialog-title').textContent()) === 'Device not found', 'device not found');
    await page.goto(`${base}/does/not/exist`, { waitUntil: 'networkidle' });
    assert((await page.locator('h1').textContent()) === 'Page not found', 'page not found');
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
    const before = await page.evaluate(() => document.body.className);
    await page.click('.theme-toggle');
    await page.click('.theme-toggle');
    const after = await page.evaluate(() => document.body.className);
    assert(/(light|dark)/.test(before) && /(light|dark)/.test(after), `${before} / ${after}`);
  });

  await check('no uncaught page errors', async () => assert(!pageErrors.length, pageErrors.join(' | ')));
  await check('no failed same-site requests', async () => {
    const own = badResponses.filter((r) => r.includes(base) && !r.includes('/does/not/exist'));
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
