/**
 * History API router.
 *
 *   /                      home (sections #features, #screenshots, #download)
 *   /devices               full device list
 *   /devices/<codename>    device list with the details dialog open
 *
 * Legacy links from the previous hash-based site keep working: they are
 * rewritten client-side (the hash never reaches the server):
 *   /#devices?codename=x -> /devices/x      /#devices -> /devices
 *   /#home, /#           -> /               /home     -> /
 *   /#download           -> /devices        /#features, /#screenshots -> /
 */

const listeners = new Set();

export function parse(pathname) {
  const path = decodeURI(pathname).replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/index.html') return { name: 'home' };
  if (path === '/devices') return { name: 'devices' };
  const m = path.match(/^\/devices\/([^/]+)$/);
  if (m) return { name: 'devices', codename: m[1] };
  return { name: 'notfound', path };
}

/** Map an old-site URL to its new path, or null if it is already current. */
export function legacyRedirect(loc) {
  const { pathname, hash, search } = loc;
  const m = hash.match(/^#devices(?:\?(.*))?$/);
  if (m) {
    const codename = new URLSearchParams(m[1] || '').get('codename');
    return codename ? `/devices/${encodeURIComponent(codename)}` : '/devices';
  }
  if (hash === '#download') return '/devices';
  if (['#home', '#', '#features', '#screenshots'].includes(hash)) return '/' + search;
  if (pathname === '/home' || pathname === '/home/') return '/' + search;
  return null;
}

export function current() {
  return { ...parse(location.pathname), hash: location.hash };
}

function emit(meta) {
  const route = current();
  return Promise.all([...listeners].map((fn) => fn(route, meta)));
}

const reducedMotion =
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };

/**
 * Emit a route change, cross-fading with the View Transitions API when the
 * top-level view changes (home <-> devices). Dialog changes are not animated
 * this way; the dialog has its own entrance.
 */
function transition(fromPath, meta) {
  const changesView = parse(fromPath).name !== parse(location.pathname).name;
  if (!changesView || !document.startViewTransition || reducedMotion.matches) return emit(meta);
  return document.startViewTransition(() => emit(meta)).finished.catch(() => {});
}

let lastPath = typeof location !== 'undefined' ? location.pathname : '/';

export function onRoute(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Navigate within the app. Returns false for URLs the router doesn't own. */
export function navigate(to, { replace = false, state = {} } = {}) {
  const url = new URL(to, location.href);
  if (url.origin !== location.origin) return false;
  const target = parse(url.pathname);
  if (target.name === 'notfound' && url.pathname.startsWith('/tools/')) return false;
  const same = url.pathname === location.pathname && url.search === location.search;
  const method = replace ? 'replaceState' : 'pushState';
  const from = location.pathname;
  history[method]({ ...state, app: true }, '', url.pathname + url.search + url.hash);
  lastPath = location.pathname;
  transition(from, { samePage: same, hash: url.hash });
  return true;
}

export function startRouter() {
  const legacy = legacyRedirect(location);
  if (legacy) history.replaceState({ app: true }, '', legacy);

  window.addEventListener('popstate', () => {
    const from = lastPath;
    lastPath = location.pathname;
    transition(from, { pop: true, hash: location.hash });
  });
  // Old-style hash links followed within the page (no reload).
  window.addEventListener('hashchange', () => {
    const to = legacyRedirect(location);
    if (to) {
      history.replaceState({ app: true }, '', to);
      emit({ hash: location.hash });
    }
  });

  // Intercept same-origin <a> clicks marked as app links.
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.external != null) return;
    const href = a.getAttribute('href');
    if (!href || /^(https?:|mailto:)/i.test(href) && new URL(href).origin !== location.origin) return;
    // "Device page" link inside the quick-view dialog: same URL, shown as a full page.
    const opts = a.hasAttribute('data-full-page') ? { replace: true, state: { view: 'page' } } : {};
    if (navigate(href, opts)) e.preventDefault();
  });

  lastPath = location.pathname;
  emit({ initial: true, hash: location.hash });
}
