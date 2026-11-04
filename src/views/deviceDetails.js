/**
 * Device details shared by the full device page, the quick-view dialog and
 * the build-time page generator. The *Html functions are pure strings (no
 * DOM) so scripts/prerender.mjs can run them in Node; bindDetails() adds the
 * interactive parts in the browser.
 */
import config from '../config.json';
import {
  buildDate,
  buildSize,
  buildVersion,
  downloadUrl,
  formatBytes,
  linkGroups,
  unifiedCodenames,
  variantLabel,
} from '../data/devices.js';
import { esc, safeUrl } from '../util/html.js';

export const SF_FILES = (config.social?.sourceforge || 'https://sourceforge.net/projects/alphadroid-project/').replace(/\/?$/, '/files/');

function fact(icon, label, value, cls) {
  return `<div class="fact"><i aria-hidden="true">${icon}</i><div><div class="fact-label">${label}</div><div class="fact-value ${cls}">${esc(value)}</div></div></div>`;
}

function hashRow(label, value) {
  if (!value) return '';
  return `
    <div class="hash-row">
      <span class="hash-label">${label}</span>
      <code class="hash-value">${esc(value)}</code>
      <button type="button" class="transparent circle small copy-hash" aria-label="Copy ${label}"><i>content_copy</i></button>
    </div>`;
}

function linksHtml(build) {
  return linkGroups(build)
    .map(
      (g) => `
      <div class="link-group">
        <div class="fact-label">${esc(g.name)}</div>
        <nav class="wrap">${g.items
          .map((i) => `<a class="chip" href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer"><span>${esc(i.label)}</span><i class="small">open_in_new</i></a>`)
          .join('')}</nav>
      </div>`,
    )
    .join('');
}

/** The parts of the details that change with the selected build variant. */
export function buildParts(device, build) {
  const b = build || {};
  const size = buildSize(b);
  const hasSize = size !== '' && size != null;
  return {
    summary: `
      <div class="det-facts">
        ${fact('update', 'Released', buildDate(b, device), 'det-date')}
        ${fact('tag', 'Version', buildVersion(b), 'det-version')}
        ${fact('storage', 'Size', formatBytes(size), 'det-size')}
      </div>
      ${b.filename ? `<p class="det-filename"><i aria-hidden="true">description</i><code>${esc(b.filename)}</code></p>` : ''}
      <div class="det-hashes">${hashRow('SHA-256', b.sha256)}${hashRow('MD5', b.md5)}</div>`,
    links: linksHtml(b),
    actions: `<a class="button round large primary det-download" href="${esc(downloadUrl(b, device, SF_FILES))}" target="_blank" rel="noopener noreferrer"><i>download</i><span>${hasSize ? `Download (${esc(formatBytes(size))})` : 'Download'}</span></a>`,
  };
}

/** "Unified build for beryl, citrine" line, or ''. */
export function unifiedHtml(device) {
  const codes = unifiedCodenames(device);
  if (codes.length < 2) return '';
  return `<p class="det-unified"><i aria-hidden="true">merge</i> Unified build for ${codes.map((c) => `<code>${esc(c)}</code>`).join(', ')}</p>`;
}

export function noBuildsHtml(device) {
  return `<div class="center-align empty-state"><i class="extra">hourglass_empty</i><p>No builds have been published for this device yet.</p>
    <a class="button border round" href="${esc(SF_FILES + encodeURIComponent(device.codename))}" target="_blank" rel="noopener noreferrer"><i>folder_open</i><span>Browse SourceForge</span></a></div>`;
}

/** Full details body for a device, showing the first build. */
export function detailsBodyHtml(device, builds, { changelogOpen = false } = {}) {
  if (!builds || !builds.length) return noBuildsHtml(device);
  const parts = buildParts(device, builds[0]);
  const variants =
    builds.length > 1
      ? `<div class="det-variants"><div class="fact-label">Build variant</div><nav class="wrap" role="group" aria-label="Build variant">${builds
          .map((b, i) => `<button type="button" class="chip variant" data-index="${i}" aria-pressed="${i === 0}">${esc(variantLabel(b, i))}</button>`)
          .join('')}</nav></div>`
      : '';
  return `
    <div class="det" data-device="${esc(device.key)}">
      ${variants}
      <div class="det-summary">${parts.summary}</div>
      <details class="det-changelog"${changelogOpen ? ' open' : ''}>
        <summary><i aria-hidden="true">history</i><span>Changelog</span><span class="changelog-state">Loading…</span></summary>
        <pre class="changelog-text" tabindex="0"></pre>
      </details>
      <div class="det-links">${parts.links}</div>
      <nav class="det-actions right-align">${parts.actions}</nav>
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
      det.querySelector('.det-summary').innerHTML = parts.summary;
      det.querySelector('.det-links').innerHTML = parts.links;
      det.querySelector('.det-actions').innerHTML = parts.actions;
      det.querySelectorAll('.variant').forEach((b) => b.setAttribute('aria-pressed', String(b === v)));
      return;
    }
    const btn = e.target.closest('.copy-hash');
    if (!btn) return;
    const code = btn.closest('.hash-row').querySelector('.hash-value');
    try {
      await navigator.clipboard.writeText(code.textContent);
      btn.querySelector('i').textContent = 'check';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
    setTimeout(() => (btn.querySelector('i').textContent = 'content_copy'), 1500);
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
      pre.textContent = 'The changelog service could not be reached.';
    },
  );
}

export function deviceDescription(device) {
  return `Download AlphaDroid for the ${[device.oem, device.model].filter(Boolean).join(' ')} (${device.codename}), maintained by ${device.maintainer || 'the AlphaDroid team'}. Build variants, checksums and changelog.`;
}
