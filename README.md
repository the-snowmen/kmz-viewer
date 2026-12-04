# KMZ Viewer

Open a KML or KMZ file and see it on a map, in the browser or as a desktop app.
No account and no server: the file is read and drawn on your own device.

KMZ Viewer is a 2D viewer. It shows what is in a file; it does not edit it, and
it does not replace Google Earth Pro's 3D globe.

**Use it at <https://kmz.mikehuang.dev>.**

## What it does

- **Places tree.** Folders and placemarks appear as they are nested in the file.
  Check a box to show or hide one; click a name to zoom to it.
- **Points, lines and polygons** drawn with the file's own colors, line widths,
  fills, icons and labels. Icons fall back to a colored dot when an image is missing.
- **Ground overlays and screen overlays.** Map images placed on the ground, with
  rotation, and legend images pinned to the screen.
- **Feature details.** Select a placemark to see its source file, length or area,
  coordinates and ExtendedData, with buttons to copy them and to step to the
  previous or next feature.
- **Measuring.** Click points on the map to measure a distance or an area. The
  file is not changed.
- **Attribute table.** Every feature's data in a table you can filter and sort.
- **Several files at once,** each with its own visibility and zoom.
- **Search.** Type to filter the Places tree; matches keep their folder path.
  The tree works from the keyboard: arrows move, right and left open and close,
  Space shows or hides, Enter zooms.
- **Base maps.** Satellite, OpenStreetMap streets, Carto light and dark, or a blank
  map that needs no network. If a base map fails to load, the file still shows.
- **Ways to open a file.** Drag and drop, the Open dialog, a `?src=<url>` link
  (you confirm it first), the demo file, or "Open with" in the desktop app.
- **Light and dark themes,** a resizable sidebar on desktop and a drawer on phones.
  Your base map, theme and label settings are remembered.

## Privacy and security

- Files opened from your device are read in the browser and never uploaded.
- A remote file loads only after you confirm the `?src=<url>` link.
- HTML in KML descriptions is cleaned with DOMPurify before it is shown, since a
  KML file can contain anything.
- Diagnostic reports leave out coordinates and ExtendedData values. To report a
  problem, share only a small sample with nothing private in it.

## Large files

Built and tested for files with up to 100,000 features, mostly points or simple
shapes, and up to 2 million coordinates, on a laptop with 8 GB of memory.

- Unzipping, parsing and filtering run in web workers, so the page keeps
  responding while a file loads.
- The Places tree and the attribute table draw only the rows on screen.
- Above 20,000 points, points start grouped into clusters and labels wait until
  you zoom in.
- Very detailed lines and polygons are drawn with fewer points. The data you
  inspect and copy keeps every coordinate.
- Limits on file size, KMZ contents and feature count stop a bad file from
  using up the browser's memory.

`npm test` includes generated 10k, 50k and 100k-feature files.
`npm run benchmark` measures parsing, map data, filtering and memory on point,
mixed, line and polygon files, and fails if loading takes over 5 seconds, a
filter over 150 ms, or memory over 1.2 GB.

`npm run benchmark:browser` builds the app and opens four generated files in
headless Chrome: 100,000 points, 2 million line coordinates, 20,000 polygons,
and a KMZ with icons and overlay images. For each it reports the time to open,
frame rate, hiding everything, switching the base map, filtering, closing, and
memory before and after closing. Only the points file has pass/fail limits.
Name scenarios to run fewer (`node scripts/browser-benchmark.mjs points kmz`),
set `BENCH_RUNS=3` for the median of three runs, and set `CHROME_PATH` for
another Chromium.

`npm run smoke:browser` checks the build at desktop and
phone sizes in Chrome; set `BROWSER=firefox` or `BROWSER=webkit` for the
other engines (install them with `npx playwright-core install firefox webkit`).

## What it does not show

