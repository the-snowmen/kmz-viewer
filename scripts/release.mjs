#!/usr/bin/env node
// Releases KMZ Viewer from this computer. docs/release.md explains each step
// and what to do when one stops.
//
//   npm run release:prepare -- 0.2.0   set the version on dev, check, commit, push
//   npm run release:cut                merge dev into main, tag, build, upload (not live yet)
//   npm run release:deploy             make the uploaded version live
//   npm run release:verify             check the live site again

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cargoLockVersion,
  cargoTomlVersion,
  changelogSection,
  compareVersions,
  githubRepo,
  isPrerelease,
  isVersion,
  jsonVersion,
  latestNoteVersion,
  lockVersions,
  outputRecord,
  setCargoLockVersion,
  setCargoTomlVersion,
  setJsonVersion,
  setLockVersion,
  siteUrl,
} from './release-lib.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REMOTE = 'origin';
const DEV = 'dev';
const MAIN = 'main';
const CRATE = 'kmz-viewer'; // the package name in src-tauri/Cargo.toml
const STATE_FILE = join(ROOT, '.release', 'state.json');

// Every file that holds a copy of the version number.
const VERSION_FILES = ['package.json', 'package-lock.json', 'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'src-tauri/tauri.conf.json'];
// The release notes. These may have open changes when release:prepare runs.
const NOTES_FILES = ['CHANGELOG.md', 'src/app/release.ts'];

class Stop extends Error {}

function stop(message) {
  throw new Stop(message);
}

function say(message) {
  console.log(`\n${message}`);
}

// --- Running commands ---

const onWindows = process.platform === 'win32';

// Runs a command and shows its output. Stops the release if it fails.
function run(command, args, { cwd = ROOT, env = process.env } = {}) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit', shell: onWindows && command === 'npm' });
  if (result.status !== 0) stop(`"${command} ${args.join(' ')}" failed.`);
}

// Runs a command quietly and returns what it printed, or null if it failed.
function read(command, args, { cwd = ROOT } = {}) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return result.status === 0 ? result.stdout.trim() : null;
}

