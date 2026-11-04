import config from '../config.json';
import {
  buildDate,
  buildSize,
  buildVersion,
  downloadUrl,
  formatBytes,
  linkGroups,
  resolveDevice,
  unifiedCodenames,
  variantLabel,
} from '../data/devices.js';
import { fetchChangelog, fetchRemoteBuilds, loadDeviceIndex } from '../data/loader.js';
import { esc, safeUrl, setMeta } from '../util/html.js';
import { oemChip } from './deviceCard.js';

const site = config.site || {};
const sfBase = (config.social?.sourceforge || 'https://sourceforge.net/projects/alphadroid-project/').replace(/\/?$/, '/files/');

let openFor = null;
let onCloseCb = null;
let returnFocus = null;

function dialogEl() {
  return document.getElementById('device-dialog');
}

function fact(icon, label, value, id) {
  return `<div class="fact"><i aria-hidden="true">${icon}</i><div><div class="fact-label">${label}</div><div class="fact-value"${id ? ` id="${id}"` : ''}>${value}</div></div></div>`;
}

function hashRow(label, value, id) {
  if (!value) return '';
  return `
    <div class="hash-row">
      <span class="hash-label">${label}</span>
      <code class="hash-value" id="${id}">${esc(value)}</code>
      <button type="button" class="transparent circle small copy-hash" data-copy="${id}" aria-label="Copy ${label}"><i>content_copy</i></button>
    </div>`;
}

