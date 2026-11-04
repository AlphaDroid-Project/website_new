import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDeviceIndex, normalizeDevicesFile, resolveDevice } from '../../src/data/devices.js';
import { buildParts, detailsBodyHtml, deviceDescription } from '../../src/views/deviceDetails.js';
import { devicePageHtml, devicePageTitle } from '../../src/views/devicePage.js';

const db = JSON.parse(readFileSync(new URL('../../public/data/device_db.json', import.meta.url)));
const file = JSON.parse(readFileSync(new URL('../../public/data/devices.json', import.meta.url)));
const index = buildDeviceIndex(db, normalizeDevicesFile(file));
const grus = resolveDevice(index, 'grus');
const raw = file.devices.find((d) => d.name === 'grus.json').data.response;

describe('devicePageHtml (grus, real data)', () => {
  const html = devicePageHtml(grus);
  it('renders model, codename, maintainer and image', () => {
    expect(html).toContain(`>${db.overrides.grus.model}</h1>`);
    expect(html).toContain('>grus</span>');
    expect(html).toContain(db.overrides.grus.maintainer);
    expect(html).toContain('src="/images/devices/grus.png"');
  });
  it('renders the first build: download, size, checksums, variants', () => {
    expect(html).toContain(`href="${raw[0].download}"`);
    expect(html).toContain(raw[0].md5);
    expect(html).toContain(raw[0].sha256);
    expect(html).toContain(raw[0].filename);
    expect(html.match(/class="variant"/g)).toHaveLength(raw.length);
    expect(html).toContain('<details class="panel det-changelog" open>');
  });
  it('renders link groups from the build', () => {
    if (raw[0].dt) expect(html).toContain(`href="${raw[0].dt}"`);
  });
  it('titles and descriptions', () => {
    expect(devicePageTitle(grus)).toBe(`${db.overrides.grus.model} (grus) | AlphaDroid`);
    expect(deviceDescription(grus)).toContain('Xiaomi');
    expect(html).not.toMatch(/©|copyright/i);
  });
});

describe('detailsBodyHtml', () => {
  it('shows an empty state without builds', () => {
    expect(detailsBodyHtml(grus, [])).toContain('No builds have been published');
  });
  it('buildParts switches to another variant', () => {
    if (raw.length < 2) return;
    expect(buildParts(grus, raw[1]).download).toContain(raw[1].download);
  });
  it('escapes upstream values', () => {
    const evil = { ...grus, model: '<img src=x onerror=alert(1)>' };
    expect(devicePageHtml(evil, [])).not.toContain('<img src=x');
  });
});
