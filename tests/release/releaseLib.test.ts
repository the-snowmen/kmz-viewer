// @vitest-environment node
import { describe, expect, it } from 'vitest';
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
  parseJsonc,
  setCargoLockVersion,
  setCargoTomlVersion,
  setJsonVersion,
  setLockVersion,
  siteUrl,
} from '../../scripts/release-lib.mjs';

describe('versions', () => {
  it('accepts releases and pre-releases only', () => {
    expect(['0.2.0', '1.0.0', '0.2.0-beta.1', '10.20.30-rc.2'].every(isVersion)).toBe(true);
    expect(['v0.2.0', '0.2', '0.2.0.1', '01.2.0', '0.2.0-', '0.2.0+build', '', undefined].some(isVersion)).toBe(false);
    expect(isPrerelease('0.2.0-beta.1')).toBe(true);
    expect(isPrerelease('0.2.0')).toBe(false);
  });

  it('orders versions the way semantic versioning does', () => {
    const ordered = ['0.1.0-beta.2', '0.1.0-beta.10', '0.1.0-rc.1', '0.1.0', '0.1.1', '0.2.0-alpha', '0.2.0-alpha.1', '0.2.0', '1.0.0'];
    const shuffled = [ordered[4], ordered[8], ordered[0], ordered[6], ordered[2], ordered[7], ordered[1], ordered[5], ordered[3]] as string[];
    expect(shuffled.sort(compareVersions)).toEqual(ordered);
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0);
    expect(() => compareVersions('0.2', '0.2.0')).toThrow();
  });
});

describe('version files', () => {
  it('changes only the app version in package.json', () => {
    const before = '{\n  "name": "app",\n  "version": "0.1.0",\n  "dependencies": {\n    "x": { "version": "9.9.9" }\n  }\n}\n';
    const after = setJsonVersion(before, '0.2.0');
    expect(jsonVersion(after)).toBe('0.2.0');
    expect(after).toBe(before.replace('0.1.0', '0.2.0'));
    expect(() => setJsonVersion('{}', '0.2.0')).toThrow();
  });

  it('changes both copies in package-lock.json and leaves dependencies alone', () => {
    const before = `${JSON.stringify({ name: 'app', version: '0.1.0', packages: { '': { name: 'app', version: '0.1.0' }, 'node_modules/x': { version: '0.1.0' } } }, null, 2)}\n`;
    const after = setLockVersion(before, '0.2.0');
    expect(lockVersions(after)).toEqual(['0.2.0', '0.2.0']);
    expect(JSON.parse(after).packages['node_modules/x'].version).toBe('0.1.0');
  });

  it('changes the package version in Cargo.toml, not a dependency version', () => {
    const before = '[package]\nname = "kmz-viewer"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\ntauri = { version = "2", features = [] }\n';
    const after = setCargoTomlVersion(before, '0.2.0-beta.1');
    expect(cargoTomlVersion(after)).toBe('0.2.0-beta.1');
    expect(after).toBe(before.replace('"0.1.0"', '"0.2.0-beta.1"'));
    expect(() => setCargoTomlVersion('[dependencies]\nversion = "1"\n', '0.2.0')).toThrow();
  });

  it('changes only this crate in Cargo.lock', () => {
    const before = '[[package]]\nname = "kmz"\nversion = "0.1.0"\n\n[[package]]\nname = "kmz-viewer"\nversion = "0.1.0"\ndependencies = [\n "serde",\n]\n\n[[package]]\nname = "serde"\nversion = "0.1.0"\n';
    const after = setCargoLockVersion(before, 'kmz-viewer', '0.2.0');
    expect(cargoLockVersion(after, 'kmz-viewer')).toBe('0.2.0');
    expect(cargoLockVersion(after, 'kmz')).toBe('0.1.0');
    expect(cargoLockVersion(after, 'serde')).toBe('0.1.0');
    expect(() => setCargoLockVersion(before, 'missing', '0.2.0')).toThrow();
  });
});

describe('release notes', () => {
  const changelog = '# Changelog\n\nIntro.\n\n## [0.2.0] — 2026-12-10\n\n### Added\n\n- One thing.\n\n## [0.2.0-beta.1] — 2026-12-05\n\n## [0.1.0] — 2026-07-18\n\n- Older.\n';

  it('returns the notes under one version heading', () => {
    expect(changelogSection(changelog, '0.2.0')).toBe('### Added\n\n- One thing.');
    expect(changelogSection(changelog, '0.1.0')).toBe('- Older.');
  });

  it('tells a missing heading from an empty one', () => {
    expect(changelogSection(changelog, '0.3.0')).toBeNull();
    expect(changelogSection(changelog, '0.2.0-beta.1')).toBe('');
  });

  it('finds the newest entry of RELEASE_NOTES', () => {
    const source = "export const APP_VERSION: string = __APP_VERSION__;\nexport interface ReleaseNote {\n  version: string;\n}\nexport const RELEASE_NOTES: ReleaseNote[] = [\n  {\n    version: '0.2.0',\n  },\n  {\n    version: '0.1.0',\n  },\n];\n";
    expect(latestNoteVersion(source)).toBe('0.2.0');
    expect(latestNoteVersion('export const x = 1;')).toBeNull();
  });
});

describe('Wrangler files', () => {
  const config = '{\n  // Served at https://example.test\n  "name": "app", /* the Worker */\n  "routes": [{ "pattern": "maps.example.test", "custom_domain": true }],\n  "note": "a // b",\n}\n';

  it('reads a config file with comments and trailing commas', () => {
    expect(parseJsonc(config)).toEqual({ name: 'app', routes: [{ pattern: 'maps.example.test', custom_domain: true }], note: 'a // b' });
  });

  it('finds the live address from the custom domain', () => {
    expect(siteUrl(config)).toBe('https://maps.example.test');
    expect(siteUrl('{ "name": "app" }')).toBeNull();
  });

  it('reads the last record of a type from the output file', () => {
    const output = '{"type":"wrangler-session","version":1}\n{"type":"version-upload","version_id":"old"}\nnot json\n{"type":"version-upload","version_id":"new","preview_url":"https://new-app.example.workers.dev"}\n';
    expect(outputRecord(output, 'version-upload')).toMatchObject({ version_id: 'new', preview_url: 'https://new-app.example.workers.dev' });
    expect(outputRecord(output, 'deploy')).toBeNull();
  });
});

describe('githubRepo', () => {
  it('reads owner/name from a GitHub address', () => {
    expect(githubRepo('https://github.com/the-snowmen/kmz-viewer.git')).toBe('the-snowmen/kmz-viewer');
    expect(githubRepo('git@github.com:the-snowmen/kmz-viewer.git\n')).toBe('the-snowmen/kmz-viewer');
    expect(githubRepo('https://github.com/the-snowmen/kmz-viewer')).toBe('the-snowmen/kmz-viewer');
  });

  it('returns null for any other remote', () => {
    expect(githubRepo('/tmp/scratch/origin.git')).toBeNull();
    expect(githubRepo('https://example.test/the-snowmen/kmz-viewer.git')).toBeNull();
  });
});