function succeeds(command, args, options) {
  return read(command, args, options) !== null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- Git ---

function commitOf(ref, options) {
  return read('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], options);
}

function isAncestor(older, newer) {
  return succeeds('git', ['merge-base', '--is-ancestor', older, newer]);
}

function changedFiles() {
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).stdout;
  return status.split('\n').filter(Boolean).map((line) => line.slice(3).replace(/^"|"$/g, ''));
}

function requireBranch(name) {
  const current = read('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (current !== name) stop(`Switch to ${name} first. You are on ${current}.`);
}

function requireCleanTree() {
  const changed = changedFiles();
  if (changed.length) stop(`Commit or stash these first:\n  ${changed.join('\n  ')}`);
}

function fetchRemote() {
  run('git', ['fetch', '--quiet', REMOTE]);
}

function tagIsOnRemote(tag) {
  const found = read('git', ['ls-remote', '--tags', REMOTE, `refs/tags/${tag}`]);
  if (found === null) stop(`Could not reach ${REMOTE} to look for ${tag}.`);
  return found !== '';
}

// --- Versions and release notes ---

function text(file, dir = ROOT) {
  return readFileSync(join(dir, file), 'utf8');
}

function currentVersion() {
  return jsonVersion(text('package.json'));
}

// One line for each file whose version is not the expected one.
function versionMismatches(version) {
  const found = [
    ['package.json', jsonVersion(text('package.json'))],
    ...lockVersions(text('package-lock.json')).map((value) => ['package-lock.json', value]),
    ['src-tauri/Cargo.toml', cargoTomlVersion(text('src-tauri/Cargo.toml'))],
    ['src-tauri/Cargo.lock', cargoLockVersion(text('src-tauri/Cargo.lock'), CRATE)],
    ['src-tauri/tauri.conf.json', jsonVersion(text('src-tauri/tauri.conf.json'))],
  ];
  return found.filter(([, value]) => value !== version).map(([file, value]) => `${file} says ${value}`);
}

function writeVersion(version) {
  const edits = {
    'package.json': (content) => setJsonVersion(content, version),
    'package-lock.json': (content) => setLockVersion(content, version),
    'src-tauri/Cargo.toml': (content) => setCargoTomlVersion(content, version),
    'src-tauri/Cargo.lock': (content) => setCargoLockVersion(content, CRATE, version),
    'src-tauri/tauri.conf.json': (content) => setJsonVersion(content, version),
  };
  for (const [file, edit] of Object.entries(edits)) {
    const before = text(file);
    const after = edit(before);
    if (after !== before) writeFileSync(join(ROOT, file), after);
  }
}

function requireNotes(version) {
  const section = changelogSection(text('CHANGELOG.md'), version);
  if (section === null) stop(`CHANGELOG.md has no "## [${version}]" heading. Write the notes for this release first.`);
  if (section === '') stop(`CHANGELOG.md has nothing under "## [${version}]". Write the notes for this release first.`);
  const inApp = latestNoteVersion(text('src/app/release.ts'));
  if (inApp !== version) {
    stop(`The first entry of RELEASE_NOTES in src/app/release.ts is for ${inApp}, not ${version}. That list is what the app shows under "What's new".`);
  }
}

// --- State kept between release:cut and release:deploy ---

function loadState() {
  return existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : null;
}

function saveState(state) {
  mkdirSync(join(ROOT, '.release'), { recursive: true });
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
}

// --- A clean copy of the release to build from ---

function buildFolder(version) {
  return join(tmpdir(), `kmz-viewer-release-${version}`);
}

function removeBuildFolder(dir) {
  read('git', ['worktree', 'remove', '--force', dir]);
  rmSync(dir, { recursive: true, force: true });
  read('git', ['worktree', 'prune']);
}

// Installs and builds in the clean copy, then checks that the build is
// stamped with this exact commit and nothing else.
function build(dir, { version, commit, fullCheck }) {
  run('npm', ['ci'], { cwd: dir });
  run('npm', ['run', fullCheck ? 'ci' : 'build'], { cwd: dir });
  if (!buildMatches(dir, { version, commit })) {
    stop(`The build in ${dir} is not stamped as ${version} at ${commit.slice(0, 7)} with no other changes. See dist/version.json there.`);
  }
}

function buildMatches(dir, { version, commit }) {
  const file = join(dir, 'dist', 'version.json');
  if (!existsSync(file)) return false;
  const info = JSON.parse(readFileSync(file, 'utf8'));
  return info.version === version && info.commit === commit && info.modified === false;
}

// Returns a folder holding a finished build of the tagged commit, making one if needed.
function ensureBuild({ version, commit }) {
  const dir = buildFolder(version);
  if (commitOf('HEAD', { cwd: dir }) === commit && buildMatches(dir, { version, commit })) return dir;
  removeBuildFolder(dir);
  run('git', ['worktree', 'add', '--quiet', '--detach', dir, commit]);
  build(dir, { version, commit, fullCheck: false });
  return dir;
}

// --- Cloudflare ---

// Runs Wrangler from the given folder's own node_modules, so a release uses the
// Wrangler version pinned at its tag. RELEASE_WRANGLER points at a stand-in
// when rehearsing a release without a Cloudflare account.
function wrangler(args, { cwd = ROOT, quiet = false } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'kmz-viewer-wrangler-'));
  const records = join(folder, 'output.ndjson');
  const script = process.env.RELEASE_WRANGLER ?? join(cwd, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: records, WRANGLER_SEND_METRICS: 'false' },
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (!quiet) process.stdout.write(output);
  const written = existsSync(records) ? readFileSync(records, 'utf8') : '';
  rmSync(folder, { recursive: true, force: true });
  return { ok: result.status === 0, output, record: (type) => outputRecord(written, type) };
}

function requireCloudflareLogin() {
  // Quiet, because the answer includes the account's email address.
  if (!wrangler(['whoami', '--json'], { quiet: true }).ok) {
    stop('This computer is not signed in to Cloudflare. Run "npx wrangler login", then run this again.');
  }
}

function liveSite() {
  return siteUrl(text('wrangler.jsonc')) ?? stop('wrangler.jsonc has no custom domain under "routes".');
}

// --- Checking a deployed copy ---

// Asks a deployed copy which build it serves, and checks the basics. Keeps
// trying for waitMs, because a new address can take a minute to answer.
async function checkSite(base, { version, commit, live = false, waitMs = 0 }) {
  const deadline = Date.now() + waitMs;
  for (;;) {
    const problems = await siteProblems(base, { version, commit, live });
    if (!problems.length) break;
    if (Date.now() >= deadline) stop(`${base} did not pass:\n  ${problems.join('\n  ')}`);
    console.log(`  waiting for ${base} (${problems[0]})`);
    await sleep(5_000);
  }
  console.log(`  ${base} serves ${version} at ${commit.slice(0, 7)}.`);
}

