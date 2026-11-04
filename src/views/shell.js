import config from '../config.json';
import { esc, safeUrl } from '../util/html.js';
import { icon } from '../ui/icons.js';
import { logoMark } from '../ui/logo.js';
import { MODE_ICON, currentMode, cycleMode } from '../theme.js';

const menu = config.navigation?.menu || [];
const social = config.social || {};
const footerLinks = config.footer?.links || [];

/** Replace a placeholder element with markup. */
function replace(placeholder, markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const nodes = [...t.content.children];
  placeholder.replaceWith(t.content);
  return nodes[0];
}

export function renderShell(placeholder) {
  const header = replace(
    placeholder,
    `
    <header class="site-header">
      <div class="container">
        <a href="/" class="brand" aria-label="AlphaDroid home">${logoMark()}<span class="brand-word">AlphaDroid</span></a>
        <nav aria-label="Main">${menu
          .map((m) => `<a class="nav-link" href="${esc(safeUrl(m.route))}" data-route="${esc(m.route)}">${esc(m.label)}</a>`)
          .join('')}</nav>
        <span class="header-sep" aria-hidden="true"></span>
        <a class="btn btn-icon" href="${esc(safeUrl(social.github))}" target="_blank" rel="noopener noreferrer" aria-label="GitHub">${icon('github')}</a>
        <a class="btn btn-icon" href="${esc(safeUrl(social.telegram?.chat))}" target="_blank" rel="noopener noreferrer" aria-label="Telegram">${icon('send')}</a>
        <button class="btn btn-icon theme-toggle" type="button">${icon(MODE_ICON[currentMode()])}</button>
      </div>
    </header>`,
  );

  const toggle = header.querySelector('.theme-toggle');
  const label = (mode) => `Theme: ${mode}`;
  const set = (mode) => {
    toggle.innerHTML = icon(MODE_ICON[mode]);
    toggle.setAttribute('aria-label', `${label(mode)} (change)`);
    toggle.title = label(mode);
  };
  set(currentMode());
  toggle.addEventListener('click', () => set(cycleMode()));
}

/** Mark the current section in the header nav. */
export function updateActiveNav(route) {
  const want = route.name === 'devices' ? '/devices' : route.name === 'home' ? '/' : '';
  document.querySelectorAll('[data-route]').forEach((a) => {
    if (a.dataset.route === want) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

export function renderFooter(placeholder) {
  replace(
    placeholder,
    `
    <footer class="site-footer">
      <div class="container">
        <a href="/" class="brand" aria-label="AlphaDroid home">${logoMark()}<span>AlphaDroid</span></a>
        <ul class="footer-links">${footerLinks
          .map((l) => `<li><a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener noreferrer">${esc(l.text)}</a></li>`)
          .join('')}</ul>
      </div>
    </footer>`,
  );
}
