# KMZ Viewer

A lightweight, high-performance **KMZ/KML viewer** for the browser — built as a focused replacement for viewing files in Google Earth Pro (which is being discontinued in June 2027).

It does one thing well: **open a `.kmz`/`.kml` and look at it.** No spatial analysis, no accounts, no server. Everything runs client-side, so you can host it for free on GitHub Pages or run it as a standalone desktop app.

## Features

- 📂 **Full Places tree** — mirrors the KML `Document`/`Folder`/`Placemark` hierarchy with per-node visibility toggles (tri-state folders) and click-to-fly-to.
- 📍 **Points, paths, polygons** — rendered on a WebGL map with per-feature KML styling (colors, line widths, fills).
- 🛰️ **Satellite basemap** — Esri World Imagery by default (no API key), plus OSM streets, dark, and blank base layers.
- 🖼️ **Ground overlays** — georeferenced images draped on the map (with rotation support).
- 💬 **Description balloons** — click a placemark for its popup; HTML is sanitized (DOMPurify) since KML is untrusted input.
- 📦 **KMZ archives** — unzipped in-browser (fflate); icons and overlay images resolve from the archive.
- 🔗 **Load anywhere** — drag-and-drop, file picker, or `?src=<url>` query parameter.
- ⚡ **Lightweight** — ~240 KB gzipped, no UI framework.

## Tech stack

Vanilla **TypeScript + Vite**, **MapLibre GL JS** for rendering, **fflate** for unzip, **DOMPurify** for HTML sanitization. The KML parser and intermediate model are **engine-agnostic** — the rendering backend sits behind a `RendererAdapter` interface, so a 3D globe (CesiumJS) backend can be added later without touching the parser or UI.

```
File (.kml/.kmz)
  → loaders/   unzip + asset→blob-URL resolution
  → parser/    DOMParser → KmlDocument   (no map-engine imports)
  → render/    RendererAdapter → MapLibreAdapter (Cesium-ready)
  → ui/        layer tree, popups, panels
```

## Develop

```bash
npm install
npm run dev        # start the dev server
npm run test       # run the unit tests (parser, loaders, sanitizer)
npm run build      # type-check + production build to dist/
npm run lint       # lint (includes the parser/model import-boundary rule)
```

## Deploy (GitHub Pages)

Pushing to `main` triggers `.github/workflows/deploy.yml`, which builds and publishes `dist/` to Pages. The site is fully static. Enable Pages → "GitHub Actions" in the repo settings once.

The Vite `base` path defaults to `/kmz-viewer/` (project Pages); override with `VITE_BASE=/` for a custom domain or the desktop build.

## Roadmap

- **Phase 2 — fidelity:** custom placemark icons, labels, StyleMap highlight, richer BalloonStyle, clustering for very large point sets.
- **Phase 3 — desktop:** a thin [Tauri](https://tauri.app) shell reusing this exact web build, with `.kml`/`.kmz` file associations (a `platform/` bridge already routes native file-open into the same pipeline).
- **Phase 4 — polish:** Web Worker parsing for huge archives, tree search, keyboard navigation, saved preferences.

## Known limitations vs Google Earth

Because the current backend is a 2D map, some Google Earth features are intentionally out of scope (and surfaced in-app as "unsupported feature" warnings rather than silently dropped):

- **No 3D:** no `<Model>` (COLLADA) rendering, terrain elevation, or altitude/extrusion.
- **No tours / time animation:** `gx:Tour`, `<TimeStamp>`/`<TimeSpan>` time slider.
- **NetworkLink** is not fetched (remote content + CORS).
- **ScreenOverlay** (HUD logos/legends) is not positioned.
- **GroundOverlay rotation** is approximated (MapLibre image sources can't truly rotate).
- **PhotoOverlay**, `gx:Track`, and `<Region>` level-of-detail are not supported.

These are the reason the data layer is kept engine-agnostic: a Cesium backend can fill the 3D gaps later.

## License

MIT © Mike Debao Haung
