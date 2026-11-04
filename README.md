# AlphaDroid ROM Website

The website for [AlphaDroid](https://alphadroid.org), a custom Android ROM based on
LineageOS/crDroid: the supported device list with downloads,
build variants, checksums and changelogs.

This is the refreshed version of
[alphadroid-project.github.io](https://github.com/alphadroid-project/alphadroid-project.github.io),
rebuilt from scratch with Vite and a custom design system. It keeps the same live data sources and the same old links
(`/#devices?codename=…` still opens the device).

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

```bash
npm test           # unit tests (real device data)
npm run build      # static output in dist/, including a page per device
npm run serve      # serve dist/ like the production host (http://localhost:4173)
npm run test:e2e   # browser checks against the build (Playwright + Chromium)
```

Every device has its own page, e.g. `/devices/grus`, generated at build time with the device's
title and link-preview image. Old links (`/#devices?codename=grus`) redirect there.

## Maintaining devices

| What | Where |
|---|---|
| Which devices are listed, display name, OEM, maintainer, image, aliases, hiding | `public/data/device_db.json` |
| Device images (codename as filename, PNG) | `public/images/devices/` |
| Builds, downloads, checksums | [AlphaDroid-devices/OTA](https://github.com/AlphaDroid-devices/OTA), aggregated into `public/data/devices.json` by the data workflows |
| Changelogs | `<codename>_changelog.txt` or `changelog_<codename>.txt` in the OTA repo |
| Site text, theme colours, navigation, links | `src/config.json` |

A device appears only when it has an entry in `device_db.json`. `"hide": true` removes it;
`"aliases": [...]` folds other codenames into one card.

The release banner generator lives at `/tools/banner/` (unlinked, not indexed).

See [DEVELOPMENT.md](DEVELOPMENT.md) for architecture, the data pipeline, hosting and the
cutover checklist.

## Support

- **Issues & questions**: [GitHub Issues](https://github.com/alphadroid-project/alphadroid-project.github.io/issues)
- **Community chat**: [Telegram](https://t.me/alphadroid_chat)
