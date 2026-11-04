import config from '../config.json';
import { projectFacts } from '../data/devices.js';
import { loadDeviceIndex } from '../data/loader.js';
import { esc, safeUrl, setMeta } from '../util/html.js';
import { icon } from '../ui/icons.js';
import { logoMark } from '../ui/logo.js';
import { deviceTile } from './deviceCard.js';

const site = config.site || {};
const project = config.project || {};
const LIMIT = Number(config.ui?.deviceLimits?.homePreview) || 9;

/** Facts line: only plain information (version, platform, base, counts). */
function factsHtml(facts) {
  const items = [
    facts?.version ? `<strong>v${esc(facts.version)}</strong>` : '',
    project.android ? `Android <strong>${esc(project.android)}</strong>` : '',
    project.base ? esc(project.base) : '',
    facts ? `<strong>${facts.deviceCount}</strong> devices` : '',
    facts ? `<strong>${facts.maintainerCount}</strong> maintainers` : '',
  ].filter(Boolean);
  return items.map((i) => `<li>${i}</li>`).join('');
}

export async function renderHome(app) {
  setMeta(site.title || 'AlphaDroid', site.description);
  app.innerHTML = `
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-glow" aria-hidden="true"></div>
      <div class="container">
        ${logoMark('hero-logo')}
        <h1 class="hero-title" id="hero-title">AlphaDroid</h1>
        <ul class="hero-facts" aria-label="Project facts">${factsHtml(null)}</ul>
        <div class="hero-actions">
          <a class="btn btn-primary btn-lg" href="/devices">${icon('search')}<span>Find your device</span></a>
          <a class="btn btn-lg" href="${esc(safeUrl(config.social?.telegram?.chat))}" target="_blank" rel="noopener noreferrer">${icon('send')}<span>Telegram</span></a>
        </div>
      </div>
    </section>
    <section class="container latest" id="latest" aria-labelledby="latest-title">
      <div class="section-head">
        <h2 class="section-title" id="latest-title">${esc(config.content?.latest?.title || 'Latest builds')}</h2>
        <a class="link-arrow" href="/devices"><span>All devices</span>${icon('arrowRight')}</a>
      </div>
      <div class="tile-grid feed" aria-busy="true"><div class="loading"><span class="spinner"></span></div></div>
    </section>`;

  const grid = app.querySelector('.latest .tile-grid');
  try {
    const index = await loadDeviceIndex();
    if (!grid.isConnected) return;
    app.querySelector('.hero-facts').innerHTML = factsHtml(projectFacts(index));
    grid.innerHTML = index.devices.slice(0, LIMIT).map((d) => deviceTile(d, { variants: true })).join('');
    grid.querySelectorAll('.device-tile').forEach((t, i) => {
      t.classList.add('reveal');
      t.style.animationDelay = `${Math.min(i, 8) * 45}ms`;
    });
  } catch (err) {
    console.error(err);
    grid.innerHTML = `<div class="empty">${icon('refresh')}<p>Couldn't load the latest builds.</p><a class="btn" href="/devices">Open the device list</a></div>`;
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}