async function siteProblems(base, { version, commit, live }) {
  const root = base.endsWith('/') ? base : `${base}/`;
  const problems = [];
  const get = async (address, options = {}) => {
    try {
      return await fetch(address, { cache: 'no-store', ...options });
    } catch (error) {
      problems.push(`${address} could not be reached (${error.cause?.code ?? error.message})`);
      return null;
    }
  };

  const stamp = await get(`${root}version.json`);
  if (stamp && !stamp.ok) problems.push(`version.json answered ${stamp.status}`);
  if (stamp?.ok) {
    const info = await stamp.json().catch(() => null);
    if (!info) problems.push('version.json is not JSON');
    else if (info.version !== version || info.commit !== commit) problems.push(`it serves ${info.version} at ${String(info.commit).slice(0, 7)}, not ${version} at ${commit.slice(0, 7)}`);
    else if (info.modified !== false) problems.push('the build had uncommitted changes');
  }

  const page = await get(root);
  if (page && !(page.ok && (page.headers.get('content-type') ?? '').includes('text/html'))) problems.push(`the start page answered ${page.status}`);

  const missing = await get(`${root}no-such-page-${Date.now()}`);
  if (missing && missing.status !== 404) problems.push(`a page that does not exist answered ${missing.status}, not 404`);

  if (live) {
    const plain = await get(root.replace(/^https:/, 'http:'), { redirect: 'manual' });
    const target = plain?.headers.get('location') ?? '';
    if (plain && !([301, 302, 307, 308].includes(plain.status) && target.startsWith('https://'))) {
      problems.push('http:// does not redirect to https:// (turn on "Always Use HTTPS" for the domain in Cloudflare)');
    }
  }
  return problems;
}

// Opens a deployed copy in a real browser at desktop and phone sizes.
function browserCheck(address) {
  run(process.execPath, ['scripts/browser-smoke.mjs'], { env: { ...process.env, SMOKE_URL: address } });
}

// --- The four steps ---

function prepare(version) {
  if (!isVersion(version)) stop('Give the new version, like this: npm run release:prepare -- 0.2.0');
  const tag = `v${version}`;
  requireBranch(DEV);
  const allowed = [...VERSION_FILES, ...NOTES_FILES];
  const others = changedFiles().filter((file) => !allowed.includes(file));
  if (others.length) {
    stop(`Commit or stash these first:\n  ${others.join('\n  ')}\nOnly ${NOTES_FILES.join(' and ')} may have open changes. They go into the release commit.`);
  }
  fetchRemote();
  if (commitOf(`${REMOTE}/${DEV}`) && !isAncestor(`${REMOTE}/${DEV}`, 'HEAD')) stop(`${DEV} is behind ${REMOTE}/${DEV}. Pull first.`);
  if (commitOf(`refs/tags/${tag}`) || tagIsOnRemote(tag)) stop(`${tag} already exists. Pick the next version.`);
  const current = currentVersion();
  if (compareVersions(version, current) < 0) stop(`${version} is older than the current version, ${current}.`);
  requireNotes(version);

  writeVersion(version);
  say('Running the full check (npm run ci).');
  run('npm', ['run', 'ci']);

  run('git', ['add', '--', ...VERSION_FILES, ...NOTES_FILES]);
  if (succeeds('git', ['diff', '--cached', '--quiet'])) {
    say(`Everything for ${tag} is already committed.`);
  } else {
    run('git', ['commit', '--quiet', '-m', `release: ${tag}`]);
  }
  // The check just ran, so the pre-push hook does not need to run it again.
  run('git', ['push', '--no-verify', REMOTE, DEV]);
  say(`${DEV} is ready for ${tag}. Next: npm run release:cut`);
}

