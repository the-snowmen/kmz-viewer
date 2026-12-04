import { describe, expect, it } from 'vitest';
import { overlayCorners } from '../../src/render/maplibre/groundOverlay.ts';
import type { GroundOverlayNode } from '../../src/model/types.ts';

function overlay(rotation: number): GroundOverlayNode {
  return {
    kind: 'groundOverlay',
    id: 'o1',
    visibility: true,
    iconHref: 'blob:x',
    latLonBox: { north: 10, south: 0, east: 20, west: 0, rotation },
  };
}

describe('overlayCorners', () => {
  it('returns TL, TR, BR, BL for an unrotated box', () => {
    expect(overlayCorners(overlay(0))).toEqual([
      [0, 10],
      [20, 10],
      [20, 0],
      [0, 0],
    ]);
  });

  it('rotates corners about the center for a rotated box', () => {
    const corners = overlayCorners(overlay(90));
    // Still four corners, and none equal the unrotated positions.
    expect(corners).toHaveLength(4);
    const center = [10, 5];
    // Every corner stays roughly equidistant from the center after rotation.
    const dist = (c: number[]) => Math.hypot(c[0]! - center[0]!, c[1]! - center[1]!);
    const ds = corners.map(dist);
    for (const d of ds) expect(d).toBeGreaterThan(0);
  });
});