function linksHtml(build) {
  const groups = linkGroups(build);
  if (!groups.length) return '';
  return groups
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

function renderBuild(dialog, device, builds, i) {
  const b = builds[i] || {};
  const size = buildSize(b);
  dialog.querySelector('#dd-latest').textContent = buildDate(b, device);
  dialog.querySelector('#dd-version').textContent = buildVersion(b);
  dialog.querySelector('#dd-size').textContent = formatBytes(size);
  dialog.querySelector('#dd-filename').textContent = b.filename || '';
  dialog.querySelector('.dd-hashes').innerHTML = hashRow('SHA-256', b.sha256, 'dd-sha256') + hashRow('MD5', b.md5, 'dd-md5');
  dialog.querySelector('.dd-links').innerHTML = linksHtml(b);
  const dl = dialog.querySelector('.dd-download');
  dl.href = downloadUrl(b, device, sfBase);
  dl.querySelector('span').textContent = size !== '' && size != null ? `Download (${formatBytes(size)})` : 'Download';
  dialog.querySelectorAll('.variant').forEach((v, j) => {
    v.setAttribute('aria-pressed', String(i === j));
  });
}

function renderShell(dialog, device) {
  const codes = unifiedCodenames(device);
  dialog.innerHTML = `
    <div class="dd-head">
      <div class="dd-media"><img src="${esc(device.image)}" alt="" decoding="async" onerror="this.remove()" /></div>
      <div class="dd-titles">
        <div class="dd-meta">${oemChip(device.oem)}<span class="device-codename">${esc(device.codename)}</span></div>
        <h2 id="device-dialog-title" tabindex="-1">${esc(device.model)}</h2>
        <p class="dd-maintainer"><i aria-hidden="true">person</i> Maintained by <strong>${esc(device.maintainer || 'Unknown')}</strong></p>
      </div>
      <button type="button" class="transparent circle dd-close" aria-label="Close"><i>close</i></button>
    </div>
    <div class="dd-body">
      <div class="dd-loading center-align"><progress class="circle"></progress></div>
    </div>`;
  if (codes.length > 1) {
    dialog.querySelector('.dd-titles').insertAdjacentHTML(
      'beforeend',
      `<p class="dd-unified"><i aria-hidden="true">merge</i> Unified build for ${codes.map((c) => `<code>${esc(c)}</code>`).join(', ')}</p>`,
    );
  }
}

function renderBody(dialog, device, builds) {
  const body = dialog.querySelector('.dd-body');
  if (!builds.length) {
    body.innerHTML = `<div class="center-align empty-state"><i class="extra">hourglass_empty</i><p>No builds have been published for this device yet.</p>
      <a class="button border round" href="${esc(sfBase + encodeURIComponent(device.codename))}" target="_blank" rel="noopener noreferrer"><i>folder_open</i><span>Browse SourceForge</span></a></div>`;
    return;
  }
  body.innerHTML = `
    ${builds.length > 1 ? `<div class="dd-variants"><div class="fact-label" id="dd-variants-label">Build variant</div><nav class="wrap" role="group" aria-labelledby="dd-variants-label">${builds
      .map((b, i) => `<button type="button" class="chip variant" data-index="${i}" aria-pressed="false">${esc(variantLabel(b, i))}</button>`)
      .join('')}</nav></div>` : ''}
    <div class="dd-facts">
      ${fact('update', 'Released', '', 'dd-latest')}
      ${fact('tag', 'Version', '', 'dd-version')}
      ${fact('storage', 'Size', '', 'dd-size')}
    </div>
    <p class="dd-filename-wrap"><i aria-hidden="true">description</i><code id="dd-filename"></code></p>
    <div class="dd-hashes"></div>
    <details class="dd-changelog">
      <summary><i aria-hidden="true">history</i><span>Changelog</span><span class="changelog-state">Loading…</span></summary>
      <pre class="changelog-text" tabindex="0"></pre>
    </details>
    <div class="dd-links"></div>
    <nav class="dd-actions right-align">
      <a class="button round large primary dd-download" href="#" target="_blank" rel="noopener noreferrer"><i>download</i><span>Download</span></a>
    </nav>`;

  body.querySelector('.dd-variants')?.addEventListener('click', (e) => {
    const v = e.target.closest('.variant');
    if (v) renderBuild(dialog, device, builds, Number(v.dataset.index));
  });
  body.addEventListener('click', async (e) => {
    const btn = e.target.closest('.copy-hash');
    if (!btn) return;
    const value = dialog.querySelector(`#${btn.dataset.copy}`)?.textContent || '';
    try {
      await navigator.clipboard.writeText(value);
      btn.querySelector('i').textContent = 'check';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(dialog.querySelector(`#${btn.dataset.copy}`));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
    setTimeout(() => (btn.querySelector('i').textContent = 'content_copy'), 1500);
  });
  renderBuild(dialog, device, builds, 0);

  const state = body.querySelector('.changelog-state');
  const pre = body.querySelector('.changelog-text');
  fetchChangelog(device).then(
    (res) => {
      if (openFor !== device.key) return;
      if (res) {
        pre.textContent = res.text;
        state.textContent = '';
      } else {
        state.textContent = 'Not available';
        pre.textContent = 'No changelog has been published for this device.';
      }
    },
    () => {
      if (openFor !== device.key) return;
      state.textContent = 'Unavailable';
      pre.textContent = 'The changelog service could not be reached.';
    },
  );
}

function closeDialog() {
  const dialog = dialogEl();
  if (dialog.open) dialog.close();
}

/** Open (or update) the dialog for a codename; onClose runs when the user dismisses it. */
export async function openDeviceDialog(codename, { onClose } = {}) {
  const dialog = dialogEl();
  onCloseCb = onClose;
  if (!dialog.dataset.bound) {
    dialog.dataset.bound = '1';
    dialog.addEventListener('close', () => {
      const cb = onCloseCb;
      openFor = null;
      onCloseCb = null;
      document.documentElement.classList.remove('dialog-open');
      if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
      if (cb) cb();
    });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target.closest('.dd-close')) closeDialog();
    });
  }

  let index;
  try {
    index = await loadDeviceIndex();
  } catch {
    index = null;
  }
  const device = index && resolveDevice(index, codename);
  if (!dialog.open) {
    returnFocus = document.activeElement;
    dialog.showModal();
    document.documentElement.classList.add('dialog-open');
  }

  if (!device) {
    openFor = '__missing__';
    setMeta(`Device not found | AlphaDroid`, null);
    dialog.innerHTML = `
      <div class="dd-head"><div class="dd-titles"><h2 id="device-dialog-title">Device not found</h2></div>
      <button type="button" class="transparent circle dd-close" aria-label="Close"><i>close</i></button></div>
      <div class="dd-body center-align empty-state"><i class="extra">search_off</i>
      <p>${index ? `There is no supported device with the codename <code>${esc(codename)}</code>.` : 'Device data could not be loaded.'}</p>
      <a class="button border round" href="/devices"><i>devices</i><span>Browse all devices</span></a></div>`;
    dialog.querySelector('.dd-close').focus();
    return;
  }

  if (openFor === device.key) return;
  openFor = device.key;
  setMeta(`${device.model} (${device.codename}) | ${site.logo?.alt || 'AlphaDroid'}`, `Download AlphaDroid for the ${device.oem} ${device.model} (${device.codename}), maintained by ${device.maintainer || 'the AlphaDroid team'}.`);
  renderShell(dialog, device);
  dialog.querySelector('#device-dialog-title').focus();

  let builds = device.builds;
  if (!builds.length) {
    const remote = await fetchRemoteBuilds(device);
    if (openFor !== device.key) return;
    builds = remote.builds;
  }
  renderBody(dialog, device, builds);
}

export function closeDeviceDialog() {
  onCloseCb = null;
  closeDialog();
}

export function dialogOpenFor() {
  return openFor;
}
