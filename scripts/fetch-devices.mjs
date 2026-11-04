#!/usr/bin/env node
/**
 * Aggregate every device JSON from AlphaDroid-devices/OTA into
 * public/data/devices.json — the same output the previous site's
 * fetch-devices / poll-ota-updates / manual-update workflows produced
 * (their inline scripts are consolidated here).
 *
 * Output shape (unchanged):
 *   { metadata: { fetchedAt, trigger, totalFiles, successfulFetches,
 *                 failedFetches, fetchDurationMs, ... },
 *     devices: [ { name, data, rawUrl, lastModified, size, sha } ] }
 *
 * Usage:
 *   node scripts/fetch-devices.mjs [options]
 *     --dry-run            fetch and report, never write
 *     --list-only          only list the files that would be processed
 *     --force              write even if device data is unchanged
 *     --files a.json,b     refresh only these files, merged into the existing output
 *     --since-minutes N    refresh only files changed in OTA commits from the last N minutes
 *                          (exits without changes when there are none)
 *     --from-git           list files with git instead of the GitHub API
 *                          (for environments where api.github.com is blocked)
 *     --max-age-hours N    rewrite unchanged data older than N hours (default 24; 0 disables)
 *     --output PATH        default public/data/devices.json
 *
 * Environment: GITHUB_TOKEN (optional, raises API rate limits),
 * TRIGGER_REASON (stored in metadata.trigger), GITHUB_OUTPUT (when set, the
 * script appends changed=true|false and summary fields for workflow steps).
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export const OTA_REPO = 'AlphaDroid-devices/OTA';
export const OTA_BRANCH = 'main';
const API_BASE = `https://api.github.com/repos/${OTA_REPO}`;
const RAW_BASE = `https://raw.githubusercontent.com/${OTA_REPO}/${OTA_BRANCH}/`;

const TOKEN = process.env.GITHUB_TOKEN || '';
const HEADERS = {
  'User-Agent': 'AlphaDroid-Website-Bot/2.0',
  Accept: 'application/vnd.github.v3+json',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET with retries on network errors, timeouts, 403/429 rate limits and 5xx. */
export async function get(url, { auth = false, retries = 3, timeoutMs = 30000 } = {}) {
  const headers = { ...HEADERS, ...(auth && TOKEN ? { Authorization: `token ${TOKEN}` } : {}) };
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return res;
      const retryable = res.status === 403 || res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= retries) throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
      console.warn(`HTTP ${res.status} for ${url}, retrying (${retries - attempt} left)`);
    } catch (err) {
      if (attempt >= retries || /^HTTP \d/.test(err.message)) throw err;
      console.warn(`${err.name === 'TimeoutError' ? 'Timeout' : 'Network error'} for ${url}, retrying (${retries - attempt} left)`);
    }
    await sleep((attempt + 1) * 2000);
  }
}

