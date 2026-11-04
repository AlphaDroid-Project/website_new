import config from '../config.json';
import { esc, safeUrl } from '../util/html.js';
import { MODE_ICON, currentMode, cycleMode } from '../theme.js';

const nav = config.navigation || {};
const menu = Array.isArray(nav.menu) ? nav.menu : [];
const fab = nav.fab || {};
const social = config.social || {};
const footer = config.footer || {};

const LOGO_SVG = `<svg class="logo-mark" width="28" height="28" viewBox="0 0 69 70" aria-hidden="true" focusable="false"><path fill="currentColor" d="M25.5508 1.07617C29.3887 -1.13945 34.2959 0.175799 36.5117 4.01367L67.6592 57.9609C69.8747 61.7988 68.5593 66.707 64.7217 68.9229C60.8839 71.1384 55.9766 69.823 53.7607 65.9854L29.5723 24.0908L14.9746 49.375C12.7589 53.2128 7.85155 54.5279 4.01367 52.3125C0.175837 50.0967 -1.13936 45.1895 1.07617 41.3516L22.3633 4.48047C23.0406 3.10165 24.1205 1.90197 25.5508 1.07617ZM28.875 0.709961C28.1907 0.70788 27.5022 0.774053 26.8213 0.916016L37.0762 18.6768C39.0455 22.0873 43.2639 23.3899 46.7764 21.793L45.8291 20.1523C43.223 21.2365 40.1543 20.2461 38.7051 17.7363L28.875 0.709961Z"/></svg>`;

const navLinks = () =>
  menu
    .map(
      (m) => `<a href="${esc(safeUrl(m.route))}" data-route="${esc(m.route)}"><i>${esc(m.icon)}</i><span>${esc(m.label)}</span></a>`,
    )
    .join('');

export function renderShell(root) {
  // BeerCSS positions nav.left / nav.bottom / header.fixed only as direct
  // children of <body>, so the placeholder is replaced by the elements.
  const t = document.createElement('template');
  t.innerHTML = `
    <nav class="left m l rail" aria-label="Main">
      <header>
        <a href="/" class="rail-logo" aria-label="AlphaDroid home">${LOGO_SVG}</a>
        ${fab.enabled !== false ? `<a class="button extend square round primary rail-download" href="${esc(safeUrl(fab.route || '/devices'))}"><i>${esc(fab.icon || 'download')}</i><span>${esc(fab.label || 'Download')}</span></a>` : ''}
      </header>
      ${navLinks()}
    </nav>
    <nav class="bottom s bottom-bar" aria-label="Main">${navLinks()}</nav>
    <header class="top-bar">
      <nav>
        <a href="/" class="brand" aria-label="AlphaDroid home">${LOGO_SVG}<span class="brand-name">AlphaDroid</span></a>
        <div class="max"></div>
        <a class="button circle transparent" href="${esc(safeUrl(social.github))}" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><i>code</i></a>
        <a class="button circle transparent" href="${esc(safeUrl(social.telegram?.chat))}" target="_blank" rel="noopener noreferrer" aria-label="Telegram chat"><i>forum</i></a>
        <button class="circle transparent theme-toggle" type="button"><i>${MODE_ICON[currentMode()]}</i></button>
      </nav>
    </header>
    ${fab.enabled !== false ? `<a class="button extend round primary fab-download s" href="${esc(safeUrl(fab.route || '/devices'))}"><i>${esc(fab.icon || 'download')}</i><span>${esc(fab.label || 'Download')}</span></a>` : ''}
  `;
  const toggle = t.content.querySelector('.theme-toggle');
  root.replaceWith(t.content);
  const label = (mode) => `Theme: ${mode} (click to change)`;
  toggle.setAttribute('aria-label', label(currentMode()));
  toggle.title = label(currentMode());
  toggle.addEventListener('click', () => {
    const mode = cycleMode();
    toggle.querySelector('i').textContent = MODE_ICON[mode];
    toggle.setAttribute('aria-label', label(mode));
    toggle.title = label(mode);
  });
}

/** Highlight the nav entry matching the current route and visible section. */
export function updateActiveNav(route, section) {
  const want = route.name === 'devices' ? '/devices' : section ? `/#${section}` : '/';
  document.querySelectorAll('[data-route]').forEach((a) => {
    const active = a.dataset.route === want;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.querySelectorAll('.fab-download').forEach((f) => f.classList.toggle('hidden-fab', route.name === 'devices'));
}

/** Replaces the placeholder so <footer> lands in BeerCSS's footer grid area. */
export function renderFooter(root) {
  const links = footer.links || {};
  const list = (items = []) =>
    items.map((i) => `<li><a href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer">${esc(i.text)}</a></li>`).join('');
  const credits = (footer.copyright?.credits || [])
    .map((c) => `<a class="link" href="${esc(safeUrl(c.url))}" target="_blank" rel="noopener noreferrer">${esc(c.text)}</a>`)
    .join(', ');
  const t = document.createElement('template');
  t.innerHTML = `
    <footer class="site-footer">
      <div class="grid medium-space">
        <div class="s12 m12 l6">
          <a href="/" class="brand">${LOGO_SVG}<span class="brand-name">AlphaDroid ROM</span></a>
          <p class="footer-desc">${esc(footer.description || '')}</p>
          <nav class="wrap footer-chips">
            <a class="chip" href="${esc(safeUrl(social.telegram?.chat))}" target="_blank" rel="noopener noreferrer"><i>forum</i><span>Chat</span></a>
            <a class="chip" href="${esc(safeUrl(social.telegram?.releases))}" target="_blank" rel="noopener noreferrer"><i>campaign</i><span>Releases</span></a>
            <a class="chip" href="${esc(safeUrl(social.github))}" target="_blank" rel="noopener noreferrer"><i>code</i><span>GitHub</span></a>
            <a class="chip" href="${esc(safeUrl(social.sourceforge))}" target="_blank" rel="noopener noreferrer"><i>cloud_download</i><span>SourceForge</span></a>
          </nav>
        </div>
        <div class="s6 m6 l3">
          <h2 class="footer-heading">Resources</h2>
          <ul class="footer-list">${list(links.resources)}</ul>
        </div>
        <div class="s6 m6 l3">
          <h2 class="footer-heading">Community</h2>
          <ul class="footer-list">${list(links.community)}</ul>
        </div>
      </div>
      <hr class="medium-margin" />
      <p class="footer-copy">&copy; ${new Date().getFullYear()} ${esc(footer.copyright?.text || '')}${credits ? ` Site by ${credits}.` : ''}</p>
    </footer>`;
  root.replaceWith(t.content);
}
