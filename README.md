# KMZ Viewer

A lightweight, high-performance **KMZ/KML viewer** for opening and exploring 2D files in the browser or as a desktop app.

Open a `.kmz` or `.kml` file and explore it without an account or server. File parsing and rendering happen locally on your device. KMZ Viewer is intentionally focused on fast, everyday 2D viewing.

## Features

- 📂 **Full Places tree** — mirrors the KML `Document`/`Folder`/`Placemark` hierarchy with per-node visibility toggles (tri-state folders) and click-to-fly-to.
- 📍 **Points, paths, polygons** — rendered on a WebGL map with per-feature KML styling (colors, line widths, fills).
- 🎨 **Custom icons & labels** — placemarks use their KML `IconStyle` images (with a colored-dot fallback), scale, and rotation; toggleable name labels.
- ✨ **Hover highlight & clustering** — features highlight on hover; a toggle clusters dense point sets.
- 🛰️ **Connected basemaps + offline fallback** — satellite imagery, OSM streets, Carto light/dark, and a blank base layer for reliable local-file viewing without a network.
- 🖼️ **Ground overlays & legends** — georeferenced images draped on the map (with rotation support), plus KML `ScreenOverlay` image legends and a generated style fallback.
- 💬 **Description balloons** — click a placemark for its popup; HTML is sanitized (DOMPurify) since KML is untrusted input.
- 🔍 **Feature inspector** — selected placemarks get a structured sidebar view with source document, geodesic length/area statistics, coordinates, ExtendedData, copy actions, zoom, and previous/next navigation.
- 📏 **Distance & area measurement** — draw temporary measurements directly on the map with live geodesic distance, perimeter, and area results; source files are never changed.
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
npm run ci         # everything above, then the browser smoke test
```

Checks run on your own machine, not in GitHub Actions. `npm install` turns on a git pre-push hook (`.githooks/pre-push`) that runs `npm run ci` before every push and stops the push if anything fails. It checks the working tree, so commit or stash other changes first. To skip it once: `git push --no-verify`.

## Deploy

Pushing to `main` deploys to two places:

- **Cloudflare Workers** at <https://kmz.mikehuang.dev>. Cloudflare builds the repo with `npm run build` and serves `dist/` using the settings in `wrangler.jsonc`. Other branches get their own preview URL.
- **GitHub Pages** at <https://the-snowmen.github.io/kmz-viewer/>, through `.github/workflows/deploy.yml`, as a mirror.

The Vite `base` path is relative (`./`), so the same build works at a domain root, under `/kmz-viewer/`, and in the desktop app.

## Privacy and security

- Files opened from your device are processed locally and are not uploaded by the app.
- Remote files are loaded only after you confirm a `?src=<url>` request.
- KML description HTML is sanitized before display.
- Compatibility reports omit coordinates and ExtendedData values. If you report an issue, share only a minimal, redacted sample that contains no confidential information.

## Desktop app (Tauri)

The desktop build is a thin [Tauri](https://tauri.app) shell that serves the same `dist/` — no viewer logic lives in Rust. It adds a native file-open dialog and registers `.kml`/`.kmz` file associations so the OS "Open with" launches the app; the opened path is read with the fs plugin and run through the exact same parse/render pipeline as the web build (`src/platform/` bridges native open into the app; `@tauri-apps/*` is lazy-imported so it never enters the web bundle).

```bash
# Prerequisites: Rust toolchain + your platform's WebView deps (see tauri.app/start/prerequisites)
npm run tauri:dev     # run the desktop app against the Vite dev server
npm run tauri:build   # produce a standalone installable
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

`npm run smoke:browser` checks the production build at desktop, phone, and narrow-phone viewports. Set `BROWSER=firefox` or `BROWSER=webkit` to run it in another engine (install it first with `npx playwright-core install firefox webkit`). WebKit is a useful Safari-engine check, but a manual pass in current Safari and on a physical phone remains part of release QA.

Before calling a release ready for an 8 GB Windows laptop, run `npm run benchmark:browser` on that hardware.

## Compatibility and feedback

The in-app **Preferences → About & compatibility** panel lists supported and intentionally unsupported capabilities. When a document produces warnings, the **Issues** button provides a privacy-safe diagnostic report without coordinates or ExtendedData values.

The current version and user-facing release notes are available in **Preferences → About & compatibility → What’s new** and in [CHANGELOG.md](CHANGELOG.md).

The **Feedback** panel is available for every loaded document, including files with no automated warnings. Compare the result with the source application, copy the privacy-safe diagnostics, and report styling, placement, missing-feature, or performance differences. Confirmed cases should be reduced to synthetic or explicitly redacted regression fixtures in `tests/corpus/`; original private files are never added to the repository.

[Report a KML/KMZ compatibility issue](https://github.com/the-snowmen/kmz-viewer/issues/new?template=kml-compatibility.yml). Do not upload private source files; attach only a minimal redacted sample when necessary.

## Compatibility scope

The current renderer is a 2D map. Features outside that scope are generally reported in-app instead of being silently ignored; `<Region>` level-of-detail is the current exception.

- 3D `<Model>` (COLLADA), terrain elevation, altitude, and extrusion are outside the current renderer scope.
- `gx:Tour`, `TimeStamp`, `TimeSpan`, and animated time playback are not currently rendered.
- `NetworkLink` content is not fetched because remote loading requires explicit security and CORS handling.
- Ordinary `ScreenOverlay` image legends are supported; uncommon sizing and rotation variants may render differently.
- `GroundOverlay` rotation is approximated by the MapLibre image source.
- `PhotoOverlay`, `gx:Track`, and `<Region>` level-of-detail are not currently rendered.

The engine-agnostic data layer leaves room for a future 3D renderer without changing the parser or document model.

## License

MIT © Mike Debao Huang
