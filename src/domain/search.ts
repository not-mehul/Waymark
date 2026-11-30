// Finding something across every trip: the hotel in Lisbon two years ago,
// a confirmation code read out on the phone, the flight with BA in it, the
// restaurant someone saved as an idea, the taxi in last spring's costs, or a
// traveler by a loyalty number. Every word typed has to appear somewhere on
// the thing (accents and case aside); trips match on their name and where
// they went.

import {
  designator,
  destinationOf,
  EXPENSE_CATEGORY_LABEL,
  formatMoney,
  IDEA_KIND_TEXT,
  segmentStart,
  segmentTitle,
  type Expense,
  type Idea,
  type Place,
  type Segment,
  type Traveler,
  type Trip,
  type TripCosts
} from './model';
import { startOfDay } from './time';

export interface Searchable {
  trip: Trip;
  segments: readonly Segment[];
  ideas?: readonly Idea[];
  costs?: TripCosts | null;
  travelers?: readonly Traveler[];
}

export type SearchKind = 'TRIP' | 'BOOKING' | 'IDEA' | 'EXPENSE' | 'TRAVELER';

export interface SearchHit {
  kind: SearchKind;
  /** The trip it is on; for a traveler, the latest trip they are on. */
  tripId: string;
  tripName: string;
  /** The booking, idea, expense or traveler; null for the trip itself. */
  itemId: string | null;
  /** The booking's id, kept for a hit that is one; null otherwise. */
  segmentId: string | null;
  title: string;
  /** A short line about it beyond its date: "Idea · Eat", "£24.00 · Food and drink". */
  about: string | null;
  /** Epoch millis of the booking (or the trip's start), for its date line. */
  atMillis: number;
  zoneId: string;
}

export const MAX_HITS = 60;

export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const placeWords = (p: Place) => [p.name, p.code ?? '', p.city, p.country, p.address ?? ''];

function segmentText(s: Segment): string {
  const words: string[] = [segmentTitle(s), s.confirmationCode ?? '', s.bookedWith ?? '', s.note ?? ''];
  words.push(...placeWords(s.origin));
  if (destinationOf(s) !== s.origin) words.push(...placeWords(destinationOf(s)));
  switch (s.kind) {
    case 'FLIGHT':
      words.push(
        designator(s),
        `${s.carrierCode} ${s.flightNumber}`,
        s.operatedBy ?? '',
        ...Object.values(s.ticketNumbers),
        ...Object.values(s.seats)
      );
      break;
    case 'LODGING':
      words.push(s.propertyName, s.roomDescription ?? '', s.checkInNote ?? '');
      break;
    case 'GROUND':
      words.push(s.mode.replace(/_/g, ' '), s.provider ?? '', s.pickupInstruction ?? '');
      break;
    case 'EXPERIENCE':
      words.push(s.name, s.category, s.curatedBy ?? '');
      break;
  }
  return fold(words.join(' \u0000 '));
}

function ideaText(i: Idea): string {
  const words = [i.title, i.city, i.note ?? '', i.bestTime ?? '', IDEA_KIND_TEXT[i.kind].label];
  if (i.place) words.push(...placeWords(i.place));
  return fold(words.join(' \u0000 '));
}

function expenseText(e: Expense): string {
  return fold([e.description, EXPENSE_CATEGORY_LABEL[e.category], formatMoney(e.amount)].join(' \u0000 '));
}

function travelerText(t: Traveler): string {
  return fold(
    [
      t.fullName,
      t.nickname ?? '',
      t.contactPhone ?? '',
      t.mealPreference ?? '',
      ...t.loyaltyRefs,
      ...t.identityDocs.map((d) => d.label)
    ].join(' \u0000 ')
  );
}

/** Travelers first; then newest trips first, and inside a trip, bookings in time order, ideas, then costs. */
export function searchTrips(trips: readonly Searchable[], query: string): SearchHit[] {
  const terms = fold(query)
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (terms.length === 0 || terms.join('').length < 2) return [];
  const matches = (text: string) => terms.every((t) => text.includes(t));
  const hits: SearchHit[] = [];
  const ordered = [...trips].sort((a, b) => b.trip.startEpochMillis - a.trip.startEpochMillis);

  // Each person once, under the latest trip they are on.
  const seen = new Set<string>();
  for (const { trip, travelers = [] } of ordered) {
    for (const t of travelers) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      if (!matches(travelerText(t))) continue;
      hits.push({
        kind: 'TRAVELER',
        tripId: trip.id,
        tripName: trip.name,
        itemId: t.id,
        segmentId: null,
        title: t.fullName,
        about: t.loyaltyRefs.length > 0 ? t.loyaltyRefs.join(', ') : null,
        atMillis: trip.startEpochMillis,
        zoneId: trip.homeZoneId
      });
    }
  }

  for (const { trip, segments, ideas = [], costs } of ordered) {
    const tripText = fold(`${trip.name} ${trip.destinationSummary}`);
    const tripMatched = matches(tripText);
    if (tripMatched) {
      hits.push({
        kind: 'TRIP',
        tripId: trip.id,
        tripName: trip.name,
        itemId: null,
        segmentId: null,
        title: trip.name,
        about: null,
        atMillis: trip.startEpochMillis,
        zoneId: trip.homeZoneId
      });
    }
    for (const s of [...segments].sort((a, b) => a.startEpochMillis - b.startEpochMillis)) {
      const own = segmentText(s);
      // A trip's name counts for its bookings too: "lisbon hotel" finds the
      // hotel on the Lisbon trip. A trip found by name alone lists itself once.
      if (!matches(own) && (tripMatched || !matches(`${tripText} ${own}`))) continue;
      hits.push({
        kind: 'BOOKING',
        tripId: trip.id,
        tripName: trip.name,
        itemId: s.id,
        segmentId: s.id,
        title: segmentTitle(s),
        about: null,
        atMillis: s.startEpochMillis,
        zoneId: segmentStart(s).timeZoneId
      });
    }
    // Ideas and costs only by their own words: a trip found by name already lists itself.
    for (const i of ideas) {
      if (!matches(ideaText(i))) continue;
      hits.push({
        kind: 'IDEA',
        tripId: trip.id,
        tripName: trip.name,
        itemId: i.id,
        segmentId: null,
        title: i.title,
        about: `Idea · ${IDEA_KIND_TEXT[i.kind].label}${i.city ? ` · ${i.city}` : ''}`,
        atMillis: i.plannedDate
          ? startOfDay(i.plannedDate, trip.homeZoneId).epochMilliseconds
          : trip.startEpochMillis,
        zoneId: trip.homeZoneId
      });
    }
    for (const e of costs?.expenses ?? []) {
      if (!matches(expenseText(e))) continue;
      hits.push({
        kind: 'EXPENSE',
        tripId: trip.id,
        tripName: trip.name,
        itemId: e.id,
        segmentId: null,
        title: e.description,
        about: `${formatMoney(e.amount)} · ${EXPENSE_CATEGORY_LABEL[e.category]}`,
        atMillis: startOfDay(e.spentOn, trip.homeZoneId).epochMilliseconds,
        zoneId: trip.homeZoneId
      });
    }
    if (hits.length >= MAX_HITS) break;
  }
  return hits.slice(0, MAX_HITS);
}
