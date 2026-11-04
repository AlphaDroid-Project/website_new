import '@fontsource-variable/roboto-flex';
import '@fontsource-variable/roboto-mono';
import 'beercss/dist/cdn/beer.min.css';
import './styles/main.css';

import { initTheme } from './theme.js';
import { current, navigate, onRoute, startRouter } from './router.js';
import { renderFooter, renderShell, updateActiveNav } from './views/shell.js';
import { renderHome } from './views/home.js';
import { isDevicesMounted, renderDevices } from './views/devices.js';
import { closeDeviceDialog, openDeviceDialog } from './views/deviceDialog.js';
import { leaveDevicePage, renderDevicePage } from './views/devicePage.js';
import { setMeta } from './util/html.js';
import config from './config.json';

initTheme();
// BeerCSS runtime (menus, ripples, field states). Imported after the body
// class is set so it doesn't override the chosen light/dark mode.
import('beercss/dist/cdn/beer.min.js');

// The previous site shipped a caching service worker; /sw.js now unregisters
// itself, and this removes any registration left in returning browsers.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
}

const app = document.getElementById('app');
renderShell(document.getElementById('shell'));
renderFooter(document.getElementById('footer-slot'));

let view = null;
let sectionObserver = null;
let dialogFromList = false;

function focusHeading() {
  const h = app.querySelector('h1');
  if (h) {
    h.setAttribute('tabindex', '-1');
    h.focus({ preventScroll: true });
  }
}

function scrollToHash(hash, smooth) {
  const id = decodeURIComponent((hash || '').slice(1));
  const target = id && document.getElementById(id);
  if (target) {
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    return true;
  }
  return false;
}

function watchSections(route) {
  sectionObserver?.disconnect();
  sectionObserver = null;
  if (route.name !== 'home' || !('IntersectionObserver' in window)) return;
  const visible = new Map();
  sectionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => visible.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0));
      const best = [...visible.entries()].filter(([, r]) => r > 0).sort((a, b) => b[1] - a[1])[0];
      updateActiveNav(route, best && best[0] !== 'hero' ? best[0] : null);
    },
    { rootMargin: '-35% 0px -45% 0px', threshold: [0, 0.01, 0.25, 0.5] },
  );
  app.querySelectorAll('section[id]').forEach((s) => sectionObserver.observe(s));
}

function renderNotFound(path) {
  setMeta('Page not found | AlphaDroid', null);
  app.innerHTML = `
    <section class="section center-align not-found">
      <i class="extra" aria-hidden="true">explore_off</i>
      <h1 class="page-title">Page not found</h1>
      <p>Nothing lives at <code></code>.</p>
      <nav class="center-align wrap">
        <a class="button round" href="/"><i>home</i><span>Home</span></a>
        <a class="button border round" href="/devices"><i>devices</i><span>Devices</span></a>
      </nav>
    </section>`;
  app.querySelector('code').textContent = path;
}

onRoute(async (route, meta = {}) => {
  const prevView = view;
  view = route.name;
  updateActiveNav(route, null);

  if (route.name !== 'devices') {
    dialogFromList = false;
    closeDeviceDialog();
    leaveDevicePage();
  }

  if (route.name === 'home') {
    const fresh = prevView !== 'home' || !app.querySelector('#hero');
    if (fresh) await renderHome(app);
    else setMeta(config.site?.title || 'AlphaDroid', config.site?.description);
    watchSections(route);
    if (!scrollToHash(route.hash, !fresh || !meta.initial) && fresh && !meta.pop) window.scrollTo(0, 0);
    if (fresh && !meta.initial && !route.hash) focusHeading();
    return;
  }

  watchSections(route);

  if (route.name === 'devices') {
    const wasMounted = isDevicesMounted(app);

    // /devices/<codename>: quick-view dialog when clicked from the list that
    // is already on screen; a full page for direct links, refreshes, links
    // from elsewhere, and the dialog's "Device page" link.
    const asDialog = route.codename && wasMounted && !meta.initial && history.state?.view !== 'page';
    if (route.codename && !asDialog) {
      dialogFromList = false;
      closeDeviceDialog();
      view = 'device-page';
      if (!meta.pop) window.scrollTo(0, 0);
      await renderDevicePage(app, route.codename);
      if (!meta.initial) focusHeading();
      return;
    }
    leaveDevicePage();

    const listPromise = renderDevices(app);
    if (!wasMounted) {
      if (!meta.pop) window.scrollTo(0, 0);
      if (!meta.initial && !route.codename) focusHeading();
    }
    if (route.codename) {
      // Opened by clicking a card on the list: closing should go back in history.
      dialogFromList = wasMounted && !meta.pop && !meta.initial;
      await openDeviceDialog(route.codename, {
        onClose: () => {
          if (current().codename !== route.codename) return;
          if (dialogFromList) {
            dialogFromList = false;
            history.back();
          } else {
            navigate('/devices' + location.search, { replace: true });
          }
        },
      });
    } else {
      dialogFromList = false;
      closeDeviceDialog();
      await listPromise;
    }
    return;
  }

  renderNotFound(route.path);
});

startRouter();
