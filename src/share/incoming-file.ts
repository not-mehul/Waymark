// What a file opened in Waymark turns out to be: trips (a backup or a shared
// trip, locked with a passphrase or not), or bookings to add to one (a calendar file, a wallet pass). Read by
// what is inside it, not by its name, which a mail app may have changed.

import type { LocalDate } from '../domain/time';
import { foundCount, type BookingReading } from './booking-text';
import { parseBoardingPass } from './bcbp';
import { calendarBookings, isCalendar, parseCalendar } from './calendar-read';
import { readTripText, type Incoming } from './files';
import { isLocked } from './locked';
import { isZip, passFlights, readWalletPass } from './wallet-pass';

export type FileReading =
  | { kind: 'trips'; incoming: Incoming }
  | {
      kind: 'bookings';
      reading: BookingReading;
      /** Events with nothing to book: a holiday, a birthday. */
      skipped: number;
    }
  /** A backup locked with a passphrase: asked for before anything is read. */
  | { kind: 'locked'; text: string }
  | { kind: 'problem'; title: string; detail: string };

const EMPTY = { flights: [], stays: [], trains: [], reference: null };

export function readIncomingBytes(bytes: Uint8Array, zoneId: string, today: LocalDate): FileReading {
  if (isZip(bytes)) {
    const pass = readWalletPass(bytes);
    if (!pass) {
      return {
        kind: 'problem',
        title: 'That file could not be opened',
        detail: 'It is not a trip or a wallet pass Waymark can read.'
      };
    }
    const flights = passFlights(pass, today);
    if (flights.length === 0) {
      return {
        kind: 'problem',
        title: 'That pass is not a boarding pass',
        detail: 'Waymark reads flights from wallet passes. Add anything else from a trip, by hand.'
      };
    }
    const reference = pass.barcode ? (parseBoardingPass(pass.barcode, today)[0]?.reference ?? null) : null;
    return { kind: 'bookings', reading: { ...EMPTY, flights, reference }, skipped: 0 };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return {
      kind: 'problem',
      title: 'That file could not be opened',
      detail: 'It is not a trip, a calendar or a wallet pass.'
    };
  }
  return readIncomingText(text, zoneId);
}

export function readIncomingText(text: string, zoneId: string): FileReading {
  if (isLocked(text)) return { kind: 'locked', text };
  if (isCalendar(text)) {
    const { bookings, skipped } = calendarBookings(parseCalendar(text, zoneId), zoneId);
    const reading = { ...EMPTY, ready: bookings };
    if (foundCount(reading) === 0) {
      return {
        kind: 'problem',
        title: 'Nothing to add from that calendar',
        detail: 'It has no events with a time, or a stay of a night or more.'
      };
    }
    return { kind: 'bookings', reading, skipped };
  }
  return { kind: 'trips', incoming: readTripText(text) };
}
