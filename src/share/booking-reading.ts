// Everything one email was read as — flights, stays and trains — as one list
// in time order, for the traveler to tick and add to a trip in one go.

import { segmentStart, type Segment } from '../domain/model';
import { compareDates, type LocalDate } from '../domain/time';
import {
  isStayComplete,
  isTrainComplete,
  stayOf,
  trainOf,
  type FoundStay,
  type FoundTrain
} from './booking-more';
import { isComplete, toSegment, type BookingReading, type FoundFlight } from './booking-text';

export type FoundBooking =
  | { kind: 'FLIGHT'; found: FoundFlight }
  | { kind: 'LODGING'; found: FoundStay }
  | { kind: 'GROUND'; found: FoundTrain }
  | { kind: 'READY'; segment: Segment };

export function foundDate(b: FoundBooking): LocalDate | null {
  switch (b.kind) {
    case 'LODGING':
      return b.found.checkIn;
    case 'READY':
      return segmentStart(b.segment).toPlainDate();
    default:
      return b.found.date;
  }
}

/** In date order; anything without a date last, as it was written. */
export function foundBookings(r: BookingReading): FoundBooking[] {
  const all: FoundBooking[] = [
    ...r.flights.map((found) => ({ kind: 'FLIGHT' as const, found })),
    ...r.stays.map((found) => ({ kind: 'LODGING' as const, found })),
    ...r.trains.map((found) => ({ kind: 'GROUND' as const, found })),
    ...(r.ready ?? []).map((segment) => ({ kind: 'READY' as const, segment }))
  ];
  return all
    .map((b, i) => [b, i] as const)
    .sort(([a, i], [b, j]) => {
      const da = foundDate(a);
      const db = foundDate(b);
      if (da && db) return compareDates(da, db) || i - j;
      if (da) return -1;
      if (db) return 1;
      return i - j;
    })
    .map(([b]) => b);
}

export function isBookingComplete(b: FoundBooking): boolean {
  switch (b.kind) {
    case 'FLIGHT':
      return isComplete(b.found);
    case 'LODGING':
      return isStayComplete(b.found);
    case 'GROUND':
      return isTrainComplete(b.found);
    case 'READY':
      return true;
  }
}

export interface BookingTarget {
  tripId: string;
  /** Where a stay or station nobody can place is assumed to be: the trip's own zone. */
  zoneId: string;
  /** The one traveler a seat can go to, when the trip has exactly one. */
  soleTraveler: string | null;
}

export function bookingOf(
  b: FoundBooking,
  target: BookingTarget,
  id: string,
  reference: string | null
): Segment | null {
  switch (b.kind) {
    case 'FLIGHT':
      return toSegment(b.found, target.tripId, id, reference, target.soleTraveler);
    case 'LODGING':
      return stayOf(b.found, target.tripId, id, reference, target.zoneId);
    case 'GROUND':
      return trainOf(b.found, target.tripId, id, reference, target.zoneId);
    case 'READY':
      // Everyone on the trip: a file from elsewhere knows nothing of this party.
      return { ...b.segment, id, tripId: target.tripId, travelerIds: [] };
  }
}
