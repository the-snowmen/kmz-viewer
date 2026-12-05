# Workspace rules

The same file sits in every repo of this workspace. The master copy is in the Drafting
Table repo (`.claude/rules/workspace.md`); change it there and run that repo's
`tools/sync-rules.sh`. Do not edit a copy in another repo.

## The workspace

Each app is its own git repo in its own folder, side by side in one parent folder that
is not a repo. Keep a change inside the repo it belongs to. Never nest one repo in
another, and never run git from the parent folder.

| Folder | What it is |
|---|---|
| `Portfolio Map/` | The Portfolio Page: the map-based portfolio site |
| `Markout/` | Dig-conflict checker (FastAPI + PostGIS + React) |
| `KMZ Viewer/` | KML/KMZ viewer (TypeScript, MapLibre, Tauri). Public repo. |
| `Overture Explorer/` | Draw an area, export Overture data (DuckDB-WASM) |
| `Prospect Atlas/` | Businesses near a modeled network, Madison (DuckDB-WASM) |
| `Isovell/` | Rust map-data engine (native and WebAssembly). Holds Mapvane, the first app built on it. |
| `Drafting Table/` | Private local design workbench. Never deployed. |

## UI changes start on the Drafting Table

Any change a person would see (layout, a new panel, a control that moves, colors, the
wording of a screen) starts as a layout in `../Drafting Table/layouts/`, not as code:

1. Read `../Drafting Table/CLAUDE.md` and `../Drafting Table/README.md`.
2. Write two or three variants as a layout there; "Today" first when the screen exists.
   The layout's summary says what is the same in every variant.
3. Give the user the link (`http://127.0.0.1:4170/?layout=<name>`); they pick, on that
   page or in chat.
4. Read the picks from that layout's `layout.json`, or take them from what the user said
   in chat ("Use recommended" is the recommended variant of every section). Build exactly
   that in the app.
5. Run the app's checks, look at the screenshots they save, and show the user one of the
   changed screen.
6. Tell the user every choice the mockup did not settle (a default, a wording, what
   happens at an edge) and what was not checked, so they can overrule it.

Skip this only for a fix with one obvious answer (a typo, a broken alignment, a contrast
bug), or when the user says to skip it. If `../Drafting Table` is not there (a cloud
checkout, another computer), say so and ask how to proceed instead of guessing a design.

## One look across the apps

`../Drafting Table/tokens/tokens.css` is the source for colors, type, spacing and
shape. An app holds a copy and does not edit it. Change the token there first, check
its `/kit/` page in light and dark, then copy it out. No color values outside a tokens
file.

## Writing

Everything a person reads is American English in plain words: screen text, docs,
READMEs, code comments, names in code, commit messages and pull requests.

- American spelling, always: color, center, gray, meter, behavior, organize, analyze,
  catalog, license (noun and verb), canceled, modeling, traveled. Never colour, centre,
  grey, metre, behaviour, organise, analyse, catalogue, licence, cancelled, modelling,
  travelled. A value an outside data schema defines keeps its own spelling (the basemap
  class `neighbourhood`).
- Say what the thing does, in the words its user would use. No buzzwords (seamless,
  robust, powerful, leverage, unlock, empower), no "Explore ..." openers, no rhetorical
  questions, no lists of three for rhythm.
- Short sentences. No em dashes in screen text; a period or a colon reads better.
- A wording pass over an existing app is a UI change: show each change as before and
  after, and apply only what the user approves.

## Personal projects only

Everything in this workspace is the owner's personal work. No employer or client names,
data, designs or code, in any file, comment, sample or commit message. Build from public
documentation, open-source libraries and the owner's own repos in this workspace. If
asked to use a private work repository as a reference, do not open its source; say why.

## Working rules

- Commit and push only when asked. Never push a repo the request did not name.
- Before saying something works, run it: type check, tests, build, then look at it in
  the browser.
- Static apps use a relative base path, so one build runs at a domain root or a sub-path.
- A public repo is read by strangers: nothing private, no local paths that reveal more
  than a folder name.
