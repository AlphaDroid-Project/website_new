/**
 * Theme: auto (follows the system), light or dark. The choice is a
 * per-browser convenience in localStorage; index.html applies it before
 * first paint to avoid a flash.
 */
const STORAGE_KEY = 'alphadroid-theme';
const MODES = ['auto', 'dark', 'light'];
const media = window.matchMedia('(prefers-color-scheme: light)');

function readMode() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return MODES.includes(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function applyMode(mode = readMode()) {
  const light = mode === 'light' || (mode === 'auto' && media.matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.dispatchEvent(new CustomEvent('themechange', { detail: { mode, light } }));
}

export const currentMode = readMode;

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
  applyMode();
  media.addEventListener('change', () => applyMode());
}

export const MODE_ICON = { auto: 'sunMoon', dark: 'moon', light: 'sun' };
