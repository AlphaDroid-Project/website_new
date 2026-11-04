/** Full device page at /devices/<codename> (also generated at build time). */
import config from '../config.json';
import { resolveDevice } from '../data/devices.js';
import { fetchChangelog, fetchRemoteBuilds, loadDeviceIndex } from '../data/loader.js';
import { esc, setMeta } from '../util/html.js';
import { icon } from '../ui/icons.js';
import { brandStyle, oemLabel } from './deviceCard.js';
import { bindDetails, detailsBodyHtml, deviceDescription, unifiedHtml } from './deviceDetails.js';

const site = config.site || {};

export function devicePageTitle(device) {
  return `${device.model} (${device.codename}) | ${site.title || 'AlphaDroid'}`;
}

/** Name, codename and maintainer (shared with the quick-view dialog). */
export function deviceSubHtml(device) {
  return `
    <div class="device-sub">
      <span class="codename">${esc(device.codename)}</span>
      <span>${icon('user')}${esc(device.maintainer || 'Unknown maintainer')}</span>
    </div>
    ${unifiedHtml(device)}`;
}

/** Pure markup for a device page; `builds` may differ from device.builds (remote fallback). */
export function devicePageHtml(device, builds = device.builds) {
  return `
    <section class="container device-page" data-codename="${esc(device.key.toLowerCase())}"${brandStyle(device.oem)}>
      <a class="back-link" href="/devices">${icon('arrowLeft')}<span>All devices</span></a>
      <div class="device-hero">
        <div class="device-stage">
          <img src="${esc(device.image)}" alt="${esc(device.model)}" width="900" height="900" decoding="async" onerror="this.parentElement.classList.add('no-image');this.remove()" />
          ${icon('smartphone', 'media-fallback')}
        </div>
        <div class="device-head">
          ${oemLabel(device.oem)}
          <h1 class="device-name">${esc(device.model)}</h1>
          ${deviceSubHtml(device)}
          ${detailsBodyHtml(device, builds, { changelogOpen: true })}
        </div>
      </div>
    </section>`;
}

function notFoundHtml(codename, loaded) {
  return `
    <section class="container not-found">
      ${icon('searchX', 'big')}
      <h1 class="page-title">Device not found</h1>
      <p>${loaded ? `No supported device has the codename <code>${esc(codename)}</code>.` : 'Device data could not be loaded right now.'}</p>
      <div class="actions"><a class="btn btn-primary" href="/devices">${icon('search')}<span>Browse devices</span></a></div>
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
    setMeta(`Device not found | ${site.title || 'AlphaDroid'}`, null);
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
