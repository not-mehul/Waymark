// Add a plan: the draft a step at a time, and the booking it becomes.
// Ported from PlanDraft and TripViewModel.planSegment.

import { resolvePlace } from '../catalog/places';
import { distanceKmBetween } from '../domain/geo';
import { endAfter, isOrdered } from '../domain/leg-times';
import { unbookedNights } from '../domain/nights';
import {
  chronological,
  experience,
  segmentEnd,
  ground,
  lodging,
  placeZone,
  place,
  positionOf,
  tripStartDate,
  type GroundMode,
  type LatLon,
  type Place,
  type Segment,
  type SegmentKind,
  type TripDossier
} from '../domain/model';
import { localTime, systemZone, zonedOf, type LocalDate, type LocalTime } from '../domain/time';
import { positionAt, zoneIdAt } from '../domain/whereabouts';
import { newId } from '../db/trips';

export interface PlanDraft {
  kind: SegmentKind;
  title: string;
  where: string;
  destination: string;
  mode: GroundMode;
  /** How an Other leg goes, in the traveler's words. */
  modeName: string;
  startDate: LocalDate;
  startTime: LocalTime;
  endDate: LocalDate;
  endTime: LocalTime;
  vendor: string;
  confirmationCode: string;
  note: string;
  travelerIds: string[];
  /** The reading of `where` the traveler picked; null means the best one. */
  wherePlace: Place | null;
  destinationPlace: Place | null;
}

export function newPlanDraft(day: LocalDate, travelerIds: string[]): PlanDraft {
  return {
    kind: 'LODGING',
    title: '',
    where: '',
    destination: '',
    mode: 'TRAIN',
    modeName: '',
    startDate: day,
    startTime: localTime(15),
    endDate: day.add({ days: 1 }),
    endTime: localTime(11),
    vendor: '',
    confirmationCode: '',
    note: '',
    travelerIds,
    wherePlace: null,
    destinationPlace: null
  };
}

/**
 * Sensible defaults per kind: a hotel is a 15:00 check-in and a night long;
 * everything else is a morning slot on one day.
 */
export function withKind(draft: PlanDraft, kind: SegmentKind): PlanDraft {
  const stay = kind === 'LODGING';
  return {
    ...draft,
    kind,
    startTime: localTime(stay ? 15 : 9),
    endTime: localTime(11),
    endDate: stay ? draft.startDate.add({ days: 1 }) : draft.startDate
  };
}

/** Where the trip is on a day: what typed places are resolved against. */
export interface PlanContext {
  near: LatLon | null;
  zoneId: string;
}

export function planContext(dossier: TripDossier | null | undefined, date: LocalDate): PlanContext {
  const home = dossier?.trip.homeZoneId ?? systemZone();
  const noon = zonedOf(date, localTime(12), home).epochMilliseconds;
  const segments = dossier?.segments ?? [];
  return { near: positionAt(segments, noon), zoneId: zoneIdAt(segments, noon, home) };
}

/** The first day of the trip, the day a new plan starts on. */
export function defaultPlanDay(dossier: TripDossier | null | undefined, today: LocalDate): LocalDate {
  return dossier ? tripStartDate(dossier.trip) : today;
}

/** The nights a new stay is for, check-in to check-out. */
export interface StayNights {
  /** What the stay's Where starts as: the city the trip is in those nights. */
  where: string;
  from: LocalDate;
  to: LocalDate;
}

/** Two places in one city: the same city name in the same country, or within 50 km. */
function sameCity(a: Place, b: Place): boolean {
  const pa = positionOf(a);
  const pb = positionOf(b);
  if (pa && pb) return distanceKmBetween(pa, pb) < 50;
  const city = (p: Place) => (p.city || p.name).trim().toLowerCase();
  return city(a) !== '' && city(a) === city(b) && a.country === b.country;
}

/**
 * The nights a stay at [where] is most likely for: the first run of nights
 * the trip spends in that city with nowhere booked, else the first run of
 * unbooked nights anywhere, else one night from the day the trip first lands,
 * else null (the trip's first day stays the guess).
 */
