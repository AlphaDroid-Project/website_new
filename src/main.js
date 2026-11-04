import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './styles/main.css';

import { initTheme } from './theme.js';
import { current, navigate, onRoute, startRouter } from './router.js';
import { renderFooter, renderShell, updateActiveNav } from './views/shell.js';
import { renderHome } from './views/home.js';
import { isDevicesMounted, renderDevices } from './views/devices.js';
import { closeDeviceDialog, openDeviceDialog } from './views/deviceDialog.js';
import { leaveDevicePage, renderDevicePage } from './views/devicePage.js';
import { setMeta } from './util/html.js';
import { icon } from './ui/icons.js';
import config from './config.json';

initTheme();

// The previous site shipped a caching service worker; /sw.js now unregisters
// itself, and this removes any registration left in returning browsers.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
}

const app = document.getElementById('app');
renderShell(document.getElementById('shell'));
renderFooter(document.getElementById('footer-slot'));

let view = null;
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

function renderNotFound(path) {
  setMeta(`Page not found | ${config.site?.title || 'AlphaDroid'}`, null);
  app.innerHTML = `
    <section class="container not-found">
      ${icon('searchX', 'big')}
      <h1 class="page-title">Page not found</h1>
      <p>Nothing lives at <code></code>.</p>
      <div class="actions">
        <a class="btn btn-primary" href="/devices">${icon('search')}<span>Browse devices</span></a>
        <a class="btn" href="/">Home</a>
      </div>
    </section>`;
  app.querySelector('code').textContent = path;
}

onRoute(async (route, meta = {}) => {
  const prevView = view;
  view = route.name;
  updateActiveNav(route);

  if (route.name !== 'devices') {
    dialogFromList = false;
    closeDeviceDialog();
    leaveDevicePage();
  }

  if (route.name === 'home') {
    const fresh = prevView !== 'home' || !app.querySelector('.hero');
    if (fresh) await renderHome(app);
    else setMeta(config.site?.title || 'AlphaDroid', config.site?.description);
    if (!scrollToHash(route.hash, !fresh || !meta.initial) && fresh && !meta.pop) window.scrollTo(0, 0);
    if (fresh && !meta.initial && !route.hash) focusHeading();
    return;
  }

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
