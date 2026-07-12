# KMZ Viewer

A lightweight, high-performance **KMZ/KML viewer** for the browser, focused on the everyday job of opening and exploring 2D files.

It does one thing well: **open a `.kmz`/`.kml` and look at it.** No spatial analysis, no accounts, no server. Everything runs client-side, so you can host it for free on GitHub Pages or run it as a standalone desktop app. It is a focused viewer, not a full replacement for Google Earth Pro's 3D globe, authoring, imagery, and tour tools.

Google has announced that new Google Earth Pro downloads will end on June 25, 2027; already-installed copies will remain usable. KMZ Viewer is therefore positioned as a simple, open viewing option rather than as a claim of full product parity.

## Features

- 📂 **Full Places tree** — mirrors the KML `Document`/`Folder`/`Placemark` hierarchy with per-node visibility toggles (tri-state folders) and click-to-fly-to.
- 📍 **Points, paths, polygons** — rendered on a WebGL map with per-feature KML styling (colors, line widths, fills).
- 🎨 **Custom icons & labels** — placemarks use their KML `IconStyle` images (with a colored-dot fallback), scale, and rotation; toggleable name labels.
- ✨ **Hover highlight & clustering** — features highlight on hover; a toggle clusters dense point sets.
- 🛰️ **Connected basemaps + offline fallback** — satellite imagery, OSM streets, Carto light/dark, and a blank base layer for reliable local-file viewing without a network.
- 🖼️ **Ground overlays & legends** — georeferenced images draped on the map (with rotation support), plus KML `ScreenOverlay` image legends and a generated style fallback.
- 💬 **Description balloons** — click a placemark for its popup; HTML is sanitized (DOMPurify) since KML is untrusted input.
- 🔍 **Feature inspector** — selected placemarks get a structured sidebar view with source document, geometry statistics, coordinates, ExtendedData, copy actions, zoom, and previous/next navigation.
- 📦 **KMZ archives** — unzipped in-browser (fflate); icons and overlay images resolve from the archive.
- 🔎 **Filter & keyboard nav** — type to filter the Places tree (matches keep their folder path); full keyboard navigation (arrows to move, →/← to expand/collapse, Space to toggle, Enter to fly-to).
- 💾 **Remembers your setup** — base map and label/cluster toggles persist across sessions; a loading spinner and toasts give clear feedback.
- 🔗 **Load anywhere** — drag-and-drop, the unified Open dialog, confirmed `?src=<url>` links, a bundled demo, or (desktop) native "Open with" file association.
- 🌗 **Modern responsive workspace** — light-first Light/Dark/System themes, a resizable desktop sidebar, and a mobile drawer.
- 📴 **Resilient offline UI** — basemap failures never block local files; retry the selected map or explicitly switch to Blank.
- 🖥️ **Web + desktop** — the same build runs on GitHub Pages and as a standalone [Tauri](https://tauri.app) desktop app.
- ⚡ **Large-file ready and bounded** — parsing, KMZ expansion, indexing, and large attribute queries run in workers; the Places tree and attribute table virtualize their rows. The performance suite covers 100,000 simple features while input, archive-entry, expanded-size, feature, and coordinate budgets prevent accidental resource exhaustion.

## Tech stack

Vanilla **TypeScript + Vite**, **MapLibre GL JS** for rendering, **fflate** for unzip, **DOMPurify** for HTML sanitization. The KML parser and intermediate model are **engine-agnostic** — the rendering backend sits behind a `RendererAdapter` interface, so a 3D globe (CesiumJS) backend can be added later without touching the parser or UI.

```
File (.kml/.kmz)
  → worker/    unzip + streaming XML tokenization + statistics
  → parser/    KML semantics → KmlDocument   (no map-engine imports)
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

Core viewing, desktop packaging, multi-document workspaces, a filterable attribute table, and a 100,000-feature performance foundation are in place. Possible later steps:

- Richer `BalloonStyle` templating and ExtendedData schemas.
- `NetworkLink` fetching (with a CORS/security opt-in).
- A CesiumJS 3D backend behind the existing `RendererAdapter` for terrain and `<Model>` support.
- Optional DuckDB-Wasm only if the product expands into analytical joins, aggregations, or CSV/Parquet exploration; ordinary KML viewing and attribute filtering intentionally do not load a database engine.

## Large-document performance

The supported interactive target is 100,000 mostly-point or simple mixed features and up to 2 million coordinates on a recent 8 GB laptop-class browser or Tauri WebView. Larger coordinate sets keep their original model data but use a decimated display copy for lines and polygons. Documents above 20,000 points start clustered with labels deferred until closer zoom levels.

`npm test` includes deterministic 10k, 50k, 100k-point, and 100k mixed-geometry fixtures. The production path uses a module worker with a strict namespace-aware SAX tokenizer; the synchronous DOM parser remains as a compatibility fallback for environments where workers cannot be created.

Run `npm run benchmark` for a focused report covering fixture generation, streaming parse time, render-data construction, representative attribute filtering, and loaded-state heap growth. The command enforces the 5-second pipeline, 150-millisecond filter, and 1.2 GB heap gates; browser FPS and tab-memory profiling remain hardware-level release checks.

Run `npm run benchmark:browser` with Chrome installed to build the production app and exercise a generated 100,000-point KML in headless Chromium. It reports time-to-interactive, pan/zoom FPS, filter feedback, mounted rows, JavaScript heap, long tasks, and page errors. Set `CHROME_PATH` to use a different Chromium executable.

`npm run smoke:browser` checks the production build at desktop, phone, and narrow-phone viewports. GitHub Actions also runs the smoke suite against Chromium, Firefox, and WebKit. WebKit is a useful Safari-engine check, but a manual pass in current Safari and on a physical phone remains part of release QA.

The manual Windows performance workflow runs the 100,000-point browser gate on a hosted Windows runner. Before describing a release as certified for an 8 GB Windows laptop, repeat that gate on the actual target hardware; hosted-runner success cannot prove a specific physical memory configuration.

## Compatibility and feedback

The in-app **Preferences → About & compatibility** panel lists supported and intentionally unsupported capabilities. When a document produces warnings, the **Issues** button provides a privacy-safe diagnostic report without coordinates or ExtendedData values.

The current version and user-facing release notes are available in **Preferences → About & compatibility → What’s new** and in [CHANGELOG.md](CHANGELOG.md).

[Report a KML/KMZ compatibility issue](https://github.com/the-snowmen/kmz-viewer/issues/new?template=kml-compatibility.yml). Do not upload private source files; attach only a minimal redacted sample when necessary.

## Known limitations vs Google Earth

Because the current backend is a 2D map, some Google Earth features are intentionally out of scope. Most are surfaced in-app as "unsupported feature" warnings rather than silently dropped (the current exception is `<Region>` level-of-detail):

- **No 3D:** no `<Model>` (COLLADA) rendering, terrain elevation, or altitude/extrusion.
- **No tours or temporal filtering:** `gx:Tour`, `TimeStamp`, `TimeSpan`, and animated time playback are not supported.
- **NetworkLink** is not fetched (remote content + CORS).
- **ScreenOverlay** is supported for ordinary image legends; uncommon sizing and rotation variants may differ from Google Earth.
- **GroundOverlay rotation** is approximated (MapLibre image sources can't truly rotate).
- **PhotoOverlay**, `gx:Track`, and `<Region>` level-of-detail are not supported.

These are the reason the data layer is kept engine-agnostic: a Cesium backend can fill the 3D gaps later.

## License

MIT © Mike Debao Huang
