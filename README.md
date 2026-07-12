# KMZ Viewer

A lightweight, high-performance **KMZ/KML viewer** for the browser — built as a focused replacement for viewing files in Google Earth Pro (which is being discontinued in June 2027).

It does one thing well: **open a `.kmz`/`.kml` and look at it.** No spatial analysis, no accounts, no server. Everything runs client-side, so you can host it for free on GitHub Pages or run it as a standalone desktop app.

## Features

- 📂 **Full Places tree** — mirrors the KML `Document`/`Folder`/`Placemark` hierarchy with per-node visibility toggles (tri-state folders) and click-to-fly-to.
- 📍 **Points, paths, polygons** — rendered on a WebGL map with per-feature KML styling (colors, line widths, fills).
- 🎨 **Custom icons & labels** — placemarks use their KML `IconStyle` images (with a colored-dot fallback), scale, and rotation; toggleable name labels.
- ✨ **Hover highlight & clustering** — features highlight on hover; a toggle clusters dense point sets.
- 🛰️ **Connected basemaps + offline fallback** — satellite imagery, OSM streets, Carto light/dark, and a blank base layer for reliable local-file viewing without a network.
- 🖼️ **Ground overlays & legends** — georeferenced images draped on the map (with rotation support), plus KML `ScreenOverlay` image legends and a generated style fallback.
- 💬 **Description balloons** — click a placemark for its popup; HTML is sanitized (DOMPurify) since KML is untrusted input.
- 📦 **KMZ archives** — unzipped in-browser (fflate); icons and overlay images resolve from the archive.
- 🔎 **Filter & keyboard nav** — type to filter the Places tree (matches keep their folder path); full keyboard navigation (arrows to move, →/← to expand/collapse, Space to toggle, Enter to fly-to).
- 💾 **Remembers your setup** — base map and label/cluster toggles persist across sessions; a loading spinner and toasts give clear feedback.
- 🔗 **Load anywhere** — drag-and-drop, the unified Open dialog, confirmed `?src=<url>` links, a bundled demo, or (desktop) native "Open with" file association.
- 🌗 **Modern responsive workspace** — light-first Light/Dark/System themes, a resizable desktop sidebar, and a mobile drawer.
- 📴 **Resilient offline UI** — basemap failures never block local files; retry the selected map or explicitly switch to Blank.
- 🖥️ **Web + desktop** — the same build runs on GitHub Pages and as a standalone [Tauri](https://tauri.app) desktop app.
- ⚡ **Lightweight and bounded** — no UI framework; KMZ input, archive-entry, and expanded-size limits prevent accidental resource exhaustion.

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

## Desktop app (Tauri)

The desktop build is a thin [Tauri](https://tauri.app) shell that serves the same `dist/` — no viewer logic lives in Rust. It adds a native file-open dialog and registers `.kml`/`.kmz` file associations so the OS "Open with" launches the app; the opened path is read with the fs plugin and run through the exact same parse/render pipeline as the web build (`src/platform/` bridges native open into the app; `@tauri-apps/*` is lazy-imported so it never enters the web bundle).

```bash
# Prerequisites: Rust toolchain + your platform's WebView deps (see tauri.app/start/prerequisites)
npm run tauri:dev     # run the desktop app against the Vite dev server
npm run tauri:build   # produce a standalone installable (built with VITE_BASE=/)
```

Icons live in `src-tauri/icons/` (regenerate from a source PNG with `npm run tauri icon <path>`).

## Roadmap

Core viewing, desktop packaging, and polish (filtering, keyboard nav, saved preferences, loading UX) are in place. Possible next steps:

- Richer `BalloonStyle` templating and ExtendedData schemas.
- `NetworkLink` fetching (with a CORS/security opt-in).
- A CesiumJS 3D backend behind the existing `RendererAdapter` for terrain and `<Model>` support.
- An optional DuckDB-Wasm spike for a future filterable attribute table; it is intentionally not part of the viewer bundle today.

## Known limitations vs Google Earth

Because the current backend is a 2D map, some Google Earth features are intentionally out of scope (and surfaced in-app as "unsupported feature" warnings rather than silently dropped):

- **No 3D:** no `<Model>` (COLLADA) rendering, terrain elevation, or altitude/extrusion.
- **No tours / time animation:** `gx:Tour`, `<TimeStamp>`/`<TimeSpan>` time slider.
- **NetworkLink** is not fetched (remote content + CORS).
- **ScreenOverlay** is supported for ordinary image legends; uncommon sizing and rotation variants may differ from Google Earth.
- **GroundOverlay rotation** is approximated (MapLibre image sources can't truly rotate).
- **PhotoOverlay**, `gx:Track`, and `<Region>` level-of-detail are not supported.

These are the reason the data layer is kept engine-agnostic: a Cesium backend can fill the 3D gaps later.

## License

MIT © Mike Debao Haung
