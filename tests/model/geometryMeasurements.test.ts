import { describe, expect, it } from 'vitest';
import { measureGeometry } from '../../src/model/geometryMeasurements.ts';
import type { Geometry, Position } from '../../src/model/types.ts';

describe('measureGeometry', () => {
  it('measures a geodesic line length', () => {
    const result = measureGeometry({
      type: 'LineString',
      coordinates: [
        [0, 0],
        [1, 0],
      ],
    });

    expect(result.lineLengthMeters).toBeCloseTo(111_195, -1);
    expect(result.perimeterMeters).toBe(0);
    expect(result.areaSquareMeters).toBe(0);
  });

  it('takes the short route across the antimeridian', () => {
    const result = measureGeometry({
      type: 'LineString',
      coordinates: [
        [179, 0],
        [-179, 0],
      ],
    });

    expect(result.lineLengthMeters).toBeCloseTo(222_390, -1);
  });

  it('measures polygon perimeter and subtracts holes from area', () => {
    const outer: Position[] = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [0, 0],
    ];
    const hole: Position[] = [
      [0.5, 0.5],
      [1.5, 0.5],
      [1.5, 1.5],
      [0.5, 1.5],
      [0.5, 0.5],
    ];
    const polygon: Geometry = { type: 'Polygon', coordinates: [outer, hole] };
    const outerOnly = measureGeometry({ type: 'Polygon', coordinates: [outer] });
    const holeOnly = measureGeometry({ type: 'Polygon', coordinates: [hole] });
    const result = measureGeometry(polygon);

    expect(result.perimeterMeters).toBeCloseTo(
      outerOnly.perimeterMeters + holeOnly.perimeterMeters,
      6,
    );
    expect(result.areaSquareMeters).toBeCloseTo(
      outerOnly.areaSquareMeters - holeOnly.areaSquareMeters,
      3,
    );
  });

  it('closes an unclosed polygon ring for perimeter calculations', () => {
    const openRing: Position[] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const closedRing: Position[] = [...openRing, openRing[0]!];

    expect(
      measureGeometry({ type: 'Polygon', coordinates: [openRing] }).perimeterMeters,
    ).toBeCloseTo(
      measureGeometry({ type: 'Polygon', coordinates: [closedRing] }).perimeterMeters,
      6,
    );
  });

  it('aggregates line and polygon measurements in MultiGeometry', () => {
    const line: Geometry = {
      type: 'LineString',
      coordinates: [
        [0, 0],
        [1, 0],
      ],
    };
    const polygon: Geometry = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
          [0, 0],
        ],
      ],
    };
    const result = measureGeometry({
      type: 'MultiGeometry',
      geometries: [line, polygon, { type: 'Point', coordinates: [0, 0] }],
    });

    expect(result.lineLengthMeters).toBe(measureGeometry(line).lineLengthMeters);
    expect(result.perimeterMeters).toBe(measureGeometry(polygon).perimeterMeters);
    expect(result.areaSquareMeters).toBe(measureGeometry(polygon).areaSquareMeters);
  });
});
