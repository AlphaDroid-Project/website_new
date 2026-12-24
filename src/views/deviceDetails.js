/**
 * Device details shared by the full device page, the quick-view dialog and
 * the build-time page generator. The *Html functions are pure strings (no
 * DOM) so scripts/prerender.mjs can run them in Node; bindDetails() adds the
 * interactive parts in the browser.
 */
import config from '../config.json';
import {
  buildDate,
  buildLabels,
  buildSize,
  buildVersion,
  downloadUrl,
  formatBytes,
  linkGroups,
  unifiedCodenames,
} from '../data/devices.js';
import { esc, safeUrl } from '../util/html.js';
import { icon } from '../ui/icons.js';

export const SF_FILES = (config.social?.sourceforge || 'https://sourceforge.net/projects/alphadroid-project/').replace(/\/?$/, '/files/');

function spec(label, value, cls) {
  return `<div class="spec"><div class="spec-label">${label}</div><div class="spec-value ${cls}">${esc(value)}</div></div>`;
}

function hashRow(label, value) {
  if (!value) return '';
  return `
    <div class="hash-row">
      <span class="hash-label">${label}</span>
      <code class="hash-value" title="${esc(value)}">${esc(value)}</code>
      <button type="button" class="btn btn-icon copy-hash" aria-label="Copy ${label}">${icon('copy')}</button>
    </div>`;
}

function linksHtml(build) {
  return linkGroups(build)
    .map(
      (g) => `
      <div class="link-group">
        <span class="group-label">${esc(g.name)}</span>
        ${g.items.map((i) => `<a class="pill" href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer">${esc(i.label)}${icon('external')}</a>`).join('')}
      </div>`,
    )
    .join('');
}

/** The parts of the details that change with the selected build variant. */
export function buildParts(device, build) {
  const b = build || {};
  const size = buildSize(b);
  const hasSize = size !== '' && size != null;
  const hashes = hashRow('SHA-256', b.sha256) + hashRow('MD5', b.md5);
  return {
    specs: spec('Released', buildDate(b, device), 'det-date') + spec('Version', buildVersion(b), 'det-version') + spec('Size', formatBytes(size), 'det-size'),
    download: `
      <a class="btn btn-primary btn-lg det-download" href="${esc(downloadUrl(b, device, SF_FILES))}" target="_blank" rel="noopener noreferrer">${icon('download')}<span>${hasSize ? `Download · ${esc(formatBytes(size))}` : 'Download'}</span></a>
      ${b.filename ? `<p class="det-filename">${icon('file')}<span>${esc(b.filename)}</span></p>` : ''}`,
    hashes,
    links: linksHtml(b),
  };
}

/** "Unified build for beryl, citrine" line, or ''. */
export function unifiedHtml(device) {
  const codes = unifiedCodenames(device);
  if (codes.length < 2) return '';
  return `<p class="det-unified">One build for ${codes.map((c) => `<code>${esc(c)}</code>`).join(', ')}</p>`;
}

export function noBuildsHtml(device) {
  return `<div class="empty">${icon('hourglass')}<p>No builds have been published for this device yet.</p>
    <a class="btn" href="${esc(SF_FILES + encodeURIComponent(device.codename))}" target="_blank" rel="noopener noreferrer">${icon('folder')}<span>Browse SourceForge</span></a></div>`;
}

/** Full details body for a device, showing the first build. */
export function detailsBodyHtml(device, builds, { changelogOpen = false } = {}) {
  if (!builds || !builds.length) return noBuildsHtml(device);
  const parts = buildParts(device, builds[0]);
  const variants =
    builds.length > 1
      ? `<div class="segmented" role="group" aria-label="Build variant">${buildLabels(builds)
          .map((label, i) => `<button type="button" class="variant" data-index="${i}" aria-pressed="${i === 0}">${esc(label)}</button>`)
          .join('')}</div>`
      : '';
  return `
    <div class="det" data-device="${esc(device.key)}">
      ${variants}
      <div class="specs">${parts.specs}</div>
      <div class="det-download-row">${parts.download}</div>
      <div class="panel hashes"${parts.hashes ? '' : ' hidden'}>${parts.hashes}</div>
      <details class="panel det-changelog"${changelogOpen ? ' open' : ''}>
        <summary>${icon('history')}<span>Changelog</span><span class="changelog-state">Loading…</span>${icon('chevronDown', 'chev')}</summary>
        <pre class="changelog-text" tabindex="0"></pre>
      </details>
      <div class="link-groups det-links">${parts.links}</div>
    </div>`;
}

/**
 * Wire up variant switching, copy buttons and the live changelog.
 * `isCurrent()` lets the caller ignore a changelog that arrives after the
 * view has moved on to another device.
 */
export function bindDetails(root, device, builds, { fetchChangelog, isCurrent = () => true }) {
  const det = root.querySelector('.det');
  if (!det) return;

  det.addEventListener('click', async (e) => {
    const v = e.target.closest('.variant');
    if (v) {
      const parts = buildParts(device, builds[Number(v.dataset.index)]);
      det.querySelector('.specs').innerHTML = parts.specs;
      det.querySelector('.det-download-row').innerHTML = parts.download;
      const hashes = det.querySelector('.hashes');
      hashes.innerHTML = parts.hashes;
      hashes.hidden = !parts.hashes;
      det.querySelector('.det-links').innerHTML = parts.links;
      det.querySelectorAll('.variant').forEach((b) => b.setAttribute('aria-pressed', String(b === v)));
      return;
    }
    const btn = e.target.closest('.copy-hash');
    if (!btn) return;
    const code = btn.closest('.hash-row').querySelector('.hash-value');
    try {
      await navigator.clipboard.writeText(code.textContent);
      btn.innerHTML = icon('check');
      btn.classList.add('copied');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
    setTimeout(() => {
      btn.innerHTML = icon('copy');
      btn.classList.remove('copied');
    }, 1500);
  });

  const state = det.querySelector('.changelog-state');
  const pre = det.querySelector('.changelog-text');
  fetchChangelog(device).then(
    (res) => {
      if (!isCurrent()) return;
      if (res) {
        pre.textContent = res.text;
        state.textContent = '';
      } else {
        state.textContent = 'Not available';
        pre.textContent = 'No changelog has been published for this device.';
      }
    },
    () => {
      if (!isCurrent()) return;
      state.textContent = 'Unavailable';
      pre.textContent = 'The changelog could not be loaded.';
    },
  );
}

export function deviceDescription(device) {
  return `AlphaDroid for the ${[device.oem, device.model].filter(Boolean).join(' ')} (${device.codename}), maintained by ${device.maintainer || 'the AlphaDroid team'}. Downloads, build variants, checksums and changelog.`;
}
