// Opening a trip that is already on this phone, without losing what only this
// phone has. Waymark keeps no edit times, so a merge is a union by id: what
// the file adds is added, what both have takes the file's copy (it is what
// somebody sent as the newer one), and what only this phone has is kept.
// Replacing — the file's copy and nothing else — stays a choice beside it.

import { hasBudget, type TripCosts } from '../domain/model';
import type { TripBundle } from './trip-archive';

export interface MergeCount {
  added: number;
  changed: number;
  /** Only on this phone, and kept. */
  kept: number;
}

export interface MergePreview {
  bookings: MergeCount;
  /** Ideas, expenses, list lines, documents and travelers, together. */
  rest: MergeCount;
}

export function mergeBundles(
  here: TripBundle,
  file: TripBundle
): { bundle: TripBundle; preview: MergePreview } {
  const bookings = union(here.segments, file.segments);
  const ideas = union(here.ideas, file.ideas);
  const travelers = union(here.travelers, file.travelers);
  const costs = mergeCosts(here.costs, file.costs);
  const documents = file.documents ? union(here.documents ?? [], file.documents) : null;
  const checklist = file.checklist ? union(here.checklist ?? [], file.checklist) : null;
  const rest = [
    ideas.count,
    travelers.count,
    costs.count,
    documents?.count,
    checklist?.count
  ].reduce<MergeCount>(
    (sum, c) =>
      c ? { added: sum.added + c.added, changed: sum.changed + c.changed, kept: sum.kept + c.kept } : sum,
    { added: 0, changed: 0, kept: 0 }
  );
  return {
    bundle: {
      // The file's name and party; dates wide enough for every booking either side has.
      trip: {
        ...file.trip,
        startEpochMillis: Math.min(here.trip.startEpochMillis, file.trip.startEpochMillis),
        endEpochMillis: Math.max(here.trip.endEpochMillis, file.trip.endEpochMillis),
        archived: here.trip.archived
      },
      travelers: travelers.items,
      segments: bookings.items,
      ideas: ideas.items,
      costs: costs.costs,
      documents: documents?.items ?? here.documents ?? null,
      checklist: checklist?.items ?? here.checklist ?? null
    },
    preview: { bookings: bookings.count, rest }
  };
}

/** Whether opening [file] over [here] would change anything at all. */
export function changesAnything(preview: MergePreview): boolean {
  return preview.bookings.added + preview.bookings.changed + preview.rest.added + preview.rest.changed > 0;
}

function mergeCosts(
  here: TripCosts | null,
  file: TripCosts | null
): { costs: TripCosts | null; count: MergeCount | null } {
  if (!file) return { costs: here, count: null };
  if (!here) return { costs: file, count: { added: file.expenses.length, changed: 0, kept: 0 } };
  const expenses = union(here.expenses, file.expenses);
  // This phone's currency, and the rates and budget that go with it; the file's when this phone has none.
  const settleCurrency = here.settleCurrency ?? file.settleCurrency;
  const sameCurrency = settleCurrency === file.settleCurrency;
  const known = new Set(here.rates.map((r) => r.currency));
  return {
    costs: {
      settleCurrency,
      expenses: expenses.items,
      rates: sameCurrency ? [...here.rates, ...file.rates.filter((r) => !known.has(r.currency))] : here.rates,
      budget: hasBudget(here.budget) || !sameCurrency ? here.budget : file.budget
    },
    count: expenses.count
  };
}

/** This phone's items in their order with the file's copies in place, then the file's new ones. */
function union<T extends { id: string }>(
  here: readonly T[],
  file: readonly T[]
): { items: T[]; count: MergeCount } {
  const fromFile = new Map(file.map((item) => [item.id, item]));
  const mine = new Set(here.map((item) => item.id));
  let changed = 0;
  let kept = 0;
  const items = here.map((item) => {
    const theirs = fromFile.get(item.id);
    if (!theirs) {
      kept++;
      return item;
    }
    if (canonical(theirs) !== canonical(item)) changed++;
    return theirs;
  });
  const added = file.filter((item) => !mine.has(item.id));
  return { items: [...items, ...added], count: { added: added.length, changed, kept } };
}

/**
 * The item as text that does not depend on key order, on where it is stored
 * (its trip and position) or on a missing field written as null.
 */
function canonical(value: unknown): string {
  return JSON.stringify(value, (key, v: unknown) => {
    if (key === 'tripId' || key === 'position') return undefined;
    if (v === null) return undefined;
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))
      );
    }
    return v;
  });
}
