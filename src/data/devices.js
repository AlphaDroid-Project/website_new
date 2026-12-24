/**
 * Pure device-data helpers (no DOM, no fetch) so they can be unit tested
 * against the real data/device_db.json and data/devices.json files.
 *
 * Semantics are ported from the previous site's route.js (loadDevices /
 * showDeviceDetails):
 *  - device_db.json "overrides" is the authoritative device list.
 *  - entries with hide/hidden are dropped; alias codenames are folded into
 *    their parent and never rendered as separate cards.
 *  - override fields (codename, oem, model, maintainer, image) win over the
 *    upstream OTA JSON; the OTA response[] array supplies builds/variants.
 *  - cards are sorted newest-first by the first build's timestamp.
 */

/** Accept both the aggregated `{ metadata, devices: [] }` shape and a bare array. */
export function normalizeDevicesFile(parsed) {
  if (Array.isArray(parsed)) return parsed.filter(Boolean);
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.devices)) {
    return parsed.devices.filter(Boolean);
  }
  return [];
}

/** Basename of an OTA file entry ("Spacewar.json" -> "Spacewar"). */
export function fileCodename(item) {
  return String((item && item.name) || '').replace(/\.json$/i, '');
}

/** The builds (variants) inside one OTA device JSON. */
export function buildsOf(item) {
  const data = item && item.data;
  if (!data) return [];
  if (Array.isArray(data.response)) return data.response.filter(Boolean);
  if (typeof data === 'object') return [data];
  return [];
}

/** Normalize image paths so they work from nested routes like /devices/x. */
export function normalizeImagePath(image, codename) {
  const src = image || `images/devices/${codename}.png`;
  if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:')) return src;
  return '/' + src.replace(/^\.?\/+/, '');
}

/** Best-known update time in ms for a merged device (0 when unknown). */
export function updatedTime(device) {
  const b = device && device.builds && device.builds[0];
  const ts = Number(b && b.timestamp);
  if (Number.isFinite(ts) && ts > 0) return ts * 1000;
  if (device && device.lastModified) {
    const t = Date.parse(device.lastModified);
    if (!Number.isNaN(t)) return t;
  }
  const v = b && b.version;
  if (v && !Number.isNaN(Date.parse(v)) && !/^\d+(\.\d+)*$/.test(String(v))) return Date.parse(v);
  return 0;
}

function maintainerName(m) {
  if (!m) return '';
  if (typeof m === 'string') return m;
  return m.name || m.username || m.maintainer || m.url || '';
}

/**
 * Build the device index used by every view.
 * @param {object|null} db parsed device_db.json (may be null if unavailable)
 * @param {Array} devicesList normalized devices.json entries
 */
export function buildDeviceIndex(db, devicesList = []) {
  const overrides = db && typeof db.overrides === 'object' && db.overrides ? db.overrides : null;
  const byFile = new Map();
  for (const item of devicesList) byFile.set(fileCodename(item).toLowerCase(), item);

  const devices = [];
  const lookup = new Map(); // lowercased codename or alias -> device

  const make = (key, ov, item) => {
    const builds = buildsOf(item);
    const base = builds[0] || {};
    const codename = (ov && ov.codename) || key;
    const aliases = ((ov && Array.isArray(ov.aliases)) ? ov.aliases : (Array.isArray(base.aliases) ? base.aliases : []))
      .map((a) => String(a))
      .filter((a) => a.toLowerCase() !== key.toLowerCase());
    return {
      key,
      codename,
      // Case-preserving name of the upstream OTA file, e.g. "Spacewar".
      otaName: item ? fileCodename(item) : codename,
      model: (ov && ov.model) || base.model || base.device_name || base.device || codename,
      oem: (ov && ov.oem) || base.oem || base.vendor || base.brand || '',
      maintainer: (ov && ov.maintainer) || maintainerName(base.maintainer),
      image: normalizeImagePath((ov && ov.image) || base.image, codename),
      aliases,
      builds,
      rawUrl: (item && item.rawUrl) || '',
      lastModified: (item && item.lastModified) || null,
      hasBuilds: builds.length > 0,
    };
  };

  if (overrides) {
    const hidden = new Set(
      Object.entries(overrides)
        .filter(([, ov]) => ov && (ov.hide === true || ov.hidden === true))
        .map(([k]) => k.toLowerCase()),
    );
    const aliasSet = new Set();
    for (const [k, ov] of Object.entries(overrides)) {
      if (hidden.has(k.toLowerCase()) || !ov || !Array.isArray(ov.aliases)) continue;
      ov.aliases.forEach((a) => aliasSet.add(String(a).toLowerCase()));
    }
    for (const [key, ov] of Object.entries(overrides)) {
      const lc = key.toLowerCase();
      if (hidden.has(lc) || aliasSet.has(lc)) continue;
      devices.push(make(key, ov || {}, byFile.get(lc)));
    }
  } else {
    // Fallback when device_db.json is unavailable: render every OTA file.
    for (const item of devicesList) {
      const key = fileCodename(item);
      if (key) devices.push(make(key, null, item));
    }
  }

  // Stable sort keeps device_db.json order for equal timestamps.
  devices.sort((a, b) => updatedTime(b) - updatedTime(a));

  for (const d of devices) {
    lookup.set(d.key.toLowerCase(), d);
    lookup.set(String(d.codename).toLowerCase(), d);
  }
  for (const d of devices) {
    for (const a of d.aliases) if (!lookup.has(a.toLowerCase())) lookup.set(a.toLowerCase(), d);
  }

  const oemMap = new Map();
  for (const d of devices) {
    const raw = String(d.oem || '').trim();
    if (raw && !oemMap.has(raw.toLowerCase())) oemMap.set(raw.toLowerCase(), raw);
  }
  const oems = [...oemMap.values()].sort((a, b) => a.localeCompare(b));

  return { devices, lookup, oems };
}

