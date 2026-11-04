/** Quick-view dialog, opened from a card on the device list. */
import config from '../config.json';
import { resolveDevice } from '../data/devices.js';
import { fetchChangelog, fetchRemoteBuilds, loadDeviceIndex } from '../data/loader.js';
import { esc, setMeta } from '../util/html.js';
import { oemChip } from './deviceCard.js';
import { bindDetails, detailsBodyHtml, deviceDescription, unifiedHtml } from './deviceDetails.js';

const site = config.site || {};

let openFor = null;
let onCloseCb = null;
let returnFocus = null;

function dialogEl() {
  return document.getElementById('device-dialog');
}

function headHtml(device) {
  return `
    <div class="dd-head">
      <div class="dd-media"><img src="${esc(device.image)}" alt="" decoding="async" onerror="this.remove()" /></div>
      <div class="dd-titles">
        <div class="dd-meta">${oemChip(device.oem)}<span class="device-codename">${esc(device.codename)}</span></div>
        <h2 id="device-dialog-title" tabindex="-1">${esc(device.model)}</h2>
        <p class="dd-maintainer"><i aria-hidden="true">person</i> Maintained by <strong>${esc(device.maintainer || 'Unknown')}</strong></p>
        ${unifiedHtml(device)}
        <p class="dd-pagelink"><a href="/devices/${encodeURIComponent(device.key)}" data-full-page><i aria-hidden="true">open_in_full</i><span>Device page</span></a></p>
      </div>
      <button type="button" class="transparent circle dd-close" aria-label="Close"><i>close</i></button>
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
  setMeta(`${device.model} (${device.codename}) | ${site.logo?.alt || 'AlphaDroid'}`, deviceDescription(device));
  dialog.innerHTML = `${headHtml(device)}<div class="dd-body"><div class="dd-loading center-align"><progress class="circle"></progress></div></div>`;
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
