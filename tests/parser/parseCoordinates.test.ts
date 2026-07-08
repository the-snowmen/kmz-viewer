import { describe, expect, it } from 'vitest';
import { parseCoordinates } from '../../src/parser/parseCoordinates.ts';

describe('parseCoordinates', () => {
  it('parses lon,lat pairs', () => {
    expect(parseCoordinates('-122.0,37.0 -121.0,38.0')).toEqual([
      [-122, 37],
      [-121, 38],
    ]);
  });

  it('parses lon,lat,alt triples', () => {
    expect(parseCoordinates('10,20,30')).toEqual([[10, 20, 30]]);
  });

  it('tolerates arbitrary whitespace and newlines', () => {
    const text = `
      -1,1
      -2,2   -3,3
    `;
    expect(parseCoordinates(text)).toEqual([
      [-1, 1],
      [-2, 2],
      [-3, 3],
    ]);
  });

  it('drops malformed tuples', () => {
    expect(parseCoordinates('bad 1,2 ,, 3')).toEqual([[1, 2]]);
  });

  it('returns empty for empty input', () => {
    expect(parseCoordinates('')).toEqual([]);
    expect(parseCoordinates(undefined)).toEqual([]);
  });
});
