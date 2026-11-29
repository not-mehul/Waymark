// Bookings out of a calendar file (RFC 5545 .ics): the one an airline or a
// hotel attaches to its email, or one Waymark itself exported. Each event's
// times are exact, so only what it is has to be read: a flight number with
// two airports, a train with its stations, a stay of a night or more, and
// anything else as a plan at its place.

import { findAirport, airportPlace } from '../catalog/airports';
import { resolvePlace } from '../catalog/places';
import { airlineName } from '../catalog/airlines';
import { parseFlightDesignator } from '../domain/flight-designator';
import {
  experience,
  flight,
  ground,
  GROUND_MODES,
  groundModeLabel,
  lodging,
  place,
  type GroundMode,
  type Segment
} from '../domain/model';
import { isKnownZone, localTime, Temporal, zonedAt, zonedOf, type LocalDate } from '../domain/time';
import { readBookingText, referenceIn } from './booking-text';

export interface CalendarTime {
  epochMillis: number;
  /** The zone the event names, when it names a real one. */
  zoneId: string | null;
  /** Set for an all-day event: the day it names. */
  allDay: LocalDate | null;
}

export interface CalendarEvent {
  summary: string;
  location: string;
  description: string;
  start: CalendarTime;
  end: CalendarTime | null;
}

export function isCalendar(text: string): boolean {
  return /^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text);
}

/** Every event in [text]; times without a zone are read in [fallbackZoneId]. */
export function parseCalendar(text: string, fallbackZoneId: string): CalendarEvent[] {
  // Unfold: a line that starts with a space or a tab continues the one before.
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
  const events: CalendarEvent[] = [];
  let current: Map<string, { params: string; value: string }> | null = null;
  let depth = 0;
  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      current = new Map();
      depth = 0;
      continue;
    }
    if (!current) continue;
    // An alarm inside an event has its own SUMMARY and DESCRIPTION.
    if (upper.startsWith('BEGIN:')) depth++;
    else if (upper.startsWith('END:') && upper !== 'END:VEVENT') depth--;
    else if (upper === 'END:VEVENT') {
      const event = eventOf(current, fallbackZoneId);
      if (event) events.push(event);
      current = null;
      continue;
    }
    if (depth > 0) continue;
    const colon = valueColon(line);
    if (colon < 0) continue;
    const head = line.substring(0, colon);
    const [name, ...params] = head.split(';');
    const key = name!.trim().toUpperCase();
    if (!current.has(key)) current.set(key, { params: params.join(';'), value: line.substring(colon + 1) });
  }
  return events;
}

/** The colon after the name and its parameters: a quoted parameter may hold one of its own. */
function valueColon(line: string): number {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ':' && !quoted) return i;
  }
  return -1;
}

function eventOf(
  props: Map<string, { params: string; value: string }>,
  fallbackZoneId: string
): CalendarEvent | null {
  const start = props.get('DTSTART');
  if (!start) return null;
  const startTime = timeOf(start.params, start.value, fallbackZoneId);
  if (!startTime) return null;
  const end = props.get('DTEND');
  let endTime = end ? timeOf(end.params, end.value, fallbackZoneId) : null;
  if (!endTime && props.has('DURATION')) {
    try {
      const duration = Temporal.Duration.from(props.get('DURATION')!.value.trim());
      const zoned = zonedAt(startTime.epochMillis, startTime.zoneId ?? fallbackZoneId).add(duration);
      endTime = {
        ...startTime,
        epochMillis: zoned.epochMilliseconds,
        allDay: startTime.allDay && zoned.toPlainDate()
      };
    } catch {
      endTime = null;
    }
  }
  return {
    summary: unescape(props.get('SUMMARY')?.value ?? '').trim(),
    location: unescape(props.get('LOCATION')?.value ?? '').trim(),
    description: unescape(props.get('DESCRIPTION')?.value ?? '').trim(),
    start: startTime,
    end: endTime
  };
}

function timeOf(params: string, value: string, fallbackZoneId: string): CalendarTime | null {
  const text = value.trim();
  const tzid = /(?:^|;)TZID=("?)([^";]+)\1/i.exec(params)?.[2] ?? null;
  const zoneId = tzid && isKnownZone(tzid) ? tzid : null;
  const day = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (day) {
    const date = Temporal.PlainDate.from({ year: +day[1]!, month: +day[2]!, day: +day[3]! });
    return {
      epochMillis: zonedOf(date, localTime(0), zoneId ?? fallbackZoneId).epochMilliseconds,
      zoneId,
      allDay: date
    };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z?)$/i.exec(text);
  if (!m) return null;
  try {
    const date = Temporal.PlainDate.from(
      { year: +m[1]!, month: +m[2]!, day: +m[3]! },
      { overflow: 'reject' }
    );
    const time = localTime(+m[4]!, +m[5]!, +(m[6] ?? 0));
    const zone = m[7] ? 'UTC' : (zoneId ?? fallbackZoneId);
    return {
      epochMillis: zonedOf(date, time, zone).epochMilliseconds,
      zoneId: m[7] ? null : zoneId,
      allDay: null
    };
  } catch {
    return null;
  }
}

