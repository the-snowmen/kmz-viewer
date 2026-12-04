// Text helpers for scripts/release.mjs. Nothing here touches the disk, git or
// the network, so tests/release/ can check each one directly.

// Semantic versioning 2.0.0 without build metadata: 1.2.3 or 1.2.3-beta.1.
const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;

export function isVersion(version) {
  return typeof version === 'string' && VERSION_PATTERN.test(version);
}

export function isPrerelease(version) {
  return version.includes('-');
}

// Negative when a is older than b, positive when newer, 0 when equal.
export function compareVersions(a, b) {
  const [coreA, preA] = splitVersion(a);
  const [coreB, preB] = splitVersion(b);
  for (let i = 0; i < 3; i++) {
    if (coreA[i] !== coreB[i]) return coreA[i] - coreB[i];
  }
  // 1.0.0 is newer than 1.0.0-beta.1.
  if (!preA.length || !preB.length) return preB.length - preA.length;
  for (let i = 0; i < Math.min(preA.length, preB.length); i++) {
    const partA = preA[i];
    const partB = preB[i];
    if (partA === partB) continue;
    const numberA = /^\d+$/.test(partA);
    const numberB = /^\d+$/.test(partB);
    if (numberA && numberB) return Number(partA) - Number(partB);
    if (numberA !== numberB) return numberA ? -1 : 1; // numbers sort before words
    return partA < partB ? -1 : 1;
  }
  return preA.length - preB.length;
}

function splitVersion(version) {
  if (!isVersion(version)) throw new Error(`"${version}" is not a version like 1.2.3 or 1.2.3-beta.1`);
  const dash = version.indexOf('-');
  const core = (dash === -1 ? version : version.slice(0, dash)).split('.').map(Number);
  const pre = dash === -1 ? [] : version.slice(dash + 1).split('.');
  return [core, pre];
}

// --- Reading and writing the version in each file that holds a copy ---

// package.json and tauri.conf.json: the first "version" key is the app's.
const JSON_VERSION = /^(\s*"version":\s*")([^"]*)(")/m;

export function jsonVersion(text) {
  return JSON_VERSION.exec(text)?.[2] ?? null;
}

export function setJsonVersion(text, version) {
  if (!JSON_VERSION.test(text)) throw new Error('No "version" key found');
  return text.replace(JSON_VERSION, `$1${version}$3`);
}

// package-lock.json keeps the version twice: at the top and under packages[""].
export function lockVersions(text) {
  const lock = JSON.parse(text);
  return [lock.version ?? null, lock.packages?.['']?.version ?? null];
}

export function setLockVersion(text, version) {
  const lock = JSON.parse(text);
  lock.version = version;
  if (lock.packages?.['']) lock.packages[''].version = version;
  return `${JSON.stringify(lock, null, 2)}\n`;
}

// Cargo.toml: the version line inside [package], not a dependency's version.
const CARGO_TOML_VERSION = /(\[package\][^[]*?\nversion\s*=\s*")([^"]*)(")/;

export function cargoTomlVersion(text) {
  return CARGO_TOML_VERSION.exec(text)?.[2] ?? null;
}

export function setCargoTomlVersion(text, version) {
  if (!CARGO_TOML_VERSION.test(text)) throw new Error('No version found under [package]');
  return text.replace(CARGO_TOML_VERSION, `$1${version}$3`);
}

// Cargo.lock: the [[package]] entry with this crate's name.
function cargoLockPattern(name) {
  return new RegExp(`(\\[\\[package\\]\\]\\r?\\nname = "${name}"\\r?\\nversion = ")([^"]*)(")`);
}

export function cargoLockVersion(text, name) {
  return cargoLockPattern(name).exec(text)?.[2] ?? null;
}

export function setCargoLockVersion(text, name, version) {
  const pattern = cargoLockPattern(name);
  if (!pattern.test(text)) throw new Error(`No [[package]] entry named "${name}"`);
  return text.replace(pattern, `$1${version}$3`);
}

// --- Release notes ---

// The text under "## [1.2.3]" in CHANGELOG.md, up to the next version heading.
// Returns null when the heading is missing, '' when nothing is under it.
export function changelogSection(text, version) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) return null;
  let end = lines.findIndex((line, index) => index > start && /^## \[/.test(line));
  if (end === -1) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim();
}

// The version of the first (newest) entry in RELEASE_NOTES in src/app/release.ts.
export function latestNoteVersion(text) {
  const list = text.indexOf('RELEASE_NOTES');
  if (list === -1) return null;
  return /version:\s*'([^']*)'/.exec(text.slice(list))?.[1] ?? null;
}

// --- Wrangler ---

// wrangler.jsonc allows comments and trailing commas; JSON.parse does not.
export function parseJsonc(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];
    if (inString) {
      out += char;
      if (char === '\\') out += text[++i] ?? '';
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
      out += char;
    } else if (char === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (char === '/' && next === '*') {
      i = text.indexOf('*/', i + 2);
      if (i === -1) break;
      i++;
    } else {
      out += char;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

// The address of the live site, from the custom domain in wrangler.jsonc.
export function siteUrl(wranglerConfigText) {
  const route = parseJsonc(wranglerConfigText).routes?.find((entry) => entry.custom_domain);
  return route ? `https://${route.pattern}` : null;
}

// Wrangler writes one JSON record per line to WRANGLER_OUTPUT_FILE_PATH.
// Returns the last record of the given type, or null.
export function outputRecord(text, type) {
  let found = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      if (record.type === type) found = record;
    } catch {
      // not a record line
    }
  }
  return found;
}

// "owner/name" from a GitHub remote address, or null for any other remote.
export function githubRepo(remoteUrl) {
  return /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(remoteUrl.trim())?.[1] ?? null;
}
