// Every trip, counted: what the shelf adds up to over the years. Only trips
// that have begun count, because a plan is not a journey yet; the ones to
// come are counted beside them. Every figure is added up from the bookings
// the traveler entered, as the trip's own numbers are.

import { formatDistance } from './geo';
import { tripReport, type Measure } from './analytics';
import { nights, tripEndDate, tripStartDate, type TripDossier } from './model';
import { daysBetween, zonedAt } from './time';

export interface LifetimeReport {
  /** Trips that have begun. */
  trips: number;
  /** Trips still to come, not counted in anything else. */
  upcoming: number;
  daysAway: number;
  nightsBooked: number;
  flights: number;
  flownKm: number;
  groundKm: number;
  hoursMoving: number;
  countries: string[];
  /** Nights by city, most first, at most [TOP]. */
  cities: Measure[];
  /** Flights by airline, most first, at most [TOP]. */
  airlines: Measure[];
  /** Trips begun in each year, oldest first. */
  years: Measure[];
  longestFlight: { label: string; km: number; tripName: string } | null;
  carbonKg: number;
}

export const TOP = 5;

export function lifetimeReport(
  dossiers: readonly TripDossier[],
  nowMillis: number = Date.now()
): LifetimeReport {
  const begun = dossiers.filter((d) => d.trip.startEpochMillis <= nowMillis);
  const perCity = new Map<string, number>();
  const perAirline = new Map<string, number>();
  const perYear = new Map<number, number>();
  const countries = new Set<string>();
  let daysAway = 0;
  let nightsBooked = 0;
  let flights = 0;
  let flownKm = 0;
  let groundKm = 0;
  let hoursMoving = 0;
  let carbon = 0;
  let longest: LifetimeReport['longestFlight'] = null;

  for (const dossier of begun) {
    const { trip, segments } = dossier;
    const report = tripReport(dossier);
    daysAway += daysBetween(tripStartDate(trip), tripEndDate(trip)) + 1;
    flownKm += report.flownKm;
    groundKm += report.groundKm;
    hoursMoving += report.hoursMoving;
    carbon += report.carbonKg;
    for (const c of report.countriesVisited) countries.add(c);
    if (longest === null || report.longestLegKm > longest.km) {
      if (report.longestLegLabel && report.longestLegKm > 0)
        longest = { label: report.longestLegLabel, km: report.longestLegKm, tripName: trip.name };
    }
    const year = zonedAt(trip.startEpochMillis, trip.homeZoneId).year;
    perYear.set(year, (perYear.get(year) ?? 0) + 1);
    for (const s of segments) {
      if (s.kind === 'LODGING') {
        const n = nights(s);
        nightsBooked += n;
        const city = s.origin.city.trim() === '' ? s.propertyName : s.origin.city;
        perCity.set(city, (perCity.get(city) ?? 0) + n);
      } else if (s.kind === 'FLIGHT') {
        flights++;
        const airline = s.bookedWith?.trim() || s.carrierCode;
        perAirline.set(airline, (perAirline.get(airline) ?? 0) + 1);
      }
    }
  }

  const top = (counts: Map<string, number>, unit: string): Measure[] =>
    [...counts]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, TOP)
      .map(([label, value], i) => ({
        label,
        value,
        display: `${value} ${unit}${value === 1 ? '' : 's'}`,
        emphasis: i === 0
      }));

  return {
    trips: begun.length,
    upcoming: dossiers.length - begun.length,
    daysAway,
    nightsBooked,
    flights,
    flownKm,
    groundKm,
    hoursMoving,
    countries: [...countries].sort(),
    cities: top(perCity, 'night'),
    airlines: top(perAirline, 'flight'),
    years: [...perYear]
      .sort((a, b) => a[0] - b[0])
      .map(([year, value]) => ({
        label: String(year),
        value,
        display: `${value} trip${value === 1 ? '' : 's'}`,
        emphasis: false
      })),
    longestFlight: longest,
    carbonKg: carbon
  };
}

/** "112,400 km flown, and 3,200 km on the ground." */
export function distanceLine(r: LifetimeReport): string | null {
  if (r.flownKm <= 0 && r.groundKm <= 0) return null;
  if (r.groundKm <= 0) return `${formatDistance(r.flownKm)} flown.`;
  if (r.flownKm <= 0) return `${formatDistance(r.groundKm)} on the ground.`;
  return `${formatDistance(r.flownKm)} flown, and ${formatDistance(r.groundKm)} on the ground.`;
}
