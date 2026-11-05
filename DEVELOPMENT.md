# Development

## Architecture

There's no application server and no database. The site is a static Vite build that loads
device data at runtime. GitHub Actions keeps that data current.

```
AlphaDroid-devices/OTA (device JSON, changelogs)
   │  GitHub Actions (scripts/fetch-devices.mjs) ──► public/data/devices.json ─┐
   │                                                  public/data/device_db.json ├─► browser
   └──────────── raw.githubusercontent.com (changelogs, fallbacks) ──────────────┘
```

| Path | Purpose |
|---|---|
| `index.html`, `src/main.js` | App shell and route → view wiring |
| `src/router.js` | History API routes `/`, `/devices`, `/devices/<codename>`, plus the legacy hash redirects |
| `src/views/devicePage.js`, `deviceDetails.js` | Full device page, and the details markup shared by the page, the list's quick-view dialog and the build-time generator |
| `src/render/static.js`, `scripts/prerender.mjs` | Build-time generation of device pages, `devices.html`, `sitemap.xml` and `robots.txt` |
| `src/data/devices.js` | Pure data logic: override merge, hide, aliases, sort, search, formatting (unit tested) |
| `src/data/loader.js` | Fetching and fallbacks: local JSON → GitHub API listing; raw OTA JSON for devices missing from the aggregate; changelogs |
| `src/views/*` | Shell/footer, home, devices list, device card, device dialog |
| `src/config.json` | Site text, project facts (Android version, base), navigation, footer links, OEM brand colours, data URLs, changelog branches |
| `src/styles/tokens.css`, `main.css` | Design system: dark-first tokens (light theme mirrored), glass surfaces, palette from the Xiaomi 13 Ultra (green accent `#9fcf91`) and OnePlus 13 (Midnight Ocean blue background tint, blue/purple glow), sampled from the repo's device photos; no CSS framework |
| `src/ui/icons.js`, `logo.js` | Inline SVG icons (Lucide, plus the GitHub mark) and the gradient logo mark; no icon font |
| `public/` | Copied verbatim: data, images, `sw.js`, `tools/banner`, host config, `404.html` |
| `scripts/` | Data pipeline (`fetch-devices.mjs`) and `health-check.mjs` |
| `tests/unit`, `tests/e2e` | Vitest; Playwright checks against the production build |

### Behaviour carried over from the previous site
- `device_db.json` is the authoritative list. Override fields win over the OTA data, `hide`/`hidden`
  removes a device, and `aliases` fold codenames into their parent (in search, deep links and the dialog).
- Devices are sorted newest first by the first build's timestamp. Home shows the latest
  `ui.deviceLimits.homePreview` (9) builds, plus a facts line computed from the data (current version,
  device and maintainer counts) and `config.project` (Android version, base).
- Search matches every token against codename, model, OEM, aliases and maintainer. OEM filter chips.
- The dialog shows variants (gapps/vanilla), release date, version, size, source/support links, the changelog and the download.
- Old links (`/#devices?codename=x`, `/#devices`, `/#home`, `/home`) redirect to the new paths.
- `/sw.js` still unregisters the old service worker, and the app removes leftover registrations.

### Device pages
- Every listed device has a real page at `/devices/<codename>`, generated at build time
  (`dist/devices/<codename>.html`). Each has its own title, description, canonical URL, Open Graph
  tags (the device image as the link preview) and the device details in the HTML. Shared links preview
  as the device, and crawlers see the content without running JavaScript.
- Alias codenames (e.g. `/devices/citrine`) get the parent's page with a canonical URL pointing to the
  parent. In the browser the URL is rewritten to the parent.
- A direct link, a refresh or a link from the home page shows the **full page**. Clicking a card on the
  device list opens the **quick-view dialog** at the same URL; its "Device page" link switches to the
  full page.
- In the browser the page re-renders from the deployed JSON (the same data the build used), then
  adds variant switching, copy buttons and the live changelog.
- `sitemap.xml` lists `/`, `/devices` and every device page; `robots.txt` points to it.

### Design
- Product-style, dark-first look (light theme via the header toggle; the choice is saved per browser
  and applied before first paint). Geist / Geist Mono fonts, glass panels, each device tile glows in
  its OEM's brand colour (`ui.brandColors`). There are no slogans and no copyright line by design.
- No CSS framework or icon font: the built `assets/` folder is about 250 KB in total, fonts included. The previous build shipped a 265 KB stylesheet plus 345–430 KB Material Symbols font files.
- View transitions between home and devices where the browser supports them; animations respect
  `prefers-reduced-motion`.
- `/` focuses the device search.
- The header has no logo (the home page shows the large one, and the footer keeps a small one). The Home and
  Devices links mark the current page with a blue tint (`--glow-c`, the OnePlus 13 blue).