/** Resolve a codename or alias (any case) to its parent device. */
export function resolveDevice(index, codename) {
  if (!index || !codename) return null;
  return index.lookup.get(String(codename).toLowerCase()) || null;
}

/** All codenames for a device, parent first (the "Unified codenames" row). */
export function unifiedCodenames(device) {
  if (!device) return [];
  return [device.codename, ...device.aliases.filter((a) => a.toLowerCase() !== String(device.codename).toLowerCase())];
}

/** Text used for search; tokens must all be contained in it. */
export function searchHaystack(device) {
  return [device.codename, device.key, device.oem, device.model, device.maintainer, ...device.aliases]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

/**
 * Filter devices by free text (all whitespace-separated tokens must match)
 * and an optional OEM (case-insensitive exact match).
 */
export function filterDevices(devices, query = '', oem = '') {
  const tokens = String(query).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const oemLc = String(oem || '').toLowerCase();
  return devices.filter((d) => {
    if (oemLc && String(d.oem || '').toLowerCase() !== oemLc) return false;
    if (!tokens.length) return true;
    const hay = searchHaystack(d);
    return tokens.every((t) => hay.includes(t));
  });
}

export function formatBytes(bytes) {
  if (bytes == null || bytes === '') return 'Unknown';
  const n = Number(bytes);
  if (Number.isNaN(n)) return String(bytes);
  if (n === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let val = n;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  const fixed = val < 10 && i > 0 ? val.toFixed(1) : Math.round(val);
  return `${fixed} ${units[i]}`;
}

/** UTC ISO date (YYYY-MM-DD) for a unix-seconds timestamp, as on the old site. */
export function formatDate(timestamp) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || ts <= 0) return '';
  return new Date(ts * 1000).toISOString().split('T')[0];
}

export function buildDate(build, device) {
  return formatDate(build && build.timestamp) ||
    (device && device.lastModified && !Number.isNaN(Date.parse(device.lastModified))
      ? new Date(device.lastModified).toISOString().split('T')[0]
      : '') ||
    (build && build.version ? String(build.version) : 'Unknown');
}

export function buildVersion(build) {
  if (!build) return 'Unknown';
  if (build.version) return String(build.version);
  const m = String(build.filename || '').match(/v?\d+(?:\.\d+)+/i);
  return m ? m[0] : 'Unknown';
}

export function variantLabel(build, i) {
  return String(build.buildvariant || build.buildtype || build.filename || build.version || `Variant ${i + 1}`);
}

/**
 * Button labels for a device's builds. Builds that share a variant (e.g. two
 * gapps releases) also get their date, then their version, then their position,
 * using only as much as it takes to tell them apart.
 */
