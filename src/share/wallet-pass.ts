// A wallet pass (.pkpass): a zip with a pass.json inside, which is what an
// airline's "Add to wallet" button gives. A boarding pass carries the same
// barcode a paper one does, and most also print the departure and arrival
// times among their fields, which the barcode leaves out.

import { strFromU8, unzipSync } from 'fflate';
import { findAirport } from '../catalog/airports';
import { localTime, Temporal, zonedAt, type LocalDate, type LocalTime } from '../domain/time';
import { parseBoardingPass } from './bcbp';
import { TIME, timeOf, type FoundFlight } from './booking-text';

export interface PassField {
  key: string;
  label: string;
  value: string;
}

export interface WalletPass {
  /** What the barcode says. */
  barcode: string | null;
  /** When the pass wants to be on the lock screen: near boarding, for a flight. */
  relevantDate: string | null;
  transitType: string | null;
  organization: string | null;
  fields: PassField[];
}

/** Larger than any real pass; a zip this size is something else. */
const MAX_PASS_BYTES = 8 * 1024 * 1024;

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** The pass in [bytes], or null when they are not a wallet pass. */
export function readWalletPass(bytes: Uint8Array): WalletPass | null {
  if (!isZip(bytes) || bytes.length > MAX_PASS_BYTES) return null;
  let json: unknown;
  try {
    const files = unzipSync(bytes, { filter: (f) => f.name === 'pass.json' && f.originalSize < 1024 * 1024 });
    const entry = files['pass.json'];
    if (!entry) return null;
    json = JSON.parse(strFromU8(entry).replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (typeof json !== 'object' || json === null) return null;
  const pass = json as Record<string, unknown>;
  const style = ['boardingPass', 'eventTicket', 'generic', 'coupon', 'storeCard']
    .map((k) => pass[k])
    .find((v): v is Record<string, unknown> => typeof v === 'object' && v !== null);
  const fields: PassField[] = [];
  for (const group of ['headerFields', 'primaryFields', 'secondaryFields', 'auxiliaryFields', 'backFields']) {
    const list = style?.[group];
    if (!Array.isArray(list)) continue;
    for (const f of list as unknown[]) {
      if (typeof f !== 'object' || f === null) continue;
      const field = f as Record<string, unknown>;
      const value = field.value;
      if (typeof value !== 'string' && typeof value !== 'number') continue;
      fields.push({
        key: typeof field.key === 'string' ? field.key : '',
        label: typeof field.label === 'string' ? field.label : '',
        value: String(value)
      });
    }
  }
  const barcodes = Array.isArray(pass.barcodes) ? (pass.barcodes as unknown[]) : [];
  const barcode = [pass.barcode, ...barcodes]
    .map((b) => (typeof b === 'object' && b !== null ? (b as Record<string, unknown>).message : null))
    .find((m): m is string => typeof m === 'string' && m !== '');
  return {
    barcode: barcode ?? null,
    relevantDate: typeof pass.relevantDate === 'string' ? pass.relevantDate : null,
    transitType: typeof style?.transitType === 'string' ? style.transitType : null,
    organization: typeof pass.organizationName === 'string' ? pass.organizationName : null,
    fields
  };
}

const DEPARTS = /depart|departure|\bstd\b|leaves?|^dep/i;
const ARRIVES = /arriv|\bsta\b|^arr/i;
const NOT_A_TIME = /gate|terminal|airport|city|from|to\b|origin|destination/i;
const FLIGHT_NUMBER = /^\s*([A-Z][A-Z0-9]|[0-9][A-Z])\s?0*(\d{1,4})([A-Z]?)\s*$/;

/** The flights on a boarding pass, as far as the pass tells them. */
export function passFlights(pass: WalletPass, today: LocalDate = Temporal.Now.plainDateISO()): FoundFlight[] {
  if (pass.transitType !== null && pass.transitType !== 'PKTransitTypeAir') return [];
  const legs = pass.barcode ? parseBoardingPass(pass.barcode, today) : [];
  const zoneOf = (code: string | undefined) => (code ? (findAirport(code)?.timeZoneId ?? null) : null);
  if (legs.length > 0) {
    const departs = clockIn(pass.fields, DEPARTS, zoneOf(legs[0]!.origin));
    const arrives = clockIn(pass.fields, ARRIVES, zoneOf(legs[0]!.destination));
    return legs.map((leg, i) => ({
      designator: leg.designator,
      // A pass's printed times are for its first flight.
      date: i === 0 ? (departs.date ?? leg.date) : leg.date,
      origin: leg.origin,
      destination: leg.destination,
      departs: i === 0 ? departs.time : null,
      arrives: i === 0 ? arrives.time : null,
      cabin: leg.cabin,
      seat: leg.seat
    }));
  }
  // No barcode Waymark can read: the fields alone, when they name a flight and two airports.
  const airports = pass.fields
    .map((f) => f.value.trim().toUpperCase())
    .filter((v) => /^[A-Z]{3}$/.test(v) && findAirport(v) !== null);
  const number = pass.fields
    .filter((f) => /flight/i.test(`${f.key} ${f.label}`))
    .map((f) => FLIGHT_NUMBER.exec(f.value.toUpperCase()))
    .find((m) => m !== null);
  if (!number || airports.length < 2) return [];
  const departs = clockIn(pass.fields, DEPARTS, zoneOf(airports[0]));
  const arrives = clockIn(pass.fields, ARRIVES, zoneOf(airports[1]));
  const seat = pass.fields.find((f) => /seat/i.test(`${f.key} ${f.label}`))?.value.trim() ?? null;
  return [
    {
      designator: number[1]! + number[2]! + number[3]!,
      date: departs.date ?? dateOf(pass.relevantDate),
      origin: airports[0]!,
      destination: airports[1]!,
      departs: departs.time,
      arrives: arrives.time,
      cabin: null,
      seat: seat && /^\d{1,2}[A-K]$/i.test(seat) ? seat.toUpperCase() : null
    }
  ];
}

/**
 * A clock time from the field labelled for it: an ISO date-time on the
 * airport's own clock ([zoneId]; as printed, when there is none), or a plain
 * "16:20".
 */
function clockIn(
  fields: readonly PassField[],
  label: RegExp,
  zoneId: string | null
): { date: LocalDate | null; time: LocalTime | null } {
  for (const f of fields) {
    const words = `${f.key} ${f.label}`;
    if (!label.test(words) || NOT_A_TIME.test(words.replace(label, ''))) continue;
    const value = f.value.trim();
    const iso = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(value);
    if (iso) {
      if (zoneId && /(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) {
        try {
          const there = Temporal.Instant.from(value).toZonedDateTimeISO(zoneId);
          return { date: there.toPlainDate(), time: localTime(there.hour, there.minute) };
        } catch {
          // As printed, then.
        }
      }
      return { date: Temporal.PlainDate.from(iso[1]!), time: localTime(+iso[2]!, +iso[3]!) };
    }
    const clock = [...f.value.matchAll(TIME)].map(timeOf).find((t) => t !== null);
    if (clock) return { date: null, time: clock };
  }
  return { date: null, time: null };
}

function dateOf(text: string | null): LocalDate | null {
  if (!text) return null;
  try {
    const instant = Temporal.Instant.from(text);
    // The day where the pass was written for: its own offset, as printed.
    const offset = /([+-]\d{2}:?\d{2}|Z)$/.exec(text)?.[1] ?? 'Z';
    return zonedAt(instant.epochMilliseconds, offset === 'Z' ? 'UTC' : offset).toPlainDate();
  } catch {
    return null;
  }
}
