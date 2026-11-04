/**
 * Material 3 theme from config.json (same palette as the previous site),
 * applied on top of BeerCSS's body.light / body.dark variables.
 * The viewer can pick auto / light / dark; the choice is a per-browser
 * convenience stored in localStorage.
 */
import config from './config.json';

const STORAGE_KEY = 'alphadroid-theme';
const MODES = ['auto', 'light', 'dark'];

const toVar = (k) => `--${k.replace(/([A-Z])/g, '-$1').toLowerCase()}`;

function block(colors) {
  return Object.entries(colors || {})
    .filter(([, v]) => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v))
    .map(([k, v]) => `${toVar(k)}:${v};`)
    .join('');
}

export function injectPalette() {
  const theme = config.theme || {};
  const style = document.createElement('style');
  style.id = 'config-theme';
  style.textContent = `body.light{${block(theme.colors)}}body.dark{${block(theme.darkMode)}}`;
  document.head.appendChild(style);
}

function readMode() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return MODES.includes(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

const media = window.matchMedia('(prefers-color-scheme: dark)');

export function applyMode(mode = readMode()) {
  const dark = mode === 'dark' || (mode === 'auto' && media.matches);
  document.body.classList.toggle('dark', dark);
  document.body.classList.toggle('light', !dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  document.dispatchEvent(new CustomEvent('themechange', { detail: { mode, dark } }));
}

export function currentMode() {
  return readMode();
}

export function cycleMode() {
  const next = MODES[(MODES.indexOf(readMode()) + 1) % MODES.length];
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* storage unavailable: apply for this page only */
  }
  applyMode(next);
  return next;
}

export function initTheme() {
  injectPalette();
  applyMode();
  media.addEventListener('change', () => applyMode());
}

export const MODE_ICON = { auto: 'brightness_auto', light: 'light_mode', dark: 'dark_mode' };