export function buildLabels(builds) {
  let labels = builds.map(variantLabel);
  const details = [(b) => formatDate(b.timestamp), (b) => b.version && `v${String(b.version).replace(/^v/i, '')}`, (b, i) => `#${i + 1}`];
  for (const detail of details) {
    const seen = labels.map((l) => l.toLowerCase());
    if (new Set(seen).size === seen.length) break;
    labels = labels.map((l, i) => {
      const extra = seen.filter((s) => s === seen[i]).length > 1 && detail(builds[i], i);
      return extra ? `${l} · ${extra}` : l;
    });
  }
  return labels;
}

export function buildSize(build) {
  return build ? build.size ?? build.filesize ?? build.size_bytes ?? '' : '';
}

/** Download URL for a build, falling back to the project's SourceForge folder. */
export function downloadUrl(build, device, sourceforgeBase = 'https://sourceforge.net/projects/alphadroid-project/files/') {
  const url = build && (build.download || build.url);
  if (url && /^https?:\/\//i.test(url)) return url;
  return `${sourceforgeBase}${encodeURIComponent((device && device.codename) || '')}`;
}

/** Link groups shown in the device dialog (only groups with URLs are kept). */
export function linkGroups(build) {
  if (!build) return [];
  const isUrl = (u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim());
  const groups = [
    { name: 'Source', items: [['Device tree', build.dt], ['Common tree', build['common-dt']], ['Kernel', build.kernel]] },
    { name: 'Support', items: [['Forum', build.forum], ['Telegram', build.telegram], ['PayPal', build.paypal]] },
    {
      name: 'More',
      items: [
        ['Recovery', build.recovery],
        ['Firmware', build.firmware],
        ['Modem', build.modem],
        ['Bootloader', build.bootloader],
        ['Vendor', build.vendor],
        ['GApps', build.gapps],
      ],
    },
  ];
  return groups
    .map((g) => ({ name: g.name, items: g.items.filter(([, url]) => isUrl(url)).map(([label, url]) => ({ label, url: url.trim() })) }))
    .filter((g) => g.items.length);
}

/** Changelog URL candidates, in priority order, grouped by branch. */
export function changelogCandidates(device, rawBase, branches) {
  const names = [...new Set([device.key, device.codename, device.otaName].filter(Boolean).map(String))];
  return branches.map((branch) =>
    names.flatMap((n) => [`${rawBase}${branch}/${n}_changelog.txt`, `${rawBase}${branch}/changelog_${n}.txt`]),
  );
}

export function brandColor(oem, brandColors = {}) {
  if (!oem) return null;
  const v = String(oem).toLowerCase().trim();
  if (brandColors[v]) return brandColors[v];
  for (const k of Object.keys(brandColors)) if (v.includes(k)) return brandColors[k];
  return null;
}

export function textColorFor(hex) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return '#ffffff';
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 186 ? '#000000' : '#ffffff';
}

/** Compare dotted numeric versions ("4.10" > "4.7"); non-numeric parts sort first. */
export function compareVersions(a, b) {
  const pa = String(a ?? '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10));
  const pb = String(b ?? '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = Number.isFinite(pa[i]) ? pa[i] : -1;
    const y = Number.isFinite(pb[i]) ? pb[i] : -1;
    if (x !== y) return x - y;
  }
  return 0;
}

/** Plain facts for the home page, derived from the device index. */
export function projectFacts(index) {
  const devices = (index && index.devices) || [];
  let version = '';
  for (const d of devices) {
    const v = d.builds[0] && d.builds[0].version;
    if (v && /^\d+(\.\d+)*$/.test(String(v)) && (!version || compareVersions(v, version) > 0)) version = String(v);
  }
  const maintainers = new Set(devices.map((d) => String(d.maintainer || '').trim().toLowerCase()).filter(Boolean));
  const lastRelease = devices.length ? updatedTime(devices[0]) : 0;
  return {
    version,
    deviceCount: devices.length,
    maintainerCount: maintainers.size,
    oemCount: (index && index.oems && index.oems.length) || 0,
    lastRelease: lastRelease ? new Date(lastRelease).toISOString().split('T')[0] : '',
  };
}

/** Distinct variant labels of a device's builds (e.g. ["gapps", "vanilla"]). */
export function variantNames(device) {
  return [...new Set((device.builds || []).map((b) => b.buildvariant).filter(Boolean).map(String))];
}