async function cut() {
  requireBranch(DEV);
  requireCleanTree();
  const version = currentVersion();
  const tag = `v${version}`;
  const mismatches = versionMismatches(version);
  if (mismatches.length) stop(`The version is not the same everywhere:\n  ${mismatches.join('\n  ')}\nRun npm run release:prepare -- ${version}`);
  requireNotes(version);

  const saved = loadState();
  const state = saved?.tag === tag ? saved : { tag, version };
  if (state.deployed) stop(`${tag} is already live. To release again, prepare a new version.`);
  requireCloudflareLogin();
  fetchRemote();

  if (!tagIsOnRemote(tag)) {
    state.commit = mergeTagAndPush({ version, tag });
  } else {
    run('git', ['fetch', '--quiet', REMOTE, `+refs/tags/${tag}:refs/tags/${tag}`]);
    state.commit = commitOf(`refs/tags/${tag}`);
    if (!isAncestor(state.commit, `${REMOTE}/${MAIN}`)) stop(`${tag} is on ${REMOTE} but not on ${MAIN}. Sort that out by hand before releasing.`);
    say(`${tag} is already on ${REMOTE}. Picking up from there.`);
  }
  saveState(state);
  bringBranchesUpToDate(state.commit);

  if (!state.versionId && !state.firstDeploy) {
    const dir = ensureBuild(state);
    say('Uploading to Cloudflare. This does not change the live site.');
    const upload = wrangler(['versions', 'upload', '--tag', tag, '--message', `Release ${tag}`], { cwd: dir });
    if (upload.ok) {
      const record = upload.record('version-upload');
      if (!record?.version_id) stop('Wrangler uploaded a version but did not report its ID. Find it with "npx wrangler versions list".');
      state.versionId = record.version_id;
      state.previewUrl = record.preview_url ?? null;
    } else if (/does not yet exist/.test(upload.output)) {
      // Cloudflare has no Worker by this name yet, so there is nothing to
      // upload a version of. The first release creates it in release:deploy.
      state.firstDeploy = true;
    } else {
      stop(`The upload failed. ${tag} is already on ${REMOTE}, so fix what Wrangler reports and run npm run release:cut again. It picks up from the upload.`);
    }
    saveState(state);
  }

  if (state.firstDeploy) {
    say(`${tag} is tagged and built. This is the first release, so Cloudflare has nothing to preview yet.\nNext: npm run release:deploy creates the site and makes ${tag} live.`);
    return;
  }

  if (!state.previewChecked) {
    if (!state.previewUrl) {
      removeBuildFolder(buildFolder(version));
      stop(`Cloudflare gave no preview address for this version, so it was not checked.\nTo go live anyway: npm run release:deploy -- --skip-preview-check`);
    }
    say('Checking the uploaded version at its preview address.');
    await checkSite(state.previewUrl, { ...state, waitMs: 120_000 });
    browserCheck(state.previewUrl);
    state.previewChecked = true;
    saveState(state);
  }
  removeBuildFolder(buildFolder(version));
  say(`${tag} is uploaded and checked, but not live.\nPreview: ${state.previewUrl}\nNext: npm run release:deploy`);
}

// Merges dev into main in a separate clean folder, tags the result, checks it
// from a fresh install, and pushes main and the tag together. Nothing reaches
// the remote unless every step before the push passes.
function mergeTagAndPush({ version, tag }) {
  const head = commitOf('HEAD');
  if (commitOf(`${REMOTE}/${DEV}`) !== head) stop(`${DEV} is not pushed. Run npm run release:prepare -- ${version}, or push ${DEV}.`);
  if (!isAncestor(`${REMOTE}/${MAIN}`, head)) stop(`${MAIN} has commits that ${DEV} does not. Merge ${MAIN} into ${DEV}, then run this again.`);

  const dir = buildFolder(version);
  removeBuildFolder(dir);
  // A tag left by a run that stopped before the push was never shared.
  read('git', ['tag', '-d', tag]);
  run('git', ['worktree', 'add', '--quiet', '--detach', dir, `${REMOTE}/${MAIN}`]);
  try {
    run('git', ['merge', '--no-ff', '--quiet', '-m', `Release ${tag}`, head], { cwd: dir });
    const commit = commitOf('HEAD', { cwd: dir });
    run('git', ['tag', '-a', tag, '-m', `KMZ Viewer ${tag}`, commit]);
    say(`Checking ${tag} from a clean copy (npm ci, then npm run ci).`);
    build(dir, { version, commit, fullCheck: true });
    run('git', ['push', '--atomic', '--no-verify', REMOTE, `${commit}:refs/heads/${MAIN}`, `refs/tags/${tag}`]);
    return commit;
  } catch (error) {
    read('git', ['tag', '-d', tag]);
    removeBuildFolder(dir);
    if (error instanceof Stop) stop(`${error.message}\nNothing was pushed, and ${tag} was not created. Fix the problem on ${DEV} and run this again.`);
    throw error;
  }
}

// After a release, dev and the local main both sit on the release commit.
function bringBranchesUpToDate(commit) {
  if (!isAncestor(commit, 'HEAD')) {
    if (!succeeds('git', ['merge', '--ff-only', '--quiet', commit])) stop(`${DEV} has moved on since the release. Merge ${MAIN} into ${DEV} by hand.`);
  }
  if (commitOf('HEAD') === commit && commitOf(`${REMOTE}/${DEV}`) !== commit) {
    run('git', ['push', '--no-verify', REMOTE, DEV]);
  }
  const localMain = commitOf(`refs/heads/${MAIN}`);
  if (!localMain || isAncestor(localMain, commit)) read('git', ['branch', '-f', MAIN, commit]);
}

