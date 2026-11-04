/** Quick-view dialog, opened from a tile on the device list. */
import config from '../config.json';
import { resolveDevice } from '../data/devices.js';
import { fetchChangelog, fetchRemoteBuilds, loadDeviceIndex } from '../data/loader.js';
import { esc, setMeta } from '../util/html.js';
import { icon } from '../ui/icons.js';
import { brandStyle, oemLabel } from './deviceCard.js';
import { bindDetails, detailsBodyHtml, deviceDescription } from './deviceDetails.js';
import { devicePageTitle, deviceSubHtml } from './devicePage.js';

const site = config.site || {};

let openFor = null;
let onCloseCb = null;
let returnFocus = null;

function dialogEl() {
  return document.getElementById('device-dialog');
}

const closeBtn = () => `<button type="button" class="btn btn-icon dd-close" aria-label="Close">${icon('x')}</button>`;

function headHtml(device) {
  return `
    <div class="dd-head">
      <div class="dd-media"><img src="${esc(device.image)}" alt="" decoding="async" onerror="this.remove()" /></div>
      <div class="dd-titles">
        ${oemLabel(device.oem)}
        <h2 id="device-dialog-title" tabindex="-1">${esc(device.model)}</h2>
        ${deviceSubHtml(device)}
        <a class="dd-pagelink" href="/devices/${encodeURIComponent(device.key)}" data-full-page>${icon('expand')}<span>Open device page</span></a>
      </div>
      ${closeBtn()}
    </div>`;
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
      dialog.replaceChildren();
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
    dialog.removeAttribute('style');
    setMeta(`Device not found | ${site.title || 'AlphaDroid'}`, null);
    dialog.innerHTML = `
      <div class="dd-head"><div></div><div class="dd-titles"><h2 id="device-dialog-title">Device not found</h2></div>${closeBtn()}</div>
      <div class="dd-body"><div class="empty">${icon('searchX')}
      <p>${index ? `No supported device has the codename <code>${esc(codename)}</code>.` : 'Device data could not be loaded.'}</p>
      <a class="btn" href="/devices">Browse devices</a></div></div>`;
    dialog.querySelector('.dd-close').focus();
    return;
  }

  if (openFor === device.key) return;
  openFor = device.key;
  setMeta(devicePageTitle(device), deviceDescription(device));
  const style = brandStyle(device.oem).match(/--brand:[^"]+/);
  if (style) dialog.setAttribute('style', style[0]);
  else dialog.removeAttribute('style');
  dialog.innerHTML = `${headHtml(device)}<div class="dd-body"><div class="loading"><span class="spinner"></span></div></div>`;
  dialog.querySelector('#device-dialog-title').focus();

  let builds = device.builds;
  if (!builds.length) {
    builds = (await fetchRemoteBuilds(device)).builds;
    if (openFor !== device.key) return;
  }
  const body = dialog.querySelector('.dd-body');
  body.innerHTML = detailsBodyHtml(device, builds);
  const key = device.key;
  bindDetails(body, device, builds, { fetchChangelog, isCurrent: () => openFor === key });
}

export function closeDeviceDialog() {
  onCloseCb = null;
  closeDialog();
}

export function dialogOpenFor() {
  return openFor;
}
