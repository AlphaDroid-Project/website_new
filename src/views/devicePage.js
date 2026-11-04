/** Full device page at /devices/<codename> (also generated at build time). */
import config from '../config.json';
import { resolveDevice } from '../data/devices.js';
import { fetchChangelog, fetchRemoteBuilds, loadDeviceIndex } from '../data/loader.js';
import { esc, setMeta } from '../util/html.js';
import { oemChip } from './deviceCard.js';
import { bindDetails, detailsBodyHtml, deviceDescription, unifiedHtml } from './deviceDetails.js';

const site = config.site || {};

export function devicePageTitle(device) {
  return `${device.model} (${device.codename}) | ${site.logo?.alt || 'AlphaDroid'}`;
}

/** Pure markup for a device page; `builds` may differ from device.builds (remote fallback). */
export function devicePageHtml(device, builds = device.builds) {
  return `
    <section class="section device-page" data-codename="${esc(device.key.toLowerCase())}">
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="/devices"><i aria-hidden="true">arrow_back</i><span>All devices</span></a>
      </nav>
      <div class="device-page-grid">
        <div class="device-page-media">
          <img src="${esc(device.image)}" alt="${esc(device.model)}" width="900" height="900" decoding="async" onerror="this.parentElement.classList.add('no-image');this.remove()" />
          <i class="device-fallback" aria-hidden="true">smartphone</i>
        </div>
        <div class="device-page-main">
          <div class="dd-meta">${oemChip(device.oem)}<span class="device-codename">${esc(device.codename)}</span></div>
          <h1 class="page-title device-page-title">${esc(device.model)}</h1>
          <p class="dd-maintainer"><i aria-hidden="true">person</i> Maintained by <strong>${esc(device.maintainer || 'Unknown')}</strong></p>
          ${unifiedHtml(device)}
          <div class="device-page-details">${detailsBodyHtml(device, builds, { changelogOpen: true })}</div>
        </div>
      </div>
    </section>`;
}

function notFoundHtml(codename, loaded) {
  return `
    <section class="section center-align not-found">
      <i class="extra" aria-hidden="true">search_off</i>
      <h1 class="page-title">Device not found</h1>
      <p>${loaded ? `There is no supported device with the codename <code>${esc(codename)}</code>.` : 'Device data could not be loaded right now.'}</p>
      <nav class="center-align wrap"><a class="button round" href="/devices"><i>devices</i><span>Browse all devices</span></a></nav>
    </section>`;
}

let current = null;

export async function renderDevicePage(app, codename) {
  const token = (current = {});
  let index = null;
  try {
    index = await loadDeviceIndex();
  } catch (err) {
    console.error(err);
  }
  if (current !== token) return;
  const device = index && resolveDevice(index, codename);
  if (!device) {
    setMeta('Device not found | AlphaDroid', null);
    app.innerHTML = notFoundHtml(codename, Boolean(index));
    return;
  }

  // Alias or different capitalisation: show the canonical URL.
  if (decodeURIComponent(location.pathname) !== `/devices/${device.key}`) {
    history.replaceState(history.state, '', `/devices/${encodeURIComponent(device.key)}${location.search}`);
  }
  setMeta(devicePageTitle(device), deviceDescription(device));

  let builds = device.builds;
  if (!builds.length) {
    app.innerHTML = devicePageHtml(device, []);
    builds = (await fetchRemoteBuilds(device)).builds;
    if (current !== token) return;
  }
  app.innerHTML = devicePageHtml(device, builds);
  bindDetails(app, device, builds, { fetchChangelog, isCurrent: () => current === token });
}

/** Called when leaving the page so late changelog responses are ignored. */
export function leaveDevicePage() {
  current = null;
}
