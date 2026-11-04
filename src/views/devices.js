import config from '../config.json';
import { filterDevices } from '../data/devices.js';
import { loadDeviceIndex } from '../data/loader.js';
import { esc, setMeta } from '../util/html.js';
import { deviceCard } from './deviceCard.js';

const text = config.content?.devices || {};
const site = config.site || {};
const DEBOUNCE = Number(config.ui?.animations?.searchDebounce) || 250;

let mounted = null; // { root, index }

/** Search text and OEM filter are mirrored into ?q= and ?oem= so filtered views can be shared. */
function readParams() {
  const p = new URLSearchParams(location.search);
  return { q: p.get('q') || '', oem: p.get('oem') || '' };
}

function writeParams(q, oem) {
  const p = new URLSearchParams(location.search);
  q ? p.set('q', q) : p.delete('q');
  oem ? p.set('oem', oem) : p.delete('oem');
  const qs = p.toString();
  history.replaceState(history.state, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
}

export function isDevicesMounted(app) {
  return mounted && mounted.root.isConnected && app.contains(mounted.root);
}

export async function renderDevices(app) {
  if (isDevicesMounted(app)) return mounted.index;

  setMeta(`Devices | ${site.logo?.alt || 'AlphaDroid'}`, 'Officially supported AlphaDroid devices, with downloads, build variants and changelogs.');
  app.innerHTML = `
    <section class="section devices-page">
      <h1 class="page-title center-align">${esc(text.title || 'Devices')}</h1>
      <p class="center-align section-lead">${esc(text.subtitle || '')}</p>
      <div class="search-wrap">
        <div class="field large prefix suffix round fill search-field">
          <i class="front" aria-hidden="true">search</i>
          <input id="device-search" type="search" autocomplete="off" spellcheck="false"
            placeholder="${esc(text.searchPlaceholder || 'Search devices')}" aria-label="Search devices" />
          <button type="button" class="transparent circle clear-search" aria-label="Clear search" hidden><i>close</i></button>
        </div>
      </div>
      <nav class="oem-filter center-align wrap" aria-label="Filter by manufacturer"></nav>
      <p class="result-count center-align" role="status" aria-live="polite"></p>
      <div class="grid medium-space devices-grid" aria-busy="true">
        <div class="s12 center-align"><progress class="circle"></progress></div>
      </div>
      <p class="data-stamp center-align"></p>
    </section>`;

  const root = app.querySelector('.devices-page');
  mounted = { root, index: null };
  const grid = root.querySelector('.devices-grid');

  let index;
  try {
    index = await loadDeviceIndex();
  } catch (err) {
    console.error(err);
    grid.setAttribute('aria-busy', 'false');
    grid.innerHTML = `<div class="s12 center-align error-text"><h2>Failed to load devices</h2><p>Please try again in a moment.</p><button class="button border round retry" type="button"><i>refresh</i><span>Retry</span></button></div>`;
    grid.querySelector('.retry').addEventListener('click', () => {
      mounted = null;
      renderDevices(app);
    });
    return null;
  }
  if (!root.isConnected) return index;
  mounted.index = index;

  grid.innerHTML = index.devices.map(deviceCard).join('');
  grid.setAttribute('aria-busy', 'false');
  const cards = new Map([...grid.querySelectorAll('.device-card')].map((c) => [c.dataset.codename, c]));

  if (index.metadata?.fetchedAt) {
    const t = new Date(index.metadata.fetchedAt);
    if (!Number.isNaN(t.getTime())) {
      root.querySelector('.data-stamp').innerHTML = `Build data synced from the <a href="https://github.com/AlphaDroid-devices/OTA" target="_blank" rel="noopener noreferrer">OTA repository</a> on <time datetime="${esc(t.toISOString())}">${esc(t.toUTCString().replace(' GMT', ' UTC'))}</time>.`;
    }
  }

  const input = root.querySelector('#device-search');
  const clear = root.querySelector('.clear-search');
  const chipsNav = root.querySelector('.oem-filter');
  const count = root.querySelector('.result-count');
  let { q, oem } = readParams();
  if (oem && !index.oems.some((o) => o.toLowerCase() === oem.toLowerCase())) oem = '';
  input.value = q;

  const chip = (label, value) =>
    `<button type="button" class="chip oem-option" data-oem="${esc(value)}" aria-pressed="false">${esc(label)}</button>`;
  chipsNav.innerHTML = chip('All', '') + index.oems.map((o) => chip(o, o)).join('');

  const apply = () => {
    const visible = new Set(filterDevices(index.devices, q, oem).map((d) => d.key.toLowerCase()));
    cards.forEach((c, key) => (c.hidden = !visible.has(key)));
    chipsNav.querySelectorAll('.oem-option').forEach((b) => {
      const on = b.dataset.oem.toLowerCase() === oem.toLowerCase();
      b.setAttribute('aria-pressed', String(on));
    });
    clear.hidden = !q;
    const n = visible.size;
    count.textContent = q || oem ? `${n} of ${index.devices.length} devices` : `${index.devices.length} devices`;
    let empty = grid.querySelector('.empty-state');
    if (!n && !empty) {
      grid.insertAdjacentHTML('beforeend', `<div class="s12 center-align empty-state"><i class="extra">search_off</i><p>No devices match your search.</p></div>`);
    } else if (n && empty) empty.remove();
    writeParams(q, oem);
  };

  let timer = 0;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      q = input.value.trim();
      apply();
    }, DEBOUNCE);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(timer);
      q = input.value.trim();
      apply();
    } else if (e.key === 'Escape' && input.value) {
      e.preventDefault();
      clearTimeout(timer);
      input.value = q = '';
      apply();
    }
  });
  clear.addEventListener('click', () => {
    input.value = q = '';
    apply();
    input.focus();
  });
  chipsNav.addEventListener('click', (e) => {
    const b = e.target.closest('.oem-option');
    if (!b) return;
    oem = b.dataset.oem.toLowerCase() === oem.toLowerCase() ? '' : b.dataset.oem;
    apply();
  });

  apply();
  return index;
}