async function deploy(flags) {
  const state = loadState();
  if (!state) stop('No release is waiting. Run npm run release:cut first.');
  const { tag, version, commit } = state;
  if (!state.versionId && !state.firstDeploy) stop(`${tag} has not been uploaded. Run npm run release:cut.`);
  if (!succeeds('git', ['diff', '--quiet', tag, '--', 'wrangler.jsonc'])) {
    stop(`wrangler.jsonc here is not the one in ${tag}. Go back to the release commit, or cut a new release.`);
  }
  const site = liveSite();
  requireCloudflareLogin();

  if (!state.deployed) {
    if (state.firstDeploy) {
      const dir = ensureBuild(state);
      say(`Creating the site on Cloudflare and making ${tag} live.`);
      const created = wrangler(['deploy', '--tag', tag, '--message', `Release ${tag}`], { cwd: dir });
      if (!created.ok) stop('The deploy failed. Fix what Wrangler reports and run npm run release:deploy again.');
      state.versionId = created.record('deploy')?.version_id ?? null;
      removeBuildFolder(dir);
    } else {
      if (!state.previewChecked && !flags.includes('--skip-preview-check')) stop(`${tag} was not checked at its preview address. Run npm run release:cut again.`);
      say(`Making ${tag} live.`);
      const live = wrangler(['versions', 'deploy', `${state.versionId}@100%`, '--yes', '--message', `Release ${tag}`]);
      if (!live.ok) stop('The deploy failed. The live site is unchanged. Fix what Wrangler reports and run npm run release:deploy again.');
      // Applies the custom domain and the other "routes" settings.
      if (!wrangler(['triggers', 'deploy']).ok) stop(`${tag} is live, but the domain settings were not applied. Run "npx wrangler triggers deploy".`);
    }
    state.deployed = true;
    saveState(state);
  }

  say(`Checking ${site}. A new domain can take a few minutes.`);
  await checkSite(site, { version, commit, live: true, waitMs: 300_000 });
  browserCheck(site);
  publishGitHubRelease({ version, tag });
  say(`${tag} is live at ${site}.\nTo go back to the version before it: npx wrangler rollback`);
}

function publishGitHubRelease({ version, tag }) {
  const repo = githubRepo(read('git', ['remote', 'get-url', REMOTE]) ?? '');
  if (!repo) return say(`${REMOTE} is not on GitHub, so no GitHub release was made.`);
  if (!succeeds('gh', ['--version'])) return say(`The GitHub CLI is not installed, so no GitHub release was made. Make one for ${tag} on github.com/${repo}/releases.`);
  if (succeeds('gh', ['release', 'view', tag, '--repo', repo])) return;
  const folder = mkdtempSync(join(tmpdir(), 'kmz-viewer-notes-'));
  const notes = join(folder, 'notes.md');
  writeFileSync(notes, `${changelogSection(read('git', ['show', `${tag}:CHANGELOG.md`]) ?? '', version) ?? ''}\n`);
  const args = ['release', 'create', tag, '--repo', repo, '--verify-tag', '--title', `KMZ Viewer ${tag}`, '--notes-file', notes];
  if (isPrerelease(version)) args.push('--prerelease');
  const result = spawnSync('gh', args, { cwd: ROOT, stdio: 'inherit' });
  rmSync(folder, { recursive: true, force: true });
  if (result.status !== 0) say(`The site is live, but the GitHub release was not made. Run "gh auth status", then run npm run release:deploy again.`);
}

async function verify(versionArgument) {
  const version = versionArgument ?? currentVersion();
  if (!isVersion(version)) stop('Give a version like 0.2.0, or none to check the current one.');
  const commit = commitOf(`refs/tags/v${version}`);
  if (!commit) stop(`There is no tag v${version} here. Run "git fetch --tags", or name a released version: npm run release:verify -- 0.2.0`);
  const site = liveSite();
  await checkSite(site, { version, commit, live: true });
  browserCheck(site);
  say(`${site} is serving v${version}.`);
}

// --- Entry point ---

const [step, ...rest] = process.argv.slice(2);
try {
  if (step === 'prepare') prepare(rest[0]);
  else if (step === 'cut') await cut();
  else if (step === 'deploy') await deploy(rest);
  else if (step === 'verify') await verify(rest[0]);
  else stop('Use one of: prepare <version>, cut, deploy, verify. See docs/release.md.');
} catch (error) {
  if (!(error instanceof Stop)) throw error;
  console.error(`\nStopped: ${error.message}`);
  process.exitCode = 1;
}
