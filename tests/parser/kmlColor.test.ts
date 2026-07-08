import { describe, expect, it } from 'vitest';
import { parseKmlColor, rgbaToCss } from '../../src/parser/kmlColor.ts';

describe('parseKmlColor', () => {
  it('parses aabbggrr order', () => {
    // KML color ff0000ff = alpha ff, blue 00, green 00, red ff -> opaque red.
    expect(parseKmlColor('ff0000ff')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
  });

  it('parses half-alpha and channel order', () => {
    // 7f00ff00 = alpha 7f (~0.498), blue 00, green ff, red 00 -> green @ ~0.5.
    const c = parseKmlColor('7f00ff00');
    expect(c).toBeDefined();
    expect(c!.r).toBe(0);
    expect(c!.g).toBe(255);
    expect(c!.b).toBe(0);
    expect(c!.a).toBeCloseTo(0.498, 2);
  });

  it('accepts a leading #', () => {
    expect(parseKmlColor('#ff0000ff')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
  });

  it('treats 6-digit hex as opaque rrggbb', () => {
    expect(parseKmlColor('ff8800')).toEqual({ r: 255, g: 136, b: 0, a: 1 });
  });

  it('returns undefined for empty or invalid input', () => {
    expect(parseKmlColor('')).toBeUndefined();
    expect(parseKmlColor(undefined)).toBeUndefined();
    expect(parseKmlColor('nothex!!')).toBeUndefined();
  });

  it('serializes to css rgba', () => {
    expect(rgbaToCss({ r: 255, g: 0, b: 0, a: 1 })).toBe('rgba(255, 0, 0, 1)');
  });
});