### Changes and fixes
- Clean URLs; search and OEM filter state are kept in `?q=` / `?oem=`.
- SHA-256/MD5 are shown with copy buttons (they were already in the data).
- Changelogs: `alpha-17.0` is added to the branch list (in `config.json`), and the OTA file's own
  capitalisation is tried too (fixes `changelog_Spacewar.txt`).
- Device image paths are made absolute so nested routes work. Unused images (about 19 MB) were not copied.
- Banner tool: fixed asset paths, plus the `els.brand` typo that stopped live preview.
- Pipeline: the three inline copies of the fetch script became one script. Partial updates now *merge*
  (the old manual `specific_files` mode replaced `devices.json` with only those devices). The poll no longer
  fetches when nothing changed.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on :5173 |
| `npm run build` | `vite build`, then `scripts/prerender.mjs` generates the device pages, `devices.html`, the sitemap and robots.txt |
| `npm run serve` | Serves `dist/` like the hosts do (clean URLs, real 404s) on :4173. Use this rather than `npm run preview` to check device pages |
| `npm test` | Unit tests against the real `public/data` files |
| `npm run test:e2e` | Needs a build; starts `scripts/serve-dist.mjs` and runs Playwright checks, including the raw generated HTML (`BASE_URL=…` to target another server) |
| `npm run fetch-devices -- --dry-run` | Fetch OTA data and report without writing (`--from-git` if api.github.com is unreachable) |
| `npm run health-check` | Data freshness, API and file checks; writes `health-check-results.json` |

No environment variables are needed to run the site. `GITHUB_TOKEN` is optional for the scripts
(it raises the API rate limit). Node 20+ is required.

## Data pipeline (GitHub Actions)

| Workflow | Now | At cutover (with approval) |
|---|---|---|
| `fetch-devices.yml` | manual, dry run by default | add `schedule: '0 */12 * * *'` and `repository_dispatch: [ota-update, ota-device-update]` |
| `poll-ota-updates.yml` | manual, dry run by default | add `schedule: '*/15 * * * *'` |
| `manual-update.yml` | manual (`dry_run` default; `full`, `incremental`, `force`, `specific_files`) | unchanged |
| `health-check.yml` | manual | add `schedule: '0 * * * *'` |
| `ci.yml` | pull requests / manual: unit tests and build | unchanged |

Data commits go to the branch the workflow runs on. They intentionally do **not** use
`[skip ci]`, because Cloudflare Pages and Netlify skip deploys for such commits and new data
only goes live through a rebuild.

## Hosting

The build output (`dist/`) is static. The target host is Cloudflare Pages, Netlify or Vercel:

- Build command `npm run build`, output directory `dist`, Node 22.
- `/devices` and `/devices/<codename>` are real files (`devices.html`, `devices/<codename>.html`) served
  at extension-less URLs. Cloudflare Pages and Netlify do this by default; `vercel.json` sets
  `cleanUrls`. **Confirm this on the chosen host's preview deploy** (e.g. `/devices/grus` returns the
  Mi 9 SE page with status 200).
- There are deliberately no SPA rewrites for `/devices/*`: Cloudflare applies `_redirects` rewrites
  even when a file exists, which would hide the generated pages. Unknown paths, including unknown
  devices, get `public/404.html` with status 404. New devices only appear through a `device_db.json`
  commit, which triggers a rebuild anyway.
- `public/_redirects` redirects `/home`. `public/_headers` and `vercel.json` set long-term caching for
  hashed `/assets/*` and `no-cache` for `/data/*`.

## Cutover checklist (each step needs approval; nothing here has been done)

1. Choose the host and connect this repository (production branch `main`). Check the preview deploys first.
2. Point `alphadroid.org` DNS at the new host (the old repo's `CNAME` file stays until then).
3. Enable the schedules above in this repo's workflows.
4. In `AlphaDroid-devices/OTA`, change `notify-website.yml`'s `repository:` to this repo. The
   `ALPHADROID_WEBHOOK_TOKEN` PAT must have access to it.
5. Disable the schedules in the old repo so two bots don't commit in parallel.
6. Run `health-check.yml` and confirm `devices.json` updates and deploys.

## Known follow-ups
- Device PNGs total about 41 MB (around 570 KB each). Converting them to resized WebP/AVIF at build time would
  speed up the device list a lot. That would change assets, so it's left for a decision.
- `device_db.json` has an `image` for `spartan` that doesn't exist (the card shows a placeholder), and
  `apollo` has no OTA file (it shows "No builds yet"). The OTA files `apollon`, `klee` and `onyx`
  aren't listed because they have no `device_db.json` entry. Same behaviour as the old site.
- Six OTA device files currently fail to parse upstream (`beyond1lte`, `beyond2lte`, `beyondx`, `chime`,
  `d1`, `d2x`: invalid JSON). The fetch script reports them, as the old workflow did.
