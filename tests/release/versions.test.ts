// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_VERSION, RELEASE_NOTES } from '../../src/app/release.ts';
import { cargoLockVersion, cargoTomlVersion, changelogSection, isVersion, jsonVersion, lockVersions } from '../../scripts/release-lib.mjs';

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

describe('the version number', () => {
  const version = jsonVersion(read('package.json'));

  it('is a valid version', () => {
    expect(isVersion(version)).toBe(true);
  });

  it('is the same in every file that holds a copy', () => {
    expect({
      'package-lock.json': lockVersions(read('package-lock.json')),
      'src-tauri/Cargo.toml': cargoTomlVersion(read('src-tauri/Cargo.toml')),
      'src-tauri/Cargo.lock': cargoLockVersion(read('src-tauri/Cargo.lock'), 'kmz-viewer'),
      'src-tauri/tauri.conf.json': jsonVersion(read('src-tauri/tauri.conf.json')),
    }).toEqual({
      'package-lock.json': [version, version],
      'src-tauri/Cargo.toml': version,
      'src-tauri/Cargo.lock': version,
      'src-tauri/tauri.conf.json': version,
    });
  });

  it('is the version the app shows', () => {
    expect(APP_VERSION).toBe(version);
  });

  it('has release notes in the app and in CHANGELOG.md', () => {
    expect(RELEASE_NOTES[0]?.version).toBe(version);
    expect(changelogSection(read('CHANGELOG.md'), version ?? '')).toBeTruthy();
  });
});
