#!/usr/bin/env node
/**
 * Health check for the website's data pipeline, ported from the previous
 * site's health-check workflow (same checks and thresholds).
 *
 *   node scripts/health-check.mjs [--type full|data_freshness|api_status|website_status]
 *
 * Writes health-check-results.json and exits 1 when the overall status is
 * "unhealthy" (missing/corrupt data or missing site files). An unreachable
 * GitHub API or stale data only marks the run "degraded".
 * Environment: GITHUB_TOKEN (optional), CHECK_TYPE (alternative to --type).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const OTA_REPO = 'AlphaDroid-devices/OTA';
const DATA = 'public/data/devices.json';
const DB = 'public/data/device_db.json';
const SITE_FILES = ['index.html', 'src/main.js', 'src/config.json', 'src/styles/main.css', DB];
const WORKFLOWS = [
  '.github/workflows/fetch-devices.yml',
  '.github/workflows/poll-ota-updates.yml',
  '.github/workflows/manual-update.yml',
  '.github/workflows/health-check.yml',
];

async function apiStatus() {
  const headers = { 'User-Agent': 'AlphaDroid-Health-Bot/2.0', Accept: 'application/vnd.github.v3+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `token ${process.env.GITHUB_TOKEN}`;
  try {
    const res = await fetch(`https://api.github.com/repos/${OTA_REPO}`, { headers, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return {
      status: 'healthy',
      rateLimitRemaining: res.headers.get('x-ratelimit-remaining'),
      rateLimitReset: res.headers.get('x-ratelimit-reset'),
    };
  } catch (err) {
    return { status: 'unhealthy', error: err.message };
  }
}

function dataFreshness() {
  if (!existsSync(DATA)) return { status: 'missing', error: `${DATA} not found` };
  try {
    const json = JSON.parse(readFileSync(DATA, 'utf8'));
    const meta = json.metadata || {};
    if (!meta.fetchedAt) return { status: 'unknown', error: 'No fetchedAt in metadata' };
    const ageMinutes = Math.floor((Date.now() - Date.parse(meta.fetchedAt)) / 60000);
    const ageHours = Math.floor(ageMinutes / 60);
    let status = 'fresh';
    let warning = null;
    if (ageMinutes > 13 * 60) {
      status = 'stale';
      warning = `Data is ${ageHours} hours old (expected < 13h)`;
    }
    if (ageHours > 25) {
      status = 'old';
      warning = `Data is ${ageHours} hours old (expected < 25h)`;
    }
    if (ageHours > 72) {
      status = 'very_old';
      warning = `Data is ${Math.floor(ageHours / 24)} days old`;
    }
    return {
      status,
      warning,
      fetchedAt: meta.fetchedAt,
      ageMinutes,
      ageHours,
      deviceCount: Array.isArray(json.devices) ? json.devices.length : 0,
      lastTrigger: meta.trigger || 'unknown',
      failedFetches: meta.failedFetches ?? null,
    };
  } catch (err) {
    return { status: 'corrupt', error: err.message };
  }
}

function filesStatus(files) {
  const checks = Object.fromEntries(files.map((f) => [f, existsSync(f)]));
  const missingFiles = files.filter((f) => !checks[f]);
  return { status: missingFiles.length ? 'unhealthy' : 'healthy', checks, missingFiles };
}

export async function run(type = 'full') {
  const results = { timestamp: new Date().toISOString(), checkType: type, overallStatus: 'healthy', checks: {}, warnings: [], errors: [] };
  const degrade = () => {
    if (results.overallStatus === 'healthy') results.overallStatus = 'degraded';
  };

  if (type === 'full' || type === 'api_status') {
    const c = (results.checks.apiStatus = await apiStatus());
    if (c.status !== 'healthy') {
      degrade();
      results.errors.push(`API Status: ${c.error}`);
    }
  }
  if (type === 'full' || type === 'data_freshness') {
    const c = (results.checks.dataFreshness = dataFreshness());
    if (c.status === 'missing' || c.status === 'corrupt') {
      results.overallStatus = 'unhealthy';
      results.errors.push(`Data Status: ${c.error}`);
    } else if (c.warning || c.status === 'unknown') {
      degrade();
      results.warnings.push(`Data Freshness: ${c.warning || c.error}`);
    }
  }
  if (type === 'full' || type === 'website_status') {
    const c = (results.checks.websiteStatus = filesStatus(SITE_FILES));
    if (c.status !== 'healthy') {
      results.overallStatus = 'unhealthy';
      results.errors.push(`Website Status: Missing files: ${c.missingFiles.join(', ')}`);
    }
    const w = (results.checks.workflowStatus = filesStatus(WORKFLOWS));
    if (w.status !== 'healthy') {
      degrade();
      results.warnings.push(`Workflow Status: Missing workflows: ${w.missingFiles.join(', ')}`);
    }
  }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({ options: { type: { type: 'string', default: process.env.CHECK_TYPE || 'full' } } });
  const valid = ['full', 'data_freshness', 'api_status', 'website_status'];
  const type = valid.includes(values.type) ? values.type : 'full';
  const results = await run(type);
  writeFileSync('health-check-results.json', JSON.stringify(results, null, 2) + '\n');
  console.log(JSON.stringify(results, null, 2));
  console.log(`\nOverall status: ${results.overallStatus}`);
  process.exit(results.overallStatus === 'unhealthy' ? 1 : 0);
}
