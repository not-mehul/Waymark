// Where the party sleeps. A trip of flights, trains and dinners can still
// leave a run of nights with no bed booked, and two hotels can quietly hold
// the same night; the timeline should say so before the front desk does.
//
// A night is read at 02:00 on the clock of wherever the trip is: asleep in a
// stay, on an overnight flight or train, or nowhere. Only the stretch from
// the first booking to the last is read, so the nights at home either side
// are not counted.

import { chronological, placeZone, type Lodging, type Place, type Segment } from './model';
import { daysBetween, localTime, zonedAt, zonedOf, type LocalDate } from './time';
import { whereaboutsAt } from './whereabouts';

/** The hour a night is read at: asleep, wherever that is. */
const NIGHT = localTime(2);
/** Where a run of unbooked nights sits among the bookings: the evening of its first night. */
const EVENING = localTime(22);
/** A guard for a trip with a booking decades away. */
const MOST_NIGHTS = 400;

/** Nights in a row the trip spends in one place with nowhere booked to sleep. */
export interface UnbookedNights {
  /** Where the trip is those nights: the place the last booking before them ended. */
  place: Place;
  /** The evening the first of the nights starts on, on that place's clock. */
  firstNight: LocalDate;
  nights: number;
  zoneId: string;
  /** Where the run is ordered among the bookings: that evening, or just after a later arrival. */
  atMillis: number;
}

/** Two stays booked for the same night by the same people. */
export interface StayClash {
  first: Lodging;
  second: Lodging;
  /** The first night both hold, on the second stay's clock. */
  firstNight: LocalDate;
  nights: number;
  /** Just after the second stay's check-in. */
  atMillis: number;
}

/** A booking somebody sleeps through: a stay, or an overnight flight or train. */
function sleptThrough(s: Segment, atMillis: number): boolean {
  return s.kind !== 'EXPERIENCE' && s.startEpochMillis <= atMillis && atMillis <= s.endEpochMillis;
}

/** One city counts as one place, whether the trip arrived at its airport or its station. */
const placeKey = (p: Place) => `${(p.city || p.name).trim().toLowerCase()}|${p.country}`;

/**
 * Every run of nights between the first booking and the last that no stay,
 * flight or train covers. A trip of bookings only (a dinner, a show) is not
 * one that needs a bed, and has none.
 */
export function unbookedNights(segments: readonly Segment[]): UnbookedNights[] {
  const ordered = chronological(segments);
  if (!ordered.some((s) => s.kind !== 'EXPERIENCE')) return [];
  const windowStart = ordered[0]!.startEpochMillis;
  const windowEnd = Math.max(...ordered.map((s) => s.endEpochMillis));

  const runs: UnbookedNights[] = [];
  let zone = ordered[0]!.startZoneId;
  let evening = zonedAt(windowStart, zone).toPlainDate();
  for (let i = 0; i < MOST_NIGHTS; i++, evening = evening.add({ days: 1 })) {
    let at = zonedOf(evening.add({ days: 1 }), NIGHT, zone).epochMilliseconds;
    const here = whereaboutsAt(ordered, at);
    // Read the night on the clock of where the trip is by then.
    if (here && placeZone(here) !== zone) {
      zone = placeZone(here);
      at = zonedOf(evening.add({ days: 1 }), NIGHT, zone).epochMilliseconds;
    }
    if (at > windowEnd) break;
    if (at < windowStart || !here || ordered.some((s) => sleptThrough(s, at))) continue;

    const last = runs.at(-1);
    if (
      last &&
      placeKey(last.place) === placeKey(here) &&
      daysBetween(last.firstNight, evening) === last.nights
    ) {
      last.nights++;
      continue;
    }
    const arrived = Math.max(
      ...ordered.filter((s) => s.endEpochMillis <= at).map((s) => s.endEpochMillis),
      windowStart
    );
    runs.push({
      place: here,
      firstNight: evening,
      nights: 1,
      zoneId: zone,
      atMillis: Math.max(zonedOf(evening, EVENING, zone).epochMilliseconds, arrived + 1)
    });
  }
  return runs;
}

/** The evenings a stay holds, each read at 02:00 the next morning on its clock. */
export function nightsHeld(l: Lodging): LocalDate[] {
  const zone = l.startZoneId;
  const held: LocalDate[] = [];
  let evening = zonedAt(l.startEpochMillis, zone).toPlainDate();
  for (let i = 0; i < MOST_NIGHTS; i++, evening = evening.add({ days: 1 })) {
    const at = zonedOf(evening.add({ days: 1 }), NIGHT, zone).epochMilliseconds;
    if (at > l.endEpochMillis) break;
    if (at >= l.startEpochMillis) held.push(evening);
  }
  return held;
}

/** Two bookings for at least one of the same people. An empty list is the whole party. */
function shareTravelers(a: Segment, b: Segment): boolean {
  return (
    a.travelerIds.length === 0 ||
    b.travelerIds.length === 0 ||
    a.travelerIds.some((id) => b.travelerIds.includes(id))
  );
}

/**
 * Every pair of stays that hold a night in common for someone in both.
 * When the party splits across two hotels, each with its own people, that
 * is not a clash.
 */
export function stayClashes(segments: readonly Segment[]): StayClash[] {
  const stays = chronological(segments.filter((s): s is Lodging => s.kind === 'LODGING'));
  const clashes: StayClash[] = [];
  for (let i = 0; i < stays.length; i++) {
    for (let j = i + 1; j < stays.length; j++) {
      const [first, second] = [stays[i]!, stays[j]!];
      if (!shareTravelers(first, second)) continue;
      const theirs = new Set(nightsHeld(first).map((d) => d.toString()));
      const both = nightsHeld(second).filter((d) => theirs.has(d.toString()));
      if (both.length === 0) continue;
      clashes.push({
        first,
        second,
        firstNight: both[0]!,
        nights: both.length,
        atMillis: second.startEpochMillis + 1
      });
    }
  }
  return clashes;
}
