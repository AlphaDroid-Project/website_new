import config from '../config.json';
import { loadDeviceIndex } from '../data/loader.js';
import { esc, safeUrl, setMeta } from '../util/html.js';
import { deviceCard } from './deviceCard.js';

const content = config.content || {};
const site = config.site || {};

function hero() {
  const h = content.hero || {};
  const buttons = (h.buttons || [])
    .map(
      (b) =>
        `<a class="button round large${b.style === 'secondary' ? ' border' : ''}" href="${esc(safeUrl(b.route))}"><i>${esc(b.icon)}</i><span>${esc(b.text)}</span></a>`,
    )
    .join('');
  return `
    <section id="hero" class="hero">
      <div class="hero-inner center-align">
        ${h.eyebrow ? `<p class="hero-eyebrow">${esc(h.eyebrow)}</p>` : ''}
        <h1 class="hero-title">${esc(h.title)}</h1>
        <p class="hero-subtitle">${esc(h.subtitle)}</p>
        <nav class="center-align wrap hero-actions">${buttons}</nav>
      </div>
    </section>`;
}

function features() {
  const f = content.features || {};
  const items = (f.items || [])
    .map(
      (i) => `
      <div class="s12 m6 l4">
        <article class="feature-card round">
          <span class="feature-icon"><i aria-hidden="true">${esc(i.icon)}</i></span>
          <h3>${esc(i.title)}</h3>
          <p>${esc(i.description)}</p>
        </article>
      </div>`,
    )
    .join('');
  return `
    <section id="features" class="section">
      <h2 class="section-title center-align">${esc(f.title || 'Features')}</h2>
      <div class="grid medium-space">${items}</div>
    </section>`;
}

function screenshots() {
  const s = content.screenshots || {};
  const imgs = s.images || [];
  const slides = imgs
    .map(
      (im, i) => `
      <figure class="shot" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${imgs.length}: ${esc(im.alt)}">
        <img src="${esc(safeUrl(im.src))}" alt="${esc(im.alt)}" loading="lazy" decoding="async" width="1080" height="2400" />
        <figcaption>${esc(im.alt)}</figcaption>
      </figure>`,
    )
    .join('');
  const dots = imgs.map((im, i) => `<button type="button" class="dot" aria-label="Show ${esc(im.alt)}" data-index="${i}"></button>`).join('');
  return `
    <section id="screenshots" class="section">
      <h2 class="section-title center-align">${esc(s.title || 'Screenshots')}</h2>
      <div class="carousel" aria-roledescription="carousel" aria-label="Screenshots">
        <button type="button" class="circle carousel-btn prev" aria-label="Previous screenshot"><i>chevron_left</i></button>
        <div class="carousel-track" tabindex="0">${slides}</div>
        <button type="button" class="circle carousel-btn next" aria-label="Next screenshot"><i>chevron_right</i></button>
      </div>
      <div class="carousel-dots center-align">${dots}</div>
    </section>`;
}

function download() {
  const d = content.download || {};
  return `
    <section id="download" class="section">
      <h2 class="section-title center-align">${esc(d.title || 'Download')}</h2>
      <p class="center-align section-lead">The latest builds. Pick your device for downloads, variants and changelogs.</p>
      <div class="grid medium-space devices-grid" aria-live="polite" aria-busy="true">
        <div class="s12 center-align"><progress class="circle"></progress></div>
      </div>
      <div class="center-align medium-margin">
        <a class="button round large" href="/devices"><i>devices</i><span>View all devices</span></a>
      </div>
    </section>`;
}

function initCarousel(root) {
  const track = root.querySelector('.carousel-track');
  if (!track) return;
  const slides = [...track.querySelectorAll('.shot')];
  const dots = [...root.querySelectorAll('.carousel-dots .dot')];
  const indexNow = () => {
    const left = track.scrollLeft + track.clientWidth / 2;
    let best = 0;
    slides.forEach((s, i) => {
      if (Math.abs(s.offsetLeft + s.offsetWidth / 2 - left) < Math.abs(slides[best].offsetLeft + slides[best].offsetWidth / 2 - left)) best = i;
    });
    return best;
  };
  const go = (i) => {
    const n = Math.max(0, Math.min(slides.length - 1, i));
    const s = slides[n];
    track.scrollTo({ left: s.offsetLeft - (track.clientWidth - s.offsetWidth) / 2, behavior: 'smooth' });
  };
  const sync = () => {
    const i = indexNow();
    dots.forEach((d, j) => d.setAttribute('aria-current', String(i === j)));
    slides.forEach((s, j) => s.classList.toggle('current', i === j));
  };
  root.querySelector('.carousel-btn.prev').addEventListener('click', () => go(indexNow() - 1));
  root.querySelector('.carousel-btn.next').addEventListener('click', () => go(indexNow() + 1));
  dots.forEach((d) => d.addEventListener('click', () => go(Number(d.dataset.index))));
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(indexNow() + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(indexNow() - 1);
    }
  });
  let raf = 0;
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(sync);
  }, { passive: true });
  const start = Number(config.content?.screenshots?.carousel?.startIndex) || 0;
  requestAnimationFrame(() => {
    const s = slides[start];
    if (s) track.scrollLeft = s.offsetLeft - (track.clientWidth - s.offsetWidth) / 2;
    sync();
  });
}

export async function renderHome(app) {
  setMeta(site.title || 'AlphaDroid', site.description);
  app.innerHTML = hero() + features() + screenshots() + download();
  initCarousel(app.querySelector('#screenshots'));

  const grid = app.querySelector('#download .devices-grid');
  const limit = Number(config.ui?.deviceLimits?.homePreview) || 3;
  try {
    const index = await loadDeviceIndex();
    if (!grid.isConnected) return;
    grid.innerHTML = index.devices.slice(0, limit).map(deviceCard).join('');
  } catch (err) {
    console.error(err);
    grid.innerHTML = `<div class="s12 center-align error-text"><p>Couldn't load devices right now.</p><a class="button border round" href="/devices">Try the device list</a></div>`;
  } finally {
    grid.setAttribute('aria-busy', 'false');
  }
}
