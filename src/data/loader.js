/**
 * Network side of the data layer. Mirrors the previous site's sources:
 *  1. /data/device_db.json + /data/devices.json (maintained in this repo;
 *     devices.json is refreshed by the GitHub Actions data pipeline)
 *  2. raw.githubusercontent.com/AlphaDroid-devices/OTA for changelogs and
 *     for device JSON that is missing from the local aggregate
 *  3. api.github.com contents listing as a last resort when both local
 *     files are unavailable (unauthenticated, 60 requests/hour)
 */
import config from '../config.json';
import { buildDeviceIndex, buildsOf, changelogCandidates, normalizeDevicesFile } from './devices.js';

const api = config.api || {};
const gh = api.github || {};
const local = api.localData || {};

export const DEVICES_URL = local.devicesJson || '/data/devices.json';
export const DEVICE_DB_URL = local.deviceDbJson || '/data/device_db.json';
export const RAW_BASE = gh.rawBase || 'https://raw.githubusercontent.com/AlphaDroid-devices/OTA/';
export const RAW_DEFAULT = gh.rawUrl || `${RAW_BASE}main/`;
export const API_CONTENTS = gh.apiUrl || 'https://api.github.com/repos/AlphaDroid-devices/OTA/contents/';
export const CHANGELOG_BRANCHES = gh.changelogBranches || ['main', 'alpha-17.0', 'alpha-16.2', 'alpha-16.1', 'alpha-15.1'];

async function getJson(url, init) {
  const res = await fetch(url, { cache: 'no-cache', ...init });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function listFromGitHubApi() {
  const items = await getJson(API_CONTENTS, { cache: 'default' });
  const files = (Array.isArray(items) ? items : []).filter((i) => i.type === 'file' && /\.json$/i.test(i.name));
  const out = [];
  for (let i = 0; i < files.length; i += 6) {
    const batch = await Promise.all(
      files.slice(i, i + 6).map(async (f) => {
        try {
          const res = await fetch(f.download_url);
          if (!res.ok) return null;
          return { name: f.name, data: await res.json(), rawUrl: f.download_url, lastModified: res.headers.get('last-modified') };
        } catch {
          return null;
        }
      }),
    );
    out.push(...batch.filter(Boolean));
  }
  return out;
}

let indexPromise = null;

/** Load and merge device data once per page load (shared by all views). */
export function loadDeviceIndex({ force = false } = {}) {
  if (indexPromise && !force) return indexPromise;
  indexPromise = (async () => {
    const [dbRes, devRes] = await Promise.allSettled([getJson(DEVICE_DB_URL), getJson(DEVICES_URL)]);
    const db = dbRes.status === 'fulfilled' ? dbRes.value : null;
    let list = devRes.status === 'fulfilled' ? normalizeDevicesFile(devRes.value) : [];
    const meta = devRes.status === 'fulfilled' && devRes.value && devRes.value.metadata ? devRes.value.metadata : null;
    if (!db && !list.length) {
      list = await listFromGitHubApi();
    }
    if (!db && !list.length) throw new Error('No device data available');
    return { ...buildDeviceIndex(db, list), metadata: meta };
  })();
  indexPromise.catch(() => {
    indexPromise = null;
  });
  return indexPromise;
}

/**
 * Builds for a device that has no entry in the local aggregate
 * (e.g. listed in device_db.json before the pipeline picked it up).
 */
export async function fetchRemoteBuilds(device) {
  const names = [...new Set([device.otaName, device.key, device.codename].filter(Boolean))];
  for (const n of names) {
    try {
      const data = await getJson(`${RAW_DEFAULT}${n}.json`);
      const builds = buildsOf({ data });
      if (builds.length) return { builds, rawUrl: `${RAW_DEFAULT}${n}.json` };
    } catch {
      /* try next name */
    }
  }
  return { builds: [], rawUrl: '' };
}

const changelogCache = new Map();

/**
 * Changelog text for a device, or null. Branches are tried in priority order;
 * the filename patterns for one branch are requested in parallel.
 */
export function fetchChangelog(device) {
  if (!device) return Promise.resolve(null);
  const key = device.key.toLowerCase();
  if (changelogCache.has(key)) return changelogCache.get(key);
  const p = (async () => {
    for (const urls of changelogCandidates(device, RAW_BASE, CHANGELOG_BRANCHES)) {
      const texts = await Promise.all(
        urls.map(async (u) => {
          try {
            const res = await fetch(u, { cache: 'no-cache' });
            if (!res.ok) return null;
            const t = (await res.text()).trim();
            return t ? { text: t, url: u } : null;
          } catch {
            return null;
          }
        }),
      );
      const hit = texts.find(Boolean);
      if (hit) return hit;
    }
    return null;
  })();
  changelogCache.set(key, p);
  p.catch(() => changelogCache.delete(key));
  return p;
}
