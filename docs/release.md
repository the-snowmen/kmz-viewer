# Releasing

Day-to-day work happens on `dev`. `main` moves only when a release is cut, and
every release is a tag such as `v0.2.0`. A release is built and checked on your
own computer and uploaded to Cloudflare Workers from there. No pull request is
needed, and GitHub does not build or check the Cloudflare site.

Version numbers follow [semantic versioning](https://semver.org): `0.2.0`, or
`0.2.0-beta.1` for a pre-release.

## Once per computer

```bash
npm install          # also installs Wrangler, Cloudflare's command-line tool
npx wrangler login   # opens a browser to sign in to Cloudflare
gh auth login        # GitHub CLI, used to publish the GitHub release
```

Use Node.js 22.12 or newer (`.nvmrc` says 22).

## The steps

### 1. Write the release notes

On `dev`, add the new version to two places. Leave them uncommitted, or commit
them yourself. Either works.

- `CHANGELOG.md`: a `## [0.2.0] — 2026-12-10` heading with the changes under it.
- `src/app/release.ts`: a new first entry in `RELEASE_NOTES`. The app shows it
  under **What's new**.

### 2. Prepare

```bash
npm run release:prepare -- 0.2.0
```

Sets the version in `package.json`, `package-lock.json` and the three files
under `src-tauri/`, runs `npm run ci`, commits everything as `release: v0.2.0`
and pushes `dev`. If the check fails, nothing is committed. Fix the problem and
run the same command again.

### 3. Cut

```bash
npm run release:cut
```

1. Merges `dev` into `main` in a separate clean folder and tags the result
   `v0.2.0`. Your working folder is not touched.
2. In that clean folder, runs `npm ci` and `npm run ci`, and checks that the
   build is stamped with the tagged commit.
3. Pushes `main` and the tag together, then moves `dev` to the same commit.
4. Uploads the build to Cloudflare as a new version. **The live site does not
   change.**
5. Opens the uploaded version at its preview address, checks which build it
   reports, checks that a missing page answers 404, and runs the browser smoke
   test against it.

If anything in 1 or 2 fails, nothing has been pushed and the tag is removed.

Pushing `main` also updates the GitHub Pages mirror, a few minutes before
Cloudflare goes live in the next step.

### 4. Deploy

```bash
npm run release:deploy
```

Makes the uploaded version live at <https://kmz.mikehuang.dev>, applies the
domain settings from `wrangler.jsonc`, checks the live site the same way as the
preview (plus the redirect from `http://` to `https://`), and publishes a GitHub
release with the notes from `CHANGELOG.md`.

### 5. Check again later

```bash
npm run release:verify
```

Checks that the live site serves the current version. For another release:
`npm run release:verify -- 0.1.0`.

## The first release

Cloudflare cannot hold a version of a site that does not exist yet. So the
first time, `release:cut` stops after pushing the tag and says so, and
`release:deploy` creates the site and goes live in one step, with no preview.
A new domain can take a few minutes to answer; the script waits for it.

## Going back

```bash
npx wrangler rollback
```

Puts the previous version live again within seconds. The tag and `main` stay as
they are. Fix the problem on `dev` and release a new version; never move or
reuse a tag.

## When a step stops

Each command says what stopped it and what to do. All of them are safe to run
again: they look at what is already done and carry on from there.

| Message | What to do |
|---|---|
| Not signed in to Cloudflare | `npx wrangler login` |
| `main` has commits that `dev` does not | Merge `main` into `dev`, then cut again |
| The version is not the same everywhere | `npm run release:prepare -- <version>` |
| The upload failed | The tag is already pushed. Fix what Wrangler reports, then `npm run release:cut` |
| No preview address | `npm run release:deploy -- --skip-preview-check` to go live without the preview check |
| `http://` does not redirect | Turn on **Always Use HTTPS** for the domain in the Cloudflare dashboard |

`release:cut` remembers the uploaded version in `.release/state.json` (not in
git) so that `release:deploy` knows what to make live.

## Which build is live

Every build writes `version.json` next to `index.html`:

```json
{ "version": "0.2.0", "commit": "<full commit>", "modified": false }
```

`modified` is `true` when the build had uncommitted changes. A release build
always says `false`. Open <https://kmz.mikehuang.dev/version.json> to see what
is live.