- 3D models (COLLADA), terrain, altitude and extrusion.
- Tours (`gx:Tour`), time (`TimeStamp`, `TimeSpan`) and time playback.
- `NetworkLink` content: fetching other servers' files safely needs more work.
- `PhotoOverlay`, `gx:Track` and `<Region>` level of detail.
- `GroundOverlay` rotation is close but not exact. Unusual `ScreenOverlay` sizes
  and rotations may look different.

The app lists anything it skipped under **Feedback**, except `<Region>`.

## Reporting a problem

**Feedback** in the toolbar lists what the app could not show in the open file
and gives a diagnostic report to copy. The report has no coordinates and no
ExtendedData values. If the map looks different from the program that made the
file, [open an issue](https://github.com/the-snowmen/kmz-viewer/issues/new?template=kml-compatibility.yml).
Do not attach private files; attach a small sample with private details removed.

Reported cases become test files in `tests/corpus/`, built from made-up or
redacted data only.

The version and release notes are under **Preferences → About & compatibility**
and in [CHANGELOG.md](CHANGELOG.md).

## How it is built

TypeScript and Vite, no framework. MapLibre GL JS draws the map, fflate unzips
KMZ files, saxes reads the XML and DOMPurify cleans description HTML.

The parser knows nothing about the map library. Drawing goes through a
`RendererAdapter` interface, so a 3D globe could be added later without
changing the parser or the UI.

```
File (.kml/.kmz)
  → workers/  unzip, read XML in a stream, count features
  → parser/   KML → KmlDocument (no map library imports)
  → render/   RendererAdapter → MapLibreAdapter
  → ui/       Places tree, panels, table
```

## Develop

```bash
npm install
npm run dev        # dev server
npm run test       # unit tests
npm run build      # type check, then build to dist/
npm run lint       # lint, including the parser import rule
npm run ci         # all of the above, then the browser smoke test
```

Checks run on your machine, not in GitHub Actions. `npm install` turns on a
pre-push hook that runs `npm run ci` and stops the push if it fails. It checks
the working tree, so commit or stash other changes first. Skip it once with
`git push --no-verify`.

## Deploy

Work happens on `dev`. A release is cut to `main`, tagged, and deployed from a
developer's computer:

```bash
npm run release:prepare -- 0.2.0   # set the version, check, commit, push dev
npm run release:cut                # merge to main, tag, build, upload (not live)
npm run release:deploy             # make it live
```

[docs/release.md](docs/release.md) has every step, the first release, and how
to go back to the previous version.

- **Cloudflare Workers** serves <https://kmz.mikehuang.dev> with the settings
  in `wrangler.jsonc`. <https://kmz.mikehuang.dev/version.json> says which
  build is live.
- **GitHub Pages** at <https://the-snowmen.github.io/kmz-viewer/> is a mirror.
  `.github/workflows/deploy.yml` updates it when `main` moves.

The build uses a relative base path (`./`), so the same `dist/` works at a
domain root, under `/kmz-viewer/`, and in the desktop app.

## Desktop app (Tauri)

The desktop app is a small [Tauri](https://tauri.app) shell around the same
`dist/`; the viewer has no Rust code. It adds a native Open dialog and registers
`.kml` and `.kmz` so "Open with" starts the app. A file opened that way goes
through the same parser as the web app. `src/platform/` connects the two, and
`@tauri-apps/*` loads only in the desktop app.

```bash
# Needs Rust and your platform's WebView packages: tauri.app/start/prerequisites
npm run tauri:dev     # desktop app against the dev server
npm run tauri:build   # installable desktop app
```

Icons are in `src-tauri/icons/`; make new ones from a PNG with
`npm run tauri icon <path>`.

## Maybe later

- More of `BalloonStyle` and ExtendedData schemas.
- `NetworkLink`, behind an explicit opt-in.
- A 3D globe (CesiumJS) behind `RendererAdapter`, for terrain and 3D models.

## License

MIT © Mike Debao Huang
