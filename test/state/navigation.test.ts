import { describe, expect, it } from 'vitest';
import { directionOf, parentOf, withinPanes, type Screen } from '../../src/state/ui.svelte';

// Which way a move between screens slides: deeper in from the right, back
// out to the left, and across with a cross-fade.

const shelf: Screen = { name: 'shelf' };
const trip: Screen = { name: 'trip', tripId: 't1' };
const booking: Screen = { name: 'trip', tripId: 't1', segmentId: 's1' };
const map: Screen = { name: 'trip', tripId: 't1', view: 'map' };
const other: Screen = { name: 'trip', tripId: 't2' };

describe('Moving between screens', () => {
  it('goes forward into a trip, and into a booking or a view of it', () => {
    expect(directionOf(shelf, trip)).toBe('forward');
    expect(directionOf(trip, booking)).toBe('forward');
    expect(directionOf(trip, map)).toBe('forward');
  });

  it('goes back the way it came', () => {
    expect(directionOf(booking, trip)).toBe('back');
    expect(directionOf(trip, shelf)).toBe('back');
    expect(directionOf(booking, shelf)).toBe('back');
  });

  it('goes across between screens at the same depth', () => {
    expect(directionOf(trip, other)).toBe('across');
    expect(directionOf(map, booking)).toBe('across');
    expect(directionOf(shelf, { name: 'people' })).toBe('forward');
  });

  it('back from a booking is its trip', () => {
    expect(parentOf(booking)).toEqual(trip);
  });

  it('on a wide screen, a booking opens, changes and closes beside its own trip', () => {
    const second: Screen = { name: 'trip', tripId: 't1', segmentId: 's2' };
    expect(withinPanes(trip, booking, true)).toBe(true);
    expect(withinPanes(booking, second, true)).toBe(true);
    expect(withinPanes(booking, trip, true)).toBe(true);
  });

  it('anything else is a move of the whole screen, and a phone never has panes', () => {
    expect(withinPanes(trip, booking, false)).toBe(false);
    expect(withinPanes(trip, map, true)).toBe(false);
    expect(withinPanes(booking, other, true)).toBe(false);
    expect(withinPanes(shelf, trip, true)).toBe(false);
  });
});
