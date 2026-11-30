import { describe, expect, it } from 'vitest';
import { expense, tripCosts, type Segment } from '../../src/domain/model';
import { changesAnything, mergeBundles } from '../../src/share/import-merge';
import type { TripBundle } from '../../src/share/trip-archive';
import { date, sample } from '../helpers';

const base = (): TripBundle => {
  const s = sample();
  return { ...s, costs: tripCosts(), documents: [], checklist: [] };
};

describe('Merging a trip on import', () => {
  it('the same trip again changes nothing', () => {
    const here = base();
    const { preview } = mergeBundles(here, { ...here, segments: here.segments.map((s) => ({ ...s })) });
    expect(changesAnything(preview)).toBe(false);
    expect(preview.bookings).toEqual({ added: 0, changed: 0, kept: 0 });
  });

  it('adds what the file has, takes its copy of a booking both have, and keeps what only this phone has', () => {
    const here = base();
    const mine: Segment = { ...here.segments[0]!, id: 'seg-only-here', note: 'Mine' };
    here.segments = [...here.segments, mine];
    const file = base();
    const changed = { ...file.segments[1]!, note: 'Seat changed to 12A' };
    const added: Segment = { ...file.segments[0]!, id: 'seg-only-there' };
    file.segments = [file.segments[0]!, changed, ...file.segments.slice(2), added];
    file.trip = { ...file.trip, name: 'London and Paris, again' };

    const { bundle, preview } = mergeBundles(here, file);
    expect(preview.bookings).toEqual({ added: 1, changed: 1, kept: 1 });
    expect(bundle.segments.map((s) => s.id)).toContain('seg-only-here');
    expect(bundle.segments.map((s) => s.id)).toContain('seg-only-there');
    expect(bundle.segments.find((s) => s.id === changed.id)!.note).toBe('Seat changed to 12A');
    expect(bundle.trip.name).toBe('London and Paris, again');
    expect(changesAnything(preview)).toBe(true);
  });

  it('expenses are merged by id, and this phone keeps its currency', () => {
    const here = base();
    const lunch = expense({
      id: 'exp-1',
      tripId: here.trip.id,
      description: 'Lunch',
      amount: { minor: 2400, currency: 'GBP' },
      paidBy: 'trav-mara',
      spentOn: date(2026, 5, 15)
    });
    here.costs = tripCosts({ settleCurrency: 'USD', expenses: [lunch] });
    const file = base();
    const taxi = { ...lunch, id: 'exp-2', description: 'Taxi' };
    file.costs = tripCosts({ settleCurrency: 'EUR', expenses: [taxi] });
    const { bundle, preview } = mergeBundles(here, file);
    expect(bundle.costs!.settleCurrency).toBe('USD');
    expect(bundle.costs!.expenses.map((e) => e.id)).toEqual(['exp-1', 'exp-2']);
    expect(preview.rest.added).toBe(1);
    expect(preview.rest.kept).toBeGreaterThanOrEqual(1);
  });

  it('a file that says nothing about costs leaves them as they are', () => {
    const here = base();
    here.costs = tripCosts({ settleCurrency: 'USD' });
    const file = { ...base(), costs: null, documents: null, checklist: null };
    const { bundle } = mergeBundles(here, file);
    expect(bundle.costs!.settleCurrency).toBe('USD');
    expect(bundle.documents).toEqual([]);
  });
});
