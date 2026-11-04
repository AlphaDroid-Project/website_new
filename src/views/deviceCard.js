import config from '../config.json';
import { brandColor, buildDate, buildVersion, textColorFor } from '../data/devices.js';
import { esc } from '../util/html.js';

const brandColors = config.ui?.brandColors || {};

export function oemChip(oem) {
  const color = brandColor(oem, brandColors);
  const style = color ? ` style="--oem-bg:${esc(color)};--oem-fg:${textColorFor(color)}"` : '';
  return `<span class="chip small oem-chip${color ? ' branded' : ''}"${style}>${esc(oem || 'Unknown')}</span>`;
}

/** One device card; the whole card links to /devices/<codename>. */
export function deviceCard(d) {
  const b = d.builds[0];
  const date = d.hasBuilds ? buildDate(b, d) : 'No builds yet';
  const version = d.hasBuilds ? buildVersion(b) : '';
  return `
    <article class="device-card s12 m6 l4" data-codename="${esc(d.key.toLowerCase())}">
      <a class="device-link" href="/devices/${encodeURIComponent(d.key)}" aria-label="${esc(`${d.model} (${d.codename}) details`)}">
        <div class="device-media">
          <img src="${esc(d.image)}" alt="" loading="lazy" decoding="async" width="400" height="400" onerror="this.parentElement.classList.add('no-image');this.remove()" />
          <i class="device-fallback" aria-hidden="true">smartphone</i>
        </div>
        <div class="device-body">
          <div class="device-meta">
            ${oemChip(d.oem)}
            <span class="device-codename">${esc(d.codename)}</span>
          </div>
          <h3 class="device-title no-margin" title="${esc(d.model)}">${esc(d.model)}</h3>
          <div class="device-facts">
            <span><i aria-hidden="true">today</i>${esc(date)}</span>
            ${version ? `<span><i aria-hidden="true">tag</i>v${esc(version.replace(/^v/i, ''))}</span>` : ''}
            <span><i aria-hidden="true">person</i>${esc(d.maintainer || 'Unknown')}</span>
          </div>
        </div>
      </a>
    </article>`;
}
