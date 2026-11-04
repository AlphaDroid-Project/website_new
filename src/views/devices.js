import config from '../config.json';
import { filterDevices } from '../data/devices.js';
import { loadDeviceIndex } from '../data/loader.js';
import { esc, setMeta } from '../util/html.js';
import { icon } from '../ui/icons.js';
import { deviceTile } from './deviceCard.js';

const text = config.content?.devices || {};
const site = config.site || {};
const DEBOUNCE = Number(config.ui?.searchDebounce) || 200;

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

// "/" focuses the search field (unless typing somewhere else).
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  if (t.closest && t.closest('input, textarea, [contenteditable], dialog[open]')) return;
  const input = document.getElementById('device-search');
  if (input) {
    e.preventDefault();
    input.focus();
    input.select();
  }
});

export async function renderDevices(app) {
  if (isDevicesMounted(app)) return mounted.index;

  setMeta(`Devices | ${site.title || 'AlphaDroid'}`, 'Every device AlphaDroid supports, with downloads, build variants, checksums and changelogs.');
  app.innerHTML = `
    <section class="container devices-page">
      <header class="page-head">
        <h1 class="page-title">${esc(text.title || 'Devices')} <span class="count"></span></h1>
      </header>
      <div class="toolbar">
        <label class="search">
          ${icon('search')}
          <input id="device-search" type="search" autocomplete="off" spellcheck="false"
            placeholder="${esc(text.searchPlaceholder || 'Search devices')}" aria-label="Search devices" />
          <button type="button" class="btn btn-icon clear-search" aria-label="Clear search" hidden>${icon('x')}</button>
          <span class="kbd" aria-hidden="true">/</span>
        </label>
        <nav class="filters" aria-label="Filter by manufacturer"></nav>
      </div>
      <p class="result-line" role="status" aria-live="polite"></p>
      <div class="tile-grid compact" aria-busy="true"><div class="loading"><span class="spinner"></span></div></div>
      <p class="data-stamp"></p>
    </section>`;

  const root = app.querySelector('.devices-page');
  mounted = { root, index: null };
  const grid = root.querySelector('.tile-grid');

  let index;
  try {
    index = await loadDeviceIndex();
  } catch (err) {
    console.error(err);
    grid.setAttribute('aria-busy', 'false');
    grid.innerHTML = `<div class="empty">${icon('refresh')}<p>Couldn't load the device list.</p><button class="btn retry" type="button">${icon('refresh')}<span>Retry</span></button></div>`;
    grid.querySelector('.retry').addEventListener('click', () => {
      mounted = null;
      renderDevices(app);
    });
    return null;
  }
  if (!root.isConnected) return index;
  mounted.index = index;

  root.querySelector('.count').textContent = String(index.devices.length);
  grid.innerHTML = index.devices.map((d) => deviceTile(d)).join('');
  grid.setAttribute('aria-busy', 'false');
  const tiles = new Map([...grid.querySelectorAll('.device-tile')].map((c) => [c.dataset.codename, c]));

  if (index.metadata?.fetchedAt) {
    const t = new Date(index.metadata.fetchedAt);
    if (!Number.isNaN(t.getTime())) {
      root.querySelector('.data-stamp').innerHTML = `Build data from <a href="https://github.com/AlphaDroid-devices/OTA" target="_blank" rel="noopener noreferrer">AlphaDroid-devices/OTA</a>, synced <time datetime="${esc(t.toISOString())}">${esc(t.toISOString().replace('T', ' ').slice(0, 16))} UTC</time>.`;
    }
  }

  const input = root.querySelector('#device-search');
  const clear = root.querySelector('.clear-search');
  const filters = root.querySelector('.filters');
  const result = root.querySelector('.result-line');
  let { q, oem } = readParams();
  if (oem && !index.oems.some((o) => o.toLowerCase() === oem.toLowerCase())) oem = '';
  input.value = q;

  const pill = (label, value) => `<button type="button" class="pill oem-option" data-oem="${esc(value)}" aria-pressed="false">${esc(label)}</button>`;
  filters.innerHTML = pill('All', '') + index.oems.map((o) => pill(o, o)).join('');

  const apply = () => {
    const visible = new Set(filterDevices(index.devices, q, oem).map((d) => d.key.toLowerCase()));
    tiles.forEach((t, key) => (t.hidden = !visible.has(key)));
    filters.querySelectorAll('.oem-option').forEach((b) => {
      const on = b.dataset.oem.toLowerCase() === oem.toLowerCase();
      b.setAttribute('aria-pressed', String(on));
      // Keep the active filter visible in the horizontally scrolling row.
      if (on && b.offsetParent) filters.scrollLeft = Math.max(0, b.offsetLeft - filters.offsetLeft - 16);
    });
    clear.hidden = !q;
    const n = visible.size;
    result.textContent = q || oem ? `${n} of ${index.devices.length} devices` : `${index.devices.length} devices`;
    const empty = grid.querySelector('.empty');
    if (!n && !empty) {
      grid.insertAdjacentHTML('beforeend', `<div class="empty">${icon('searchX')}<p>No devices match “${esc(q || oem)}”.</p></div>`);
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
  clear.addEventListener('click', (e) => {
    e.preventDefault();
    input.value = q = '';
    apply();
    input.focus();
  });
  filters.addEventListener('click', (e) => {
    const b = e.target.closest('.oem-option');
    if (!b) return;
    oem = b.dataset.oem.toLowerCase() === oem.toLowerCase() ? '' : b.dataset.oem;
    apply();
  });

  apply();
  return index;
}
