import config from '../config.json';
import { brandColor, buildDate, buildVersion, variantNames } from '../data/devices.js';
import { esc } from '../util/html.js';
import { icon } from '../ui/icons.js';

const brandColors = config.ui?.brandColors || {};

/** Inline style setting --brand to the OEM colour (used for glows and the OEM dot). */
export function brandStyle(oem) {
  const c = brandColor(oem, brandColors);
  // Pure black brands (e.g. Nothing) would make an invisible glow.
  return c && !/^#0{6}$/i.test(c) ? ` style="--brand:${esc(c)}"` : '';
}

export function oemLabel(oem) {
  return `<span class="oem">${esc(oem || 'Unknown')}</span>`;
}

/**
 * Device tile; the whole tile links to /devices/<key>.
 * `variants: true` shows gapps/vanilla pills (used in the latest-builds feed).
 */
export function deviceTile(d, { variants = false } = {}) {
  const b = d.builds[0];
  const date = d.hasBuilds ? buildDate(b, d) : 'No builds yet';
  const version = d.hasBuilds ? buildVersion(b).replace(/^v/i, '') : '';
  const names = variants ? variantNames(d) : [];
  return `
    <article class="device-tile" data-codename="${esc(d.key.toLowerCase())}"${brandStyle(d.oem)}>
      <div class="tile-media">
        <img src="${esc(d.image)}" alt="" loading="lazy" decoding="async" width="900" height="900" onerror="this.parentElement.classList.add('no-image');this.remove()" />
        ${icon('smartphone', 'media-fallback')}
      </div>
      <div class="tile-body">
        ${oemLabel(d.oem)}
        <h3 class="tile-title">${esc(d.model)}</h3>
        <div class="tile-meta">
          <span class="codename">${esc(d.codename)}</span>
          ${version ? `<span>v${esc(version)}</span>` : ''}
          <span>${esc(date)}</span>
        </div>
        ${names.length ? `<div class="tile-variants">${names.map((n) => `<span class="pill pill-sm">${esc(n)}</span>`).join('')}</div>` : ''}
      </div>
      <a class="tile-link" href="/devices/${encodeURIComponent(d.key)}"><span class="sr-only">${esc(`${d.model} (${d.codename})`)}</span></a>
    </article>`;
}