/** [{ name, sha, download_url }] for every top-level *.json in the OTA repo. */
export async function listFromApi() {
  const res = await get(`${API_BASE}/contents/?ref=${OTA_BRANCH}`, { auth: true });
  return (await res.json())
    .filter((i) => i.type === 'file' && i.name.toLowerCase().endsWith('.json'))
    .map((i) => ({ name: i.name, sha: i.sha, download_url: i.download_url }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Same listing via a blobless git clone (blob SHAs match the API's `sha`). */
export function listFromGit() {
  const dir = mkdtempSync(join(tmpdir(), 'ota-'));
  try {
    execFileSync('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', '--branch', OTA_BRANCH, `https://github.com/${OTA_REPO}`, dir], {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    const out = execFileSync('git', ['-C', dir, 'ls-tree', 'HEAD'], { encoding: 'utf8' });
    return out
      .split('\n')
      .map((l) => l.match(/^\d+ blob ([0-9a-f]+)\t(.+)$/))
      .filter((m) => m && m[2].toLowerCase().endsWith('.json'))
      .map((m) => ({ name: m[2], sha: m[1], download_url: RAW_BASE + encodeURIComponent(m[2]) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** JSON files touched by OTA commits in the last N minutes (API only). */
export async function recentlyChangedFiles(minutes) {
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const commits = await (await get(`${API_BASE}/commits?sha=${OTA_BRANCH}&since=${since}`, { auth: true })).json();
  const files = new Set();
  for (const c of commits.slice(0, 20)) {
    try {
      const detail = await (await get(c.url, { auth: true })).json();
      for (const f of detail.files || []) {
        if (f.filename.toLowerCase().endsWith('.json') && f.status !== 'removed' && !f.filename.includes('/')) files.add(f.filename);
      }
    } catch (err) {
      console.warn(`Could not read commit ${c.sha}: ${err.message}`);
    }
  }
  return { commitCount: commits.length, files: [...files] };
}

export async function fetchEntries(items, batchSize = 5) {
  const results = [];
  const failures = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      batch.map(async (item) => {
        const res = await get(item.download_url);
        const data = JSON.parse(await res.text());
        if (!data || typeof data !== 'object') throw new Error('Invalid JSON structure');
        return {
          name: item.name,
          data,
          rawUrl: item.download_url,
          lastModified: res.headers.get('last-modified') || null,
          size: res.headers.get('content-length') || null,
          sha: item.sha,
        };
      }),
    );
    settled.forEach((s, j) => {
      if (s.status === 'fulfilled') {
        results.push(s.value);
        console.log(`✓ ${batch[j].name}`);
      } else {
        failures.push(batch[j].name);
        console.error(`✗ ${batch[j].name}: ${s.reason.message}`);
      }
    });
    if (i + batchSize < items.length) await sleep(100);
  }
  return { results, failures };
}

const normalize = (devices) =>
  JSON.stringify((devices || []).map((d) => ({ name: d.name, data: d.data })).sort((a, b) => a.name.localeCompare(b.name)));

export function sameDeviceData(a, b) {
  return normalize(a) === normalize(b);
}

function setOutputs(values) {
  if (!process.env.GITHUB_OUTPUT) return;
  appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join(''));
}

export async function main(argv = process.argv.slice(2)) {
  const { values: opt } = parseArgs({
    args: argv,
    options: {
      'dry-run': { type: 'boolean', default: false },
      'list-only': { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      files: { type: 'string', default: '' },
      'since-minutes': { type: 'string', default: '' },
      'from-git': { type: 'boolean', default: false },
      'max-age-hours': { type: 'string', default: '24' },
      output: { type: 'string', default: 'public/data/devices.json' },
    },
  });
  const trigger = process.env.TRIGGER_REASON || 'manual';
  const output = resolve(opt.output);
  const started = Date.now();
  console.log(`Device fetch (trigger: ${trigger})`);

  const all = opt['from-git'] ? listFromGit() : await listFromApi();
  console.log(`Found ${all.length} JSON files in ${OTA_REPO}@${OTA_BRANCH}`);
  if (!all.length) throw new Error('No JSON files found in the OTA repository');

  let wanted = null;
  const requested = opt.files.split(',').map((f) => f.trim()).filter(Boolean).map((f) => (f.toLowerCase().endsWith('.json') ? f : `${f}.json`));
  if (requested.length) {
    wanted = all.filter((i) => requested.includes(i.name));
    if (!wanted.length) throw new Error(`None of the requested files exist: ${requested.join(', ')}`);
  } else if (opt['since-minutes'] && Number(opt['since-minutes']) > 0) {
    const { commitCount, files } = await recentlyChangedFiles(Number(opt['since-minutes']));
    console.log(`${commitCount} OTA commits in the last ${opt['since-minutes']} min; changed device files: ${files.join(', ') || 'none'}`);
    if (!files.length && !opt.force) {
      console.log('Nothing to update.');
      setOutputs({ changed: 'false', skipped: 'true' });
      return { changed: false, skipped: true };
    }
    wanted = files.length ? all.filter((i) => files.includes(i.name)) : null;
  }
  const items = wanted || all;
  const partial = Boolean(wanted);

  if (opt['list-only']) {
    items.forEach((i) => console.log(`  - ${i.name}`));
    setOutputs({ changed: 'false', skipped: 'true' });
    return { changed: false, listed: items.length };
  }

  const { results, failures } = await fetchEntries(items);
  if (!results.length) throw new Error('All device fetches failed');

  const existing = existsSync(output) ? JSON.parse(readFileSync(output, 'utf8')) : null;
  let devices = results;
  if (partial) {
    // Merge refreshed entries into the existing aggregate (never drop other devices).
    const byName = new Map((existing?.devices || []).map((d) => [d.name, d]));
    results.forEach((r) => byName.set(r.name, r));
    const present = new Set(all.map((i) => i.name));
    devices = [...byName.values()].filter((d) => present.has(d.name));
  }
  devices.sort((a, b) => a.name.localeCompare(b.name));

  const out = {
    metadata: {
      fetchedAt: new Date().toISOString(),
      trigger,
      totalFiles: all.length,
      successfulFetches: partial ? devices.length - failures.length : results.length,
      failedFetches: failures.length,
      fetchDurationMs: Date.now() - started,
      ...(partial ? { processedFiles: items.length, refreshedFiles: results.map((r) => r.name) } : {}),
    },
    devices,
  };

  const maxAgeH = Number(opt['max-age-hours']);
  const ageH = existing?.metadata?.fetchedAt ? (Date.now() - Date.parse(existing.metadata.fetchedAt)) / 3_600_000 : Infinity;
  const unchanged = existing && sameDeviceData(existing.devices, devices);
  const stale = maxAgeH > 0 && ageH > maxAgeH;
  const write = opt.force || !unchanged || stale;

  console.log(`\nDevices: ${devices.length}/${all.length}, failures: ${failures.length}, unchanged: ${Boolean(unchanged)}, age: ${Number.isFinite(ageH) ? ageH.toFixed(1) + 'h' : 'n/a'}`);
  if (opt['dry-run']) {
    console.log(`Dry run: would ${write ? 'write' : 'skip'} ${output}`);
    setOutputs({ changed: 'false', would_write: String(write), device_count: devices.length, failed: failures.length });
    return { changed: false, wouldWrite: write, out };
  }
  if (write) {
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, JSON.stringify(out, null, 2) + '\n');
    console.log(`Wrote ${output}${unchanged ? ' (data unchanged, refreshing timestamp)' : ''}`);
  } else {
    console.log('Device data unchanged and fresh; not writing.');
  }
  setOutputs({ changed: String(write), device_count: devices.length, failed: failures.length });
  return { changed: write, out };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`Device fetch failed: ${err.message}`);
    process.exit(1);
  });
}