export function suggestedStay(
  dossier: TripDossier | null | undefined,
  where: Place | null
): StayNights | null {
  const segments = dossier?.segments ?? [];
  const runs = unbookedNights(segments);
  const run = (where ? runs.find((r) => sameCity(r.place, where)) : undefined) ?? runs[0];
  if (!run) {
    // Every night has a bed: a night from the day the trip first arrives
    // somewhere, rather than the first day, which may be spent in the air.
    const first = chronological(segments).find((s) => s.kind === 'FLIGHT' || s.kind === 'GROUND');
    if (!first || !where) return null;
    const landed = segmentEnd(first).toPlainDate();
    return { where: where.city || where.name, from: landed, to: landed.add({ days: 1 }) };
  }
  return {
    where: run.place.city || run.place.name,
    from: run.firstNight,
    to: run.firstNight.add({ days: run.nights })
  };
}

/** A new stay's draft, already answering what and when: "Add a stay" on a run of unbooked nights. */
export function stayDraft(nights: StayNights, travelerIds: string[]): PlanDraft {
  return {
    ...withKind(newPlanDraft(nights.from, travelerIds), 'LODGING'),
    where: nights.where,
    endDate: nights.to
  };
}

/** The place a draft's Where reads as: the one picked, or the best reading of the words. */
export function draftPlace(draft: PlanDraft, dossier: TripDossier | null | undefined): Place | null {
  if (draft.wherePlace) return draft.wherePlace;
  const words = draft.where.trim() || draft.title.trim();
  if (words === '') return null;
  const context = planContext(dossier, draft.startDate);
  const reading = resolvePlace(words, context.near, context.zoneId);
  return reading.match === 'TYPED' ? null : reading.place;
}

/** A place as typed: its words, on [zoneId]'s clock. */
function asTyped(words: string, zoneId: string): Place {
  return place({ name: words.trim() || 'Unnamed place', timeZoneId: zoneId });
}

/**
 * The booking a finished draft describes, or null when its times do not
 * make one. Each end is the reading the traveler picked from the
 * suggestions, or the text as typed, on the clock of where the trip is that
 * day. Never the trip's home zone by default: a 15:00 check-in in Paris on a
 * trip created in San Francisco is 15:00 in Paris.
 */
export function planSegment(
  draft: PlanDraft,
  tripId: string,
  dossier: TripDossier | null | undefined
): Segment | null {
  if (draft.title.trim() === '') return null;
  const context = planContext(dossier, draft.startDate);
  const origin = draft.wherePlace ?? asTyped(draft.where.trim() || draft.title, context.zoneId);
  const isGround = draft.kind === 'GROUND';
  const destination = isGround
    ? (draft.destinationPlace ?? asTyped(draft.destination, context.zoneId))
    : origin;

  const startZone = placeZone(origin);
  const endZone = placeZone(destination);
  const start = zonedOf(draft.startDate, draft.startTime, startZone);
  const end = endAfter(
    start,
    (draft.kind === 'LODGING' ? draft.endDate : draft.startDate).toPlainDateTime(draft.endTime),
    endZone
  );
  if (!isOrdered(start, end)) return null;

  const common = {
    id: newId('seg'),
    tripId,
    origin,
    startEpochMillis: start.epochMilliseconds,
    endEpochMillis: end.epochMilliseconds,
    startZoneId: startZone,
    travelerIds: [...draft.travelerIds],
    confirmationCode: draft.confirmationCode.trim() || null,
    bookedWith: draft.vendor.trim() || null,
    note: draft.note.trim() || null
  };
  switch (draft.kind) {
    case 'LODGING':
      return lodging({ ...common, propertyName: draft.title.trim(), endZoneId: startZone });
    case 'GROUND':
      return ground({
        ...common,
        endZoneId: endZone,
        mode: draft.mode,
        modeName: draft.mode === 'OTHER' ? draft.modeName.trim() || null : null,
        destination,
        provider: draft.title.trim() || common.bookedWith
      });
    default:
      return experience({ ...common, endZoneId: startZone, name: draft.title.trim(), category: 'Booking' });
  }
}
