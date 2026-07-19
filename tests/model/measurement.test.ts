import { describe, expect, it } from 'vitest';
import { MeasurementSession } from '../../src/model/measurement.ts';

describe('MeasurementSession', () => {
  it('collects and finishes a distance measurement', () => {
    const session = new MeasurementSession();
    session.setMode('distance');
    session.add([1, 2]);
    expect(session.finish().finished).toBe(false);
    session.add([3, 4]);

    expect(session.finish()).toEqual({
      mode: 'distance',
      coordinates: [
        [1, 2],
        [3, 4],
      ],
      finished: true,
    });
  });

  it('requires three vertices to finish an area', () => {
    const session = new MeasurementSession();
    session.setMode('area');
    session.add([0, 0]);
    session.add([1, 0]);
    expect(session.finish().finished).toBe(false);
    session.add([1, 1]);

    expect(session.finish().finished).toBe(true);
  });

  it('starts a fresh measurement after a finished result is clicked', () => {
    const session = new MeasurementSession();
    session.setMode('distance');
    session.add([0, 0]);
    session.add([1, 0]);
    session.finish();

    expect(session.add([5, 5])).toEqual({
      mode: 'distance',
      coordinates: [[5, 5]],
      finished: false,
    });
  });

  it('undoes, clears, and resets when the mode changes', () => {
    const session = new MeasurementSession();
    session.setMode('distance');
    session.add([0, 0]);
    session.add([1, 0]);
    expect(session.undo().coordinates).toEqual([[0, 0]]);
    expect(session.clear().coordinates).toEqual([]);
    session.add([2, 2]);
    expect(session.setMode('area').coordinates).toEqual([]);
    expect(session.setMode(null)).toEqual({ mode: null, coordinates: [], finished: false });
  });

  it('does not expose mutable coordinate state', () => {
    const session = new MeasurementSession();
    session.setMode('distance');
    session.add([1, 2]);
    const state = session.state;
    state.coordinates[0]![0] = 99;

    expect(session.state.coordinates).toEqual([[1, 2]]);
  });
});
