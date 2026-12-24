import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildDeviceIndex,
  buildLabels,
  changelogCandidates,
  downloadUrl,
  filterDevices,
  formatBytes,
  formatDate,
  linkGroups,
  normalizeDevicesFile,
  normalizeImagePath,
  resolveDevice,
  unifiedCodenames,
  updatedTime,
} from '../../src/data/devices.js';

// Real data shipped with the site (not fixtures).
const db = JSON.parse(readFileSync(new URL('../../public/data/device_db.json', import.meta.url)));
const devicesFile = JSON.parse(readFileSync(new URL('../../public/data/devices.json', import.meta.url)));
const list = normalizeDevicesFile(devicesFile);
const index = buildDeviceIndex(db, list);

const overrides = Object.entries(db.overrides);
const hidden = overrides.filter(([, v]) => v.hide || v.hidden).map(([k]) => k);
const aliasKeys = new Set(
  overrides.filter(([k, v]) => !hidden.includes(k) && Array.isArray(v.aliases)).flatMap(([, v]) => v.aliases.map((a) => a.toLowerCase())),
);

describe('buildDeviceIndex (real data)', () => {
  it('renders exactly the visible, non-alias device_db entries', () => {
    const expected = overrides.filter(([k]) => !hidden.includes(k) && !aliasKeys.has(k.toLowerCase())).map(([k]) => k);
    expect(index.devices.map((d) => d.key).sort()).toEqual(expected.sort());
  });

  it('excludes hidden devices', () => {
    for (const k of hidden) expect(index.devices.find((d) => d.key === k)).toBeUndefined();
  });

  it('does not render OTA files that have no device_db entry', () => {
    const keys = new Set(overrides.map(([k]) => k.toLowerCase()));
    const extra = list.map((i) => i.name.replace(/\.json$/i, '').toLowerCase()).filter((n) => !keys.has(n) && !aliasKeys.has(n));
    for (const n of extra) expect(resolveDevice(index, n)).toBeNull();
  });

  it('sorts newest first by first build timestamp', () => {
    const times = index.devices.map(updatedTime);
    for (let i = 1; i < times.length; i++) expect(times[i - 1]).toBeGreaterThanOrEqual(times[i]);
  });

  it('applies overrides over upstream data', () => {
    const grus = resolveDevice(index, 'grus');
    const ov = db.overrides.grus;
    expect(grus.model).toBe(ov.model);
    expect(grus.oem).toBe(ov.oem);
    expect(grus.maintainer).toBe(ov.maintainer);
    expect(grus.image).toBe('/images/devices/grus.png');
    expect(grus.builds.length).toBeGreaterThan(0);
  });

  it('resolves aliases to the parent device', () => {
    for (const [parent, ov] of overrides.filter(([k, v]) => !hidden.includes(k) && v.aliases)) {
      for (const a of ov.aliases) {
        const d = resolveDevice(index, a);
        expect(d && d.key).toBe(parent);
        expect(unifiedCodenames(d)[0]).toBe(d.codename);
      }
    }
    expect(resolveDevice(index, 'CITRINE').key).toBe('beryl');
  });

  it('keeps devices that have overrides but no OTA data as minimal entries', () => {
    const withoutBuilds = index.devices.filter((d) => !d.hasBuilds);
    for (const d of withoutBuilds) {
      expect(d.model).toBeTruthy();
      expect(d.builds).toEqual([]);
    }
  });

  it('collects OEMs case-insensitively, sorted', () => {
    const lc = index.oems.map((o) => o.toLowerCase());
    expect(new Set(lc).size).toBe(lc.length);
    expect([...index.oems].sort((a, b) => a.localeCompare(b))).toEqual(index.oems);
  });

  it('falls back to every OTA file when device_db.json is unavailable', () => {
    const fallback = buildDeviceIndex(null, list);
    expect(fallback.devices.length).toBe(list.length);
  });
});

describe('search', () => {
  it('matches codename, model, OEM and aliases with all tokens required', () => {
    expect(filterDevices(index.devices, 'aston').map((d) => d.key)).toContain('aston');
    expect(filterDevices(index.devices, 'citrine').map((d) => d.key)).toEqual(['beryl']);
    const oneplus = filterDevices(index.devices, '', 'oneplus');
    expect(oneplus.length).toBeGreaterThan(0);
    expect(oneplus.every((d) => d.oem.toLowerCase() === 'oneplus')).toBe(true);
    expect(filterDevices(index.devices, 'xiaomi zzzz-no-match')).toEqual([]);
    expect(filterDevices(index.devices, '').length).toBe(index.devices.length);
  });
});

