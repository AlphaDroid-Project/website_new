/**
 * Inline SVG icons (Lucide, ISC license) — no icon font.
 * icon('download') returns an <svg> string sized by CSS (1em by default).
 */
import search from 'lucide-static/icons/search.svg?raw';
import download from 'lucide-static/icons/download.svg?raw';
import arrowRight from 'lucide-static/icons/arrow-right.svg?raw';
import arrowLeft from 'lucide-static/icons/arrow-left.svg?raw';
import send from 'lucide-static/icons/send.svg?raw';
import moon from 'lucide-static/icons/moon.svg?raw';
import sun from 'lucide-static/icons/sun.svg?raw';
import sunMoon from 'lucide-static/icons/sun-moon.svg?raw';
import copy from 'lucide-static/icons/copy.svg?raw';
import check from 'lucide-static/icons/check.svg?raw';
import smartphone from 'lucide-static/icons/smartphone.svg?raw';
import external from 'lucide-static/icons/external-link.svg?raw';
import history from 'lucide-static/icons/history.svg?raw';
import file from 'lucide-static/icons/file-archive.svg?raw';
import calendar from 'lucide-static/icons/calendar.svg?raw';
import tag from 'lucide-static/icons/tag.svg?raw';
import drive from 'lucide-static/icons/hard-drive.svg?raw';
import user from 'lucide-static/icons/user.svg?raw';
import merge from 'lucide-static/icons/git-merge.svg?raw';
import x from 'lucide-static/icons/x.svg?raw';
import expand from 'lucide-static/icons/maximize-2.svg?raw';
import refresh from 'lucide-static/icons/refresh-cw.svg?raw';
import searchX from 'lucide-static/icons/search-x.svg?raw';
import hourglass from 'lucide-static/icons/hourglass.svg?raw';
import folder from 'lucide-static/icons/folder-open.svg?raw';
import megaphone from 'lucide-static/icons/megaphone.svg?raw';
import code from 'lucide-static/icons/code-xml.svg?raw';
import chevronDown from 'lucide-static/icons/chevron-down.svg?raw';
import shield from 'lucide-static/icons/shield-check.svg?raw';
import layers from 'lucide-static/icons/layers.svg?raw';
import cpu from 'lucide-static/icons/cpu.svg?raw';

// GitHub mark (Octicons, MIT); Lucide no longer ships brand icons.
const github =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';

const RAW = { search, download, arrowRight, arrowLeft, send, moon, sun, sunMoon, copy, check, smartphone, external, history, file, calendar, tag, drive, user, merge, x, expand, refresh, searchX, hourglass, folder, megaphone, code, chevronDown, shield, layers, cpu, github };
const cache = new Map();

/** SVG markup for an icon name, decorative by default (aria-hidden). */
export function icon(name, cls = '') {
  const key = `${name}|${cls}`;
  if (cache.has(key)) return cache.get(key);
  const raw = RAW[name];
  if (!raw) throw new Error(`Unknown icon: ${name}`);
  // Only the root <svg> tag loses its size/class; inner shapes (rect etc.) keep theirs.
  const svg = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<svg\b[^>]*>/, (tag) =>
      tag
        .replace(/\s(width|height|class)="[^"]*"/g, '')
        .replace('<svg', `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false"`),
    )
    .replace(/\s+/g, ' ')
    .trim();
  cache.set(key, svg);
  return svg;
}
