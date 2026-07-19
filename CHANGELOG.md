# Changelog

All notable user-facing changes to KMZ Viewer are recorded here. The in-app copy is available from **Preferences → About & compatibility → What’s new**.

## [0.1.0-beta.2] — 2026-07-18

### Added

- Geodesic length, perimeter, and area statistics in the feature inspector.
- Temporary interactive distance and area measurement with live results, undo, finish, clear, and responsive controls.
- A unified selection-details drawer and a compatibility feedback panel for files with or without automated warnings.
- A documented redacted-fixture intake loop and representative prefixed vendor-export corpus coverage.

## [0.1.0-beta.1] — 2026-07-12

### Added

- Worker-based KMZ decompression, streaming XML parsing, style resolution, indexing, statistics, progress reporting, and cancellation.
- A performance foundation for 100,000 mostly simple features and up to 2 million coordinates, including clustered points and bounded geometry simplification.
- Virtualized Places and attribute views with worker-assisted filtering and sorting.
- Independent MapLibre sources for each open document.
- Feature inspector, source filename display, large-document status, compatibility diagnostics, and privacy-safe issue reports.
- Responsive toolbar, mobile drawer, Preferences menu, and accessible About and compatibility information.
- Deterministic compatibility fixtures, browser smoke tests, and Windows performance automation.

### Changed

- Moved theme, label, and clustering controls out of the crowded file panel.
- Improved multi-document visibility, activation, closure, and selection performance.
- Updated deployment to Node.js 22 and clarified that KMZ Viewer is a focused 2D viewer rather than full Google Earth Pro parity.

### Current scope

- This release focuses on 2D viewing. 3D terrain and Models, editing, measurement, NetworkLink fetching, tours, temporal playback, PhotoOverlay, `gx:Track`, and Region LOD are outside its current scope.