describe('formatting helpers', () => {
  it('formats bytes like the old site', () => {
    expect(formatBytes(2850924519)).toBe('2.7 GB');
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes('')).toBe('Unknown');
  });
  it('formats unix timestamps as UTC dates', () => {
    expect(formatDate(1780648135)).toBe('2026-06-05');
    expect(formatDate(undefined)).toBe('');
  });
  it('normalizes relative image paths for nested routes', () => {
    expect(normalizeImagePath('./images/devices/x.png', 'x')).toBe('/images/devices/x.png');
    expect(normalizeImagePath('', 'y')).toBe('/images/devices/y.png');
    expect(normalizeImagePath('https://e.x/a.png', 'y')).toBe('https://e.x/a.png');
  });
  it('uses the build download URL', () => {
    const grus = resolveDevice(index, 'grus');
    expect(downloadUrl(grus.builds[0], grus)).toMatch(/^https:\/\/sourceforge\.net\//);
    expect(downloadUrl({}, { codename: 'abc' })).toBe('https://sourceforge.net/projects/alphadroid-project/files/abc');
  });
  it('keeps only link groups with http(s) URLs', () => {
    expect(linkGroups({ dt: 'https://github.com/x', kernel: '', forum: 'javascript:alert(1)' })).toEqual([
      { name: 'Source', items: [{ label: 'Device tree', url: 'https://github.com/x' }] },
    ]);
  });
  it('tries case-preserving OTA names for changelogs', () => {
    const sw = resolveDevice(index, 'spacewar');
    const urls = changelogCandidates(sw, 'https://raw/', ['main']).flat();
    expect(urls).toContain('https://raw/main/changelog_Spacewar.txt');
    expect(urls).toContain('https://raw/main/spacewar_changelog.txt');
  });
});

import { compareVersions, projectFacts, variantNames } from '../../src/data/devices.js';

describe('project facts', () => {
  it('compares dotted versions numerically', () => {
    expect(compareVersions('4.10', '4.7')).toBeGreaterThan(0);
    expect(compareVersions('v4.7', '4.7')).toBe(0);
    expect(compareVersions('2.1', '10.0')).toBeLessThan(0);
  });
  it('derives version and counts from the real data', () => {
    const f = projectFacts(index);
    const versions = index.devices.map((d) => d.builds[0]?.version).filter((v) => /^\d+(\.\d+)*$/.test(v || ''));
    const max = versions.sort(compareVersions).at(-1);
    expect(f.version).toBe(max);
    expect(f.deviceCount).toBe(index.devices.length);
    expect(f.maintainerCount).toBeGreaterThan(10);
    expect(f.lastRelease).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('lists variant names', () => {
    expect(variantNames(resolveDevice(index, 'grus')).sort()).toEqual(['gapps', 'vanilla']);
  });
});

describe('buildLabels', () => {
  const nov = { buildvariant: 'gapps', timestamp: 1794845353, version: '4.7' };
  const sep = { buildvariant: 'gapps', timestamp: 1789833916, version: '4.7' };
  const vanilla = { buildvariant: 'vanilla', timestamp: 1789833916, version: '4.7' };

  it('keeps plain labels when the variants differ', () => {
    expect(buildLabels([nov, vanilla])).toEqual(['gapps', 'vanilla']);
  });
  it('adds the date only to builds that share a variant', () => {
    expect(buildLabels([nov, sep, vanilla])).toEqual(['gapps · 2026-11-16', 'gapps · 2026-09-19', 'vanilla']);
  });
  it('falls back to version, then position', () => {
    expect(buildLabels([nov, { ...nov, version: '4.8' }])).toEqual(['gapps · 2026-11-16 · v4.7', 'gapps · 2026-11-16 · v4.8']);
    expect(buildLabels([{ buildvariant: 'gapps' }, { buildvariant: 'gapps' }])).toEqual(['gapps · #1', 'gapps · #2']);
  });
  it('gives every build of every device its own label (real data)', () => {
    for (const d of index.devices) {
      const labels = buildLabels(d.builds).map((l) => l.toLowerCase());
      expect(new Set(labels).size, d.key).toBe(labels.length);
    }
  });
});
