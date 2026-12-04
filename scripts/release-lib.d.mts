// Types for release-lib.mjs, so the tests in tests/release/ type check.
export function isVersion(version: unknown): version is string;
export function isPrerelease(version: string): boolean;
export function compareVersions(a: string, b: string): number;
export function jsonVersion(text: string): string | null;
export function setJsonVersion(text: string, version: string): string;
export function lockVersions(text: string): [string | null, string | null];
export function setLockVersion(text: string, version: string): string;
export function cargoTomlVersion(text: string): string | null;
export function setCargoTomlVersion(text: string, version: string): string;
export function cargoLockVersion(text: string, name: string): string | null;
export function setCargoLockVersion(text: string, name: string, version: string): string;
export function changelogSection(text: string, version: string): string | null;
export function latestNoteVersion(text: string): string | null;
export function parseJsonc(text: string): Record<string, unknown>;
export function siteUrl(wranglerConfigText: string): string | null;
export function outputRecord(text: string, type: string): Record<string, unknown> | null;
export function githubRepo(remoteUrl: string): string | null;