function unescape(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

// — What each event is ——————————————————————————————————————————————————

const STAY_HINT =
  /\b(?:hotel|hostel|inn|suites|resort|ryokan|lodge|apartments?|aparthotel|guesthouse|b&b|motel|airbnb|check[\s-]?in|stay)\b|^\d+ nights?$/im;
const MODE_TITLE = new RegExp(
  `^(${GROUND_MODES.map(groundModeLabel).join('|')})\\s*·\\s*(.+?)\\s*→\\s*(.+)$`,
  'i'
);

export interface CalendarReading {
  bookings: Segment[];
  /** All-day events that are not a stay: holidays, birthdays, nothing with a time. */
  skipped: number;
}

/**
 * Each event as a booking with no trip yet ([tripId] and [id] are filled in
 * when it is added). [fallbackZoneId] places what nothing else places.
 */
export function calendarBookings(events: readonly CalendarEvent[], fallbackZoneId: string): CalendarReading {
  const bookings: Segment[] = [];
  let skipped = 0;
  for (const event of events) {
    const booking = bookingOf(event, fallbackZoneId);
    if (booking) bookings.push(booking);
    else skipped++;
  }
  return { bookings, skipped };
}

function bookingOf(event: CalendarEvent, fallbackZoneId: string): Segment | null {
  const words = [event.summary, event.location, event.description].join('\n');
  const reference = referenceIn(words);
  const startMillis = event.start.epochMillis;
  const endMillis = event.end && event.end.epochMillis > startMillis ? event.end.epochMillis : null;
  const common = {
    id: '',
    tripId: '',
    confirmationCode: reference,
    note: null
  };
  const nightsLong =
    endMillis !== null &&
    zonedAt(endMillis, event.end!.zoneId ?? fallbackZoneId)
      .toPlainDate()
      .since(zonedAt(startMillis, event.start.zoneId ?? fallbackZoneId).toPlainDate()).days >= 1;

  if (event.start.allDay) {
    // All day, a night or more, and a hotel by its words: a stay with the usual times.
    if (!nightsLong || !STAY_HINT.test(words)) return null;
    const where = placeFor(event, fallbackZoneId);
    const zone = where.timeZoneId;
    const checkOut = event.end!.allDay ?? zonedAt(endMillis!, zone).toPlainDate();
    return lodging({
      ...common,
      propertyName: event.summary || 'A stay',
      origin: { ...where, name: event.summary || where.name },
      startEpochMillis: zonedOf(event.start.allDay, localTime(15), zone).epochMilliseconds,
      endEpochMillis: zonedOf(checkOut, localTime(11), zone).epochMilliseconds,
      startZoneId: zone,
      endZoneId: zone
    });
  }
  if (endMillis === null) return null;

  // A flight: its number and two airports somewhere in the event; the times are the event's own.
  const read = readBookingText(words);
  const found = read.flights.find((f) => f.origin && f.destination);
  if (found) {
    const designator = parseFlightDesignator(found.designator);
    const from = findAirport(found.origin);
    const to = findAirport(found.destination);
    if (designator && from && to) {
      const origin = airportPlace(from);
      const destination = airportPlace(to);
      return flight({
        ...common,
        carrierCode: designator.carrier,
        flightNumber: `${designator.number}${designator.suffix ?? ''}`,
        origin,
        destination,
        startEpochMillis: startMillis,
        endEpochMillis: endMillis,
        startZoneId: origin.timeZoneId,
        endZoneId: destination.timeZoneId,
        bookedWith: airlineName(designator.carrier),
        cabin: found.cabin
      });
    }
  }

  // A train or another way of getting about, as a booking email or Waymark itself names it.
  const train = read.trains.find((t) => t.from && t.to);
  const titled = MODE_TITLE.exec(event.summary);
  if (train || titled) {
    const mode: GroundMode = titled
      ? (GROUND_MODES.find((m) => groundModeLabel(m).toLowerCase() === titled[1]!.toLowerCase()) ?? 'TRAIN')
      : 'TRAIN';
    const fromName = train?.from ?? titled![2]!;
    const toName = train?.to ?? titled![3]!;
    const from = resolvePlace(event.location || fromName, null, event.start.zoneId ?? fallbackZoneId).place;
    const to = resolvePlace(toName, null, event.end?.zoneId ?? from.timeZoneId).place;
    return ground({
      ...common,
      mode,
      provider: train?.service ?? null,
      origin: { ...from, name: fromName },
      destination: { ...to, name: toName },
      startEpochMillis: startMillis,
      endEpochMillis: endMillis,
      startZoneId: event.start.zoneId ?? from.timeZoneId,
      endZoneId: event.end?.zoneId ?? to.timeZoneId
    });
  }

  const where = placeFor(event, fallbackZoneId);
  if (nightsLong && STAY_HINT.test(words)) {
    return lodging({
      ...common,
      propertyName: event.summary || 'A stay',
      origin: { ...where, name: event.summary || where.name },
      startEpochMillis: startMillis,
      endEpochMillis: endMillis,
      startZoneId: event.start.zoneId ?? where.timeZoneId,
      endZoneId: event.end?.zoneId ?? where.timeZoneId
    });
  }
  return experience({
    ...common,
    name: event.summary || 'A plan',
    category: 'Booking',
    origin: where,
    startEpochMillis: startMillis,
    endEpochMillis: endMillis,
    startZoneId: event.start.zoneId ?? where.timeZoneId,
    endZoneId: event.start.zoneId ?? where.timeZoneId
  });
}

/** The event's location, placed where it can be; else its name, in the event's own zone. */
function placeFor(event: CalendarEvent, fallbackZoneId: string) {
  const zone = event.start.zoneId ?? fallbackZoneId;
  if (event.location !== '') {
    const reading = resolvePlace(event.location, null, zone);
    return reading.match === 'TYPED'
      ? place({ name: event.location, address: event.location, timeZoneId: zone })
      : { ...reading.place, address: event.location };
  }
  return place({ name: event.summary || 'Somewhere', timeZoneId: zone });
}
