// Trips as a file: a backup of everything, or one trip sent to the rest of
// the party — the same "waymark" format, version 1, the Kotlin app writes.
//
// The format is its own, not the database's rows, so storage can change
// shape without making old files unreadable. Reading takes every trip in the
// file as the current version of that trip: one already here is replaced,
// one that is not is added.
//
// The JSON matches kotlinx.serialization's output as the Kotlin app was set
// up (nulls and defaults left out, unknown keys ignored), so a file written
// here opens in the old app and the other way round.

import { Unzlib, zlibSync } from 'fflate';
import {
  EXPENSE_CATEGORIES,
  GROUND_MODES,
  IDEA_KINDS,
  IDEA_STATUSES,
  PRICE_BANDS,
  SEAT_PREFERENCES,
  SPENDING_CATEGORIES,
  destinationOf,
  experience,
  flight,
  ground,
  idea,
  lodging,
  place,
  traveler,
  trip,
  tripCosts,
  tripWithSaneTimes,
  withSaneTimes,
  type IdentityDoc,
  type Idea,
  type Place,
  type Segment,
  type Traveler,
  type Trip,
  type TripCosts,
  type TripDocument,
  type ExpenseSplit
} from '../domain/model';
import { isPlausibleMillis, knownZoneOrUtc, parseDate } from '../domain/time';
import { airportPlace, findAirport } from '../catalog/airports';

const FORMAT = 'waymark';
export const VERSION = 1;
export const MIME = 'application/json';

/** The most a QR code carries in byte mode at the lowest error correction, less the link prefix. */
export const MAX_CODE_CHARS = 2_900;
const MAX_INFLATED_BYTES = 1_000_000;

export class InvalidArchive extends Error {
  override name = 'InvalidArchive';
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
  }
}

/** One trip and everything on it, as the domain knows it. */
export interface TripBundle {
  trip: Trip;
  travelers: Traveler[];
  segments: Segment[];
  ideas: Idea[];
  /** Null when the file says nothing about costs, as one from an older Waymark does. */
  costs: TripCosts | null;
  /** Tickets and documents; absent or null when the file says nothing about them. */
  documents?: TripDocument[] | null;
}

// — The file's own shapes ———————————————————————————————————————————————

export interface WaymarkArchive {
  format: string;
  version: number;
  exportedAt: number;
  /**
   * Every trip on the phone that wrote it, as a backup is: opening one puts
   * its profiles back as they were. A trip sent to the party leaves it out,
   * and only fills in what a profile here is missing.
   */
  backup?: boolean;
  travelers: ArchiveTraveler[];
  trips: ArchiveTrip[];
}

export interface ArchiveTrip {
  id: string;
  name: string;
  destinationSummary: string;
  start: number;
  end: number;
  homeZone: string;
  archived: boolean;
  /** Traveler ids, in the party's order. */
  party: string[];
  /** Notes about someone on this trip only, by traveler id. */
  partyNotes?: Record<string, string>;
  segments: ArchiveSegment[];
  ideas: ArchiveIdea[];
  costs: ArchiveCosts | null;
  documents: ArchiveDocument[] | null;
}

export interface ArchiveDocument {
  id: string;
  segment: string | null;
  /** The expense it is the receipt for. */
  expense: string | null;
  name: string;
  mime: string;
  /** Base64. */
  data: string;
  code: string | null;
  added: number;
}

export interface ArchiveCosts {
  settleIn: string | null;
  expenses: ArchiveExpense[];
  rates: ArchiveRate[];
  /** The trip's budget, in [settleIn]'s minor units. */
  budget: number | null;
  /** Category → minor units, as strings (a map holds strings). */
  budgets: Record<string, string>;
}

export interface ArchiveExpense {
  id: string;
  description: string;
  /** In the currency's smallest unit. */
  amount: number;
  currency: string;
  paidBy: string;
  /** Traveler ids; empty for the whole party. */
  among: string[];
  /** ISO date. */
  day: string;
  category: string;
  added: number;
  /** SHARES or AMOUNTS; null when it is split evenly. */
  splitBy: string | null;
  /** Traveler id → share or minor units, as strings. */
  parts: Record<string, string>;
  /** The booking it pays for. */
  segment: string | null;
}

export interface ArchiveRate {
  currency: string;
  perUnit: number;
  asOf: string;
  manual: boolean;
}

export interface ArchiveTraveler {
  id: string;
  fullName: string;
  nickname: string | null;
  seat: string;
  loyalty: string[];
  phone: string | null;
  ids: ArchiveIdentityDoc[];
}

export interface ArchiveIdentityDoc {
  kind: string;
  label: string;
  expires: string;
}

export interface ArchivePlace {
  /** Empty only in a code, where a station travels as its code alone. */
  name: string;
  code: string | null;
  city: string;
  country: string;
  lat: number | null;
  lon: number | null;
  zone: string;
  address: string | null;
}

/** Every kind of booking in one flat shape; [kind] says which fields mean anything. */
export interface ArchiveSegment {
  id: string;
  kind: string;
  start: number;
  end: number;
  /** Empty only in a code, where it is the origin's zone. */
  startZone: string;
  endZone: string;
  travelers: string[];
  reference: string | null;
  bookedWith: string | null;
  note: string | null;
  origin: ArchivePlace;
  destination: ArchivePlace | null;
  carrier: string | null;
  number: string | null;
  departureTerminal: string | null;
  departureGate: string | null;
  arrivalTerminal: string | null;
  arrivalGate: string | null;
  aircraft: string | null;
  cabin: string | null;
  seats: Record<string, string>;
  tickets: Record<string, string>;
  operatedBy: string | null;
  /** Property name for a stay; the booking's name for an experience. */
  name: string | null;
  room: string | null;
  checkInNote: string | null;
  mode: string | null;
  /** How an OTHER leg goes, as the traveler put it. */
  modeName?: string | null;
  provider: string | null;
  pickup: string | null;
  category: string | null;
  tips: string | null;
  phone: string | null;
  website: string | null;
  /** In [priceCurrency]'s minor units. */
  price: number | null;
  priceCurrency: string | null;
  /** Epoch millis: free cancellation until then. */
  cancelBy: number | null;
}

export interface ArchiveIdea {
  id: string;
  title: string;
  kind: string;
  city: string;
  place: ArchivePlace | null;
  note: string | null;
  price: string | null;
  costMinor?: number | null;
  costCurrency?: string | null;
  minutes: number | null;
  bestTime: string | null;
  plannedDay: string | null;
  interested: string[];
  status: string;
  scheduledSegmentId: string | null;
  added: number;
}

// — Schema: field order, defaults and required fields, as kotlinx sees them ——

/** A nested object is its schema; a list of objects is `{ list: schema }`. */
type Kind = 'string' | 'number' | 'boolean' | 'strings' | 'map' | Schema | { list: Schema };
interface Field {
  name: string;
  kind: Kind;
  /** Absent means required; `null` means optional and null by default. */
  default?: unknown;
  nullable?: boolean;
}
type Schema = readonly Field[];

const req = (name: string, kind: Kind): Field => ({ name, kind });
const opt = (name: string, kind: Kind, value: unknown): Field => ({ name, kind, default: value });
const nul = (name: string, kind: Kind): Field => ({ name, kind, default: null, nullable: true });

const PLACE: Schema = [
  opt('name', 'string', ''),
  nul('code', 'string'),
  opt('city', 'string', ''),
  opt('country', 'string', ''),
  nul('lat', 'number'),
  nul('lon', 'number'),
  opt('zone', 'string', 'UTC'),
  nul('address', 'string')
];

const SEGMENT: Schema = [
  req('id', 'string'),
  req('kind', 'string'),
  req('start', 'number'),
  req('end', 'number'),
  opt('startZone', 'string', ''),
  opt('endZone', 'string', ''),
  opt('travelers', 'strings', []),
  nul('reference', 'string'),
  nul('bookedWith', 'string'),
  nul('note', 'string'),
  req('origin', PLACE),
  nul('destination', PLACE),
  nul('carrier', 'string'),
  nul('number', 'string'),
  nul('departureTerminal', 'string'),
  nul('departureGate', 'string'),
  nul('arrivalTerminal', 'string'),
  nul('arrivalGate', 'string'),
  nul('aircraft', 'string'),
  nul('cabin', 'string'),
  opt('seats', 'map', {}),
  opt('tickets', 'map', {}),
  nul('operatedBy', 'string'),
  nul('name', 'string'),
  nul('room', 'string'),
  nul('checkInNote', 'string'),
  nul('mode', 'string'),
  nul('modeName', 'string'),
  nul('provider', 'string'),
  nul('pickup', 'string'),
  nul('category', 'string'),
  nul('tips', 'string'),
  nul('phone', 'string'),
  nul('website', 'string'),
  nul('price', 'number'),
  nul('priceCurrency', 'string'),
  nul('cancelBy', 'number')
];

const IDEA: Schema = [
  req('id', 'string'),
  req('title', 'string'),
  req('kind', 'string'),
  opt('city', 'string', ''),
  nul('place', PLACE),
  nul('note', 'string'),
  nul('price', 'string'),
  nul('costMinor', 'number'),
  nul('costCurrency', 'string'),
  nul('minutes', 'number'),
  nul('bestTime', 'string'),
  nul('plannedDay', 'string'),
  opt('interested', 'strings', []),
  opt('status', 'string', 'SAVED'),
  nul('scheduledSegmentId', 'string'),
  opt('added', 'number', 0)
];

const EXPENSE: Schema = [
  req('id', 'string'),
  req('description', 'string'),
  req('amount', 'number'),
  req('currency', 'string'),
  req('paidBy', 'string'),
  opt('among', 'strings', []),
  req('day', 'string'),
  opt('category', 'string', 'OTHER'),
  opt('added', 'number', 0),
  nul('splitBy', 'string'),
  opt('parts', 'map', {}),
  nul('segment', 'string')
];

const RATE: Schema = [
  req('currency', 'string'),
  req('perUnit', 'number'),
  req('asOf', 'string'),
  opt('manual', 'boolean', false)
];

const COSTS: Schema = [
  nul('settleIn', 'string'),
  opt('expenses', { list: EXPENSE }, []),
  opt('rates', { list: RATE }, []),
  nul('budget', 'number'),
  opt('budgets', 'map', {})
];

const TRAVELER: Schema = [
  req('id', 'string'),
  req('fullName', 'string'),
  nul('nickname', 'string'),
  opt('seat', 'string', 'NONE'),
  opt('loyalty', 'strings', []),
  nul('phone', 'string'),
  opt('ids', { list: [req('kind', 'string'), opt('label', 'string', ''), req('expires', 'string')] }, [])
];

const DOCUMENT: Schema = [
  req('id', 'string'),
  nul('segment', 'string'),
  nul('expense', 'string'),
  opt('name', 'string', ''),
  req('mime', 'string'),
  req('data', 'string'),
  nul('code', 'string'),
  opt('added', 'number', 0)
];

const TRIP: Schema = [
  req('id', 'string'),
  req('name', 'string'),
  opt('destinationSummary', 'string', ''),
  req('start', 'number'),
  req('end', 'number'),
  req('homeZone', 'string'),
  opt('archived', 'boolean', false),
  opt('party', 'strings', []),
  opt('partyNotes', 'map', {}),
  opt('segments', { list: SEGMENT }, []),
  opt('ideas', { list: IDEA }, []),
  nul('costs', COSTS),
  nul('documents', { list: DOCUMENT })
];

const ARCHIVE: Schema = [
  req('format', 'string'),
  req('version', 'number'),
  req('exportedAt', 'number'),
  opt('backup', 'boolean', false),
  opt('travelers', { list: TRAVELER }, []),
  opt('trips', { list: TRIP }, [])
];

const isList = (kind: Kind): kind is { list: Schema } => typeof kind === 'object' && 'list' in kind;

function isDefault(value: unknown, fallback: unknown): boolean {
  if (Array.isArray(fallback)) return Array.isArray(value) && value.length === 0;
  if (fallback !== null && typeof fallback === 'object') {
    return value !== null && typeof value === 'object' && Object.keys(value).length === 0;
  }
  return value === fallback;
}

/** The object as kotlinx writes it: declaration order, no nulls, no defaults. */
function encodeWith(schema: Schema, value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of schema) {
    const v = value[field.name];
    if (v == null) continue;
    if ('default' in field && isDefault(v, field.default)) continue;
    const kind = field.kind;
    if (isList(kind)) out[field.name] = (v as Record<string, unknown>[]).map((x) => encodeWith(kind.list, x));
    else if (typeof kind === 'object') out[field.name] = encodeWith(kind, v as Record<string, unknown>);
    else if (field.kind === 'map') out[field.name] = { ...(v as Record<string, string>) };
    else out[field.name] = v;
  }
  return out;
}

const malformed = (path: string) => new InvalidArchive('This is not a Waymark file.', { cause: path });

/** The object as kotlinx reads it: unknown keys ignored, defaults filled, types checked. */
function decodeWith(schema: Schema, value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw malformed(path);
  const input = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of schema) {
    const at = `${path}.${field.name}`;
    const v = input[field.name];
    if (v === undefined || (v === null && field.nullable)) {
      if (!('default' in field)) throw malformed(at);
      out[field.name] = Array.isArray(field.default)
        ? []
        : field.default && typeof field.default === 'object'
          ? {}
          : field.default;
      continue;
    }
    out[field.name] = decodeValue(field.kind, v, at);
  }
  return out;
}

function decodeValue(kind: Kind, v: unknown, at: string): unknown {
  if (isList(kind)) {
    if (!Array.isArray(v)) throw malformed(at);
    return v.map((x, i) => decodeWith(kind.list, x, `${at}[${i}]`));
  }
  if (typeof kind === 'object') return decodeWith(kind, v, at);
  switch (kind) {
    case 'string':
      if (typeof v !== 'string') throw malformed(at);
      return v;
    case 'number':
      if (typeof v !== 'number' || !Number.isFinite(v)) throw malformed(at);
      return v;
    case 'boolean':
      if (typeof v !== 'boolean') throw malformed(at);
      return v;
    case 'strings':
      if (!Array.isArray(v) || v.some((s) => typeof s !== 'string')) throw malformed(at);
      return [...v];
    case 'map':
      if (
        v === null ||
        typeof v !== 'object' ||
        Array.isArray(v) ||
        Object.values(v).some((s) => typeof s !== 'string')
      ) {
        throw malformed(at);
      }
      return { ...(v as Record<string, string>) };
  }
}

// — Building and reading archives ———————————————————————————————————————

export function archiveOf(
  bundles: readonly TripBundle[],
  nowMillis: number = Date.now(),
  { backup = false }: { backup?: boolean } = {}
): WaymarkArchive {
  const seen = new Set<string>();
  const travelers: ArchiveTraveler[] = [];
  for (const t of bundles.flatMap((b) => b.travelers)) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    travelers.push(travelerToArchive(t));
  }
  return {
    format: FORMAT,
    version: VERSION,
    exportedAt: nowMillis,
    backup,
    travelers,
    trips: bundles.map((b) => ({
      id: b.trip.id,
      name: b.trip.name,
      destinationSummary: b.trip.destinationSummary,
      start: b.trip.startEpochMillis,
      end: b.trip.endEpochMillis,
      homeZone: b.trip.homeZoneId,
      archived: b.trip.archived,
      party: b.travelers.map((t) => t.id),
      partyNotes: { ...(b.trip.partyNotes ?? {}) },
      segments: b.segments.map(segmentToArchive),
      ideas: b.ideas.map(ideaToArchive),
      costs: b.costs ? costsToArchive(b.costs) : null,
      documents:
        b.documents?.map((d) => ({
          id: d.id,
          segment: d.segmentId,
          expense: d.expenseId,
          name: d.name,
          mime: d.mime,
          data: d.dataBase64,
          code: d.code,
          added: d.addedAtMillis
        })) ?? null
    }))
  };
}

/** Pretty-printed, as the Kotlin app writes it: a person can open the file and read their trip. */
export function encodeArchive(archive: WaymarkArchive): string {
  return JSON.stringify(encodeWith(ARCHIVE, archive as unknown as Record<string, unknown>), null, 4);
}

function compactJson(archive: WaymarkArchive): string {
  return JSON.stringify(encodeWith(ARCHIVE, archive as unknown as Record<string, unknown>));
}

export function decodeArchive(text: string): WaymarkArchive {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new InvalidArchive('This is not a Waymark file.', { cause: error });
  }
  const archive = decodeWith(ARCHIVE, parsed, '$') as unknown as WaymarkArchive;
  if (archive.format !== FORMAT) throw new InvalidArchive('This is not a Waymark file.');
  if (archive.version > VERSION) {
    throw new InvalidArchive('This file is from a newer Waymark. Update the app to open it.');
  }
  return restore(archive);
}

/** What a phone can show a document as: a picture in Waymark's viewer, or a PDF in the phone's reader. */
export function isKeptDocumentType(mime: string): boolean {
  return /^image\/[a-z0-9.+-]+$/i.test(mime) || mime.toLowerCase() === 'application/pdf';
}

/** Base64, as btoa writes it or as Android wraps it at 76 characters. */
const BASE64 = /^[A-Za-z0-9+/\s]*={0,2}\s*$/;
const CURRENCY = /^[A-Z]{3}$/;

/**
 * The archive's trips as the domain knows them, with anything a phone could
 * not show or count taken out or put right rather than stored as it came:
 *
 * - a trip named twice is read once, as its last copy;
 * - a booking at a time no calendar can show is left out, and one that ends
 *   before it starts ends as it starts; a trip's dates are put in order, or
 *   taken from its bookings when they cannot be read;
 * - a zone this phone does not know is read as UTC;
 * - currencies are read in capitals, and an amount that is not a whole
 *   number of cents, pence or yen is left out;
 * - a document that is not a picture or a PDF is left out: Waymark only ever
 *   shows those two, and anything else would be handed to another app unseen.
 *
 * Trips with no readable date at all are left out.
 */
export function bundlesOf(archive: WaymarkArchive): TripBundle[] {
  const travelers = new Map(archive.travelers.map((t) => [t.id, travelerFromArchive(t)]));
  const byId = new Map(archive.trips.map((t) => [t.id, t]));
  const seenSegments = new Set<string>();
  const out: TripBundle[] = [];
  for (const t of byId.values()) {
    const segments = t.segments
      .map((s) => segmentFromArchive(s, t.id))
      .filter((x): x is Segment => x !== null)
      .map(withSaneTimes)
      .filter((x): x is Segment => x !== null && !seenSegments.has(x.id))
      .map((x) => (seenSegments.add(x.id), x));
    const read = tripWithSaneTimes(
      trip({
        id: t.id,
        name: t.name,
        destinationSummary: t.destinationSummary,
        startEpochMillis: t.start,
        endEpochMillis: t.end,
        homeZoneId: knownZoneOrUtc(t.homeZone),
        archived: t.archived,
        ...partyNotesOf(t)
      }),
      segments
    );
    if (!read) continue;
    out.push({
      trip: read,
      travelers: t.party.map((id) => travelers.get(id)).filter((x): x is Traveler => x !== undefined),
      segments,
      ideas: t.ideas.map((i) => ideaFromArchive(i, t.id)).filter((x): x is Idea => x !== null),
      costs: t.costs ? costsFromArchive(t.costs, t.id) : null,
      documents:
        t.documents
          ?.filter((d) => isKeptDocumentType(d.mime) && BASE64.test(d.data))
          .map((d) => ({
            id: d.id,
            tripId: t.id,
            segmentId: d.segment,
            expenseId: d.expense,
            name: d.name,
            mime: d.mime.toLowerCase(),
            dataBase64: d.data,
            code: d.code,
            addedAtMillis: d.added
          })) ?? null
    });
  }
  return out;
}

// — QR codes —————————————————————————————————————————————————————————————

/** How much of a trip a code carries: as much as fits, in this order. */
export type CodeDetail = 'EVERYTHING' | 'BOOKINGS_AND_NOTES' | 'BOOKINGS';
const CODE_DETAILS: readonly CodeDetail[] = ['EVERYTHING', 'BOOKINGS_AND_NOTES', 'BOOKINGS'];
export const CODE_DETAIL_OMITS: Record<CodeDetail, string | null> = {
  EVERYTHING: null,
  BOOKINGS_AND_NOTES: 'the ideas list',
  BOOKINGS: 'the ideas list and long notes'
};

export interface TripCode {
  payload: string;
  detail: CodeDetail;
}

/**
 * The archive as a QR code's payload, carrying as much as fits. Null when
 * even the bookings alone are more than a code can carry.
 */
export function toCode(archive: WaymarkArchive): TripCode | null {
  for (const detail of CODE_DETAILS) {
    const payload = encodeCode(lean(trimmed(archive, detail)));
    if (payload !== null) return { payload, detail };
  }
  return null;
}

function trimmed(archive: WaymarkArchive, detail: CodeDetail): WaymarkArchive {
  switch (detail) {
    case 'EVERYTHING':
      return archive;
    case 'BOOKINGS_AND_NOTES':
      return { ...archive, trips: archive.trips.map((t) => ({ ...t, ideas: [] })) };
    case 'BOOKINGS':
      return {
        ...archive,
        trips: archive.trips.map((t) => ({
          ...t,
          ideas: [],
          segments: t.segments.map((s) => ({ ...s, note: null, checkInNote: null, pickup: null, tips: null }))
        }))
      };
  }
}

const samePlaceRow = (a: ArchivePlace, b: ArchivePlace) =>
  a.name === b.name &&
  a.code === b.code &&
  a.city === b.city &&
  a.country === b.country &&
  a.lat === b.lat &&
  a.lon === b.lon &&
  a.zone === b.zone &&
  a.address === b.address;

/**
 * Everything a code can leave out because the receiving phone can work it
 * out: a station is its code, a booking's zones are its places' zones, and a
 * stay's destination is its origin. Costs stay out of codes altogether.
 */
function lean(archive: WaymarkArchive): WaymarkArchive {
  return {
    ...archive,
    trips: archive.trips.map((t) => ({
      ...t,
      costs: null,
      documents: null,
      segments: t.segments.map((row) => {
        const destination =
          row.destination && !samePlaceRow(row.destination, row.origin) ? row.destination : null;
        return {
          ...row,
          origin: leanPlace(row.origin),
          destination: destination ? leanPlace(destination) : null,
          startZone: row.startZone === row.origin.zone ? '' : row.startZone,
          endZone: row.endZone === (destination ?? row.origin).zone ? '' : row.endZone
        };
      })
    }))
  };
}

function leanPlace(p: ArchivePlace): ArchivePlace {
  if (p.code === null) return p;
  const found = findAirport(p.code);
  if (!found) return p;
  return samePlaceRow(placeToArchive(airportPlace(found)), p) ? archivePlace({ code: p.code }) : p;
}

/** The inverse of [lean], run on every read so a lean archive reads whole. */
function restore(archive: WaymarkArchive): WaymarkArchive {
  return {
    ...archive,
    trips: archive.trips.map((t) => ({
      ...t,
      segments: t.segments.map((row) => {
        const origin = restorePlace(row.origin);
        const destination = row.destination ? restorePlace(row.destination) : origin;
        return {
          ...row,
          origin,
          destination,
          startZone: row.startZone || origin.zone,
          endZone: row.endZone || destination.zone
        };
      })
    }))
  };
}

function restorePlace(p: ArchivePlace): ArchivePlace {
  if (p.code === null || p.name !== '') return p;
  const found = findAirport(p.code);
  return found ? placeToArchive(airportPlace(found)) : { ...p, name: p.code };
}

function encodeCode(archive: WaymarkArchive): string | null {
  const bytes = new TextEncoder().encode(compactJson(archive));
  const code = base64UrlEncode(zlibSync(bytes, { level: 9 }));
  return code.length <= MAX_CODE_CHARS ? code : null;
}

export function fromCode(code: string): WaymarkArchive {
  const bytes = base64UrlDecode(code.trim());
  if (bytes === null) throw new InvalidArchive('That code is not a Waymark trip.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  let tooLarge = false;
  const inflater = new Unzlib((chunk) => {
    size += chunk.length;
    // A trip is kilobytes; a "trip" that inflates past a megabyte is not one.
    if (size > MAX_INFLATED_BYTES) tooLarge = true;
    else chunks.push(chunk);
  });
  try {
    inflater.push(bytes, true);
  } catch (error) {
    if (tooLarge) throw new InvalidArchive('That code is too large to be a trip.');
    // A cut-off stream yields what it had, as java.util.zip does; the JSON
    // check below then refuses it.
    if (!/unexpected EOF/i.test(String((error as Error)?.message))) {
      throw new InvalidArchive('That code is not a Waymark trip.', { cause: error });
    }
  }
  if (tooLarge) throw new InvalidArchive('That code is too large to be a trip.');
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return decodeArchive(new TextDecoder().decode(out));
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Base64, URL alphabet, no padding (java.util.Base64.getUrlEncoder().withoutPadding()). */
function base64UrlEncode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = Math.min(4, Math.ceil(((bytes.length - i) * 8) / 6));
    for (let c = 0; c < chars; c++) out += B64[(n >> (18 - 6 * c)) & 63];
  }
  return out;
}

/** The URL decoder: padding optional, anything outside the alphabet refused. */
function base64UrlDecode(text: string): Uint8Array | null {
  const body = text.replace(/=+$/, '');
  if (text.length - body.length > 2 || !/^[A-Za-z0-9_-]*$/.test(body) || body.length % 4 === 1) return null;
  if (text.length !== body.length && text.length % 4 !== 0) return null;
  const out = new Uint8Array(Math.floor((body.length * 6) / 8));
  let bits = 0;
  let value = 0;
  let at = 0;
  for (const c of body) {
    value = (value << 6) | B64.indexOf(c);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = (value >> bits) & 0xff;
    }
  }
  return out;
}

// — Domain ⇄ file ———————————————————————————————————————————————————————

function archivePlace(fields: Partial<ArchivePlace>): ArchivePlace {
  return {
    name: '',
    code: null,
    city: '',
    country: '',
    lat: null,
    lon: null,
    zone: 'UTC',
    address: null,
    ...fields
  };
}

function placeToArchive(p: Place): ArchivePlace {
  return {
    name: p.name,
    code: p.code,
    city: p.city,
    country: p.country,
    lat: p.latitude,
    lon: p.longitude,
    zone: p.timeZoneId,
    address: p.address
  };
}

function placeFromArchive(p: ArchivePlace): Place {
  return place({
    name: p.name,
    code: p.code,
    city: p.city,
    country: p.country,
    latitude: p.lat,
    longitude: p.lon,
    timeZoneId: knownZoneOrUtc(p.zone),
    address: p.address
  });
}

function costsToArchive(c: TripCosts): ArchiveCosts {
  return {
    settleIn: c.settleCurrency,
    expenses: c.expenses.map((e) => ({
      id: e.id,
      description: e.description,
      amount: e.amount.minor,
      currency: e.amount.currency,
      paidBy: e.paidBy,
      among: [...e.splitAmong].sort(),
      day: e.spentOn.toString(),
      category: e.category,
      added: e.addedAtMillis,
      splitBy: e.split?.by ?? null,
      parts: e.split ? Object.fromEntries(Object.entries(e.split.parts).map(([k, v]) => [k, String(v)])) : {},
      segment: e.segmentId
    })),
    rates: c.rates.map((r) => ({
      currency: r.currency,
      perUnit: r.perUnit,
      asOf: r.asOf.toString(),
      manual: r.manual
    })),
    budget: c.budget.total,
    budgets: Object.fromEntries(Object.entries(c.budget.byCategory).map(([k, v]) => [k, String(v)]))
  };
}

/** A whole number of minor units at least 0, or null for anything else. */
function minorOf(text: string | number | null | undefined): number | null {
  const n = typeof text === 'number' ? text : text == null ? NaN : Number(text);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

function splitFromArchive(row: ArchiveExpense): ExpenseSplit | null {
  if (row.splitBy !== 'SHARES' && row.splitBy !== 'AMOUNTS') return null;
  const parts = Object.fromEntries(
    Object.entries(row.parts).flatMap(([id, v]) => {
      const n = minorOf(v);
      return n === null || n === 0 ? [] : [[id, n] as const];
    })
  );
  if (Object.keys(parts).length === 0) return null;
  // Exact amounts that do not add up to the whole are read as shares of it.
  const sum = Object.values(parts).reduce((a, b) => a + b, 0);
  return { by: row.splitBy === 'AMOUNTS' && sum !== row.amount ? 'SHARES' : row.splitBy, parts };
}

/**
 * A website from a file somebody sent: only a web address is kept, never a
 * `javascript:` or `intent:` link dressed as one.
 */
function safeWebsite(text: string | null): string | null {
  if (text === null) return null;
  return /^https?:\/\/[^\s]+$/i.test(text.trim()) ? text.trim() : null;
}

function costsFromArchive(c: ArchiveCosts, tripId: string): TripCosts {
  return tripCosts({
    settleCurrency:
      c.settleIn !== null && CURRENCY.test(c.settleIn.toUpperCase()) ? c.settleIn.toUpperCase() : null,
    expenses: c.expenses.flatMap((row) => {
      const day = parseDate(row.day);
      const currency = row.currency.toUpperCase();
      if (day === null || !Number.isSafeInteger(row.amount) || row.amount <= 0 || !CURRENCY.test(currency))
        return [];
      return [
        {
          id: row.id,
          tripId,
          description: row.description,
          amount: { minor: row.amount, currency },
          paidBy: row.paidBy,
          splitAmong: [...new Set(row.among)],
          spentOn: day,
          category: (EXPENSE_CATEGORIES as readonly string[]).includes(row.category)
            ? (row.category as TripCosts['expenses'][number]['category'])
            : 'OTHER',
          addedAtMillis: row.added,
          split: splitFromArchive(row),
          segmentId: row.segment
        }
      ];
    }),
    rates: c.rates.flatMap((row) => {
      const asOf = parseDate(row.asOf);
      const currency = row.currency.toUpperCase();
      if (asOf === null || !(row.perUnit > 0) || !Number.isFinite(row.perUnit) || !CURRENCY.test(currency))
        return [];
      return [{ currency, perUnit: row.perUnit, asOf, manual: row.manual }];
    }),
    budget: {
      total: minorOf(c.budget),
      byCategory: Object.fromEntries(
        Object.entries(c.budgets).flatMap(([category, v]) => {
          const n = minorOf(v);
          return n !== null && (SPENDING_CATEGORIES as readonly string[]).includes(category)
            ? [[category, n] as const]
            : [];
        })
      )
    }
  });
}

function travelerToArchive(t: Traveler): ArchiveTraveler {
  return {
    id: t.id,
    fullName: t.fullName,
    nickname: t.nickname,
    seat: t.seatPreference,
    loyalty: [...t.loyaltyRefs],
    phone: t.contactPhone,
    ids: t.identityDocs.map((d) => ({ kind: d.kind, label: d.label, expires: d.expires }))
  };
}

function travelerFromArchive(t: ArchiveTraveler): Traveler {
  return traveler({
    id: t.id,
    fullName: t.fullName,
    nickname: t.nickname,
    seatPreference: (SEAT_PREFERENCES as readonly string[]).includes(t.seat)
      ? (t.seat as Traveler['seatPreference'])
      : 'NONE',
    loyaltyRefs: [...t.loyalty],
    contactPhone: t.phone,
    identityDocs: t.ids
      .filter((d) => (d.kind === 'PASSPORT' || d.kind === 'VISA') && parseDate(d.expires) !== null)
      .map((d): IdentityDoc => ({ kind: d.kind as IdentityDoc['kind'], label: d.label, expires: d.expires }))
  });
}

const EMPTY_SEGMENT_ROW = {
  carrier: null,
  number: null,
  departureTerminal: null,
  departureGate: null,
  arrivalTerminal: null,
  arrivalGate: null,
  aircraft: null,
  cabin: null,
  seats: {},
  tickets: {},
  operatedBy: null,
  name: null,
  room: null,
  checkInNote: null,
  mode: null,
  provider: null,
  pickup: null,
  category: null,
  tips: null,
  phone: null,
  website: null,
  price: null,
  priceCurrency: null,
  cancelBy: null
};

function segmentToArchive(s: Segment): ArchiveSegment {
  const base: ArchiveSegment = {
    id: s.id,
    kind: s.kind,
    start: s.startEpochMillis,
    end: s.endEpochMillis,
    startZone: s.startZoneId,
    endZone: s.endZoneId,
    travelers: [...s.travelerIds],
    reference: s.confirmationCode,
    bookedWith: s.bookedWith,
    note: s.note,
    origin: placeToArchive(s.origin),
    destination: placeToArchive(destinationOf(s)),
    ...EMPTY_SEGMENT_ROW,
    phone: s.phone,
    website: s.website,
    price: s.price?.minor ?? null,
    priceCurrency: s.price?.currency ?? null,
    cancelBy: s.freeCancellationUntil
  };
  switch (s.kind) {
    case 'FLIGHT':
      return {
        ...base,
        carrier: s.carrierCode,
        number: s.flightNumber,
        departureTerminal: s.departureTerminal,
        departureGate: s.departureGate,
        arrivalTerminal: s.arrivalTerminal,
        arrivalGate: s.arrivalGate,
        aircraft: s.aircraft,
        cabin: s.cabin,
        seats: { ...s.seats },
        tickets: { ...s.ticketNumbers },
        operatedBy: s.operatedBy
      };
    case 'LODGING':
      return { ...base, name: s.propertyName, room: s.roomDescription, checkInNote: s.checkInNote };
    case 'GROUND':
      return {
        ...base,
        mode: s.mode,
        modeName: s.mode === 'OTHER' ? s.modeName : null,
        provider: s.provider,
        pickup: s.pickupInstruction
      };
    case 'EXPERIENCE':
      return { ...base, name: s.name, category: s.category, tips: s.curatedBy };
  }
}

/** Null for a kind this version does not know, rather than a guess at one. */
function segmentFromArchive(row: ArchiveSegment, tripId: string): Segment | null {
  const origin = placeFromArchive(row.origin);
  const destination = row.destination ? placeFromArchive(row.destination) : origin;
  const common = {
    id: row.id,
    tripId,
    startEpochMillis: row.start,
    endEpochMillis: row.end,
    startZoneId:
      row.startZone && knownZoneOrUtc(row.startZone) === row.startZone ? row.startZone : origin.timeZoneId,
    endZoneId:
      row.endZone && knownZoneOrUtc(row.endZone) === row.endZone ? row.endZone : destination.timeZoneId,
    travelerIds: [...new Set(row.travelers)],
    confirmationCode: row.reference,
    bookedWith: row.bookedWith,
    note: row.note,
    phone: row.phone,
    website: safeWebsite(row.website),
    price:
      minorOf(row.price) !== null && row.priceCurrency && CURRENCY.test(row.priceCurrency.toUpperCase())
        ? { minor: row.price!, currency: row.priceCurrency.toUpperCase() }
        : null,
    freeCancellationUntil: row.cancelBy !== null && isPlausibleMillis(row.cancelBy) ? row.cancelBy : null
  };
  switch (row.kind) {
    case 'FLIGHT':
      return flight({
        ...common,
        carrierCode: row.carrier ?? '',
        flightNumber: row.number ?? '',
        origin,
        destination,
        ticketNumbers: { ...row.tickets },
        departureTerminal: row.departureTerminal,
        departureGate: row.departureGate,
        arrivalTerminal: row.arrivalTerminal,
        arrivalGate: row.arrivalGate,
        aircraft: row.aircraft,
        cabin: row.cabin,
        seats: { ...row.seats },
        operatedBy: row.operatedBy
      });
    case 'LODGING':
      return lodging({
        ...common,
        propertyName: row.name ?? origin.name,
        origin,
        roomDescription: row.room,
        checkInNote: row.checkInNote
      });
    case 'GROUND':
      return ground({
        ...common,
        mode: (GROUND_MODES as readonly string[]).includes(row.mode ?? '')
          ? (row.mode as (typeof GROUND_MODES)[number])
          : 'TAXI',
        modeName: row.modeName ?? null,
        origin,
        destination,
        provider: row.provider,
        pickupInstruction: row.pickup
      });
    case 'EXPERIENCE':
      return experience({
        ...common,
        name: row.name ?? origin.name,
        category: row.category ?? '',
        origin,
        curatedBy: row.tips
      });
    default:
      return null;
  }
}

/** Notes kept only for people still on the trip, and only ones with words in them. */
function partyNotesOf(t: ArchiveTrip): { partyNotes?: Record<string, string> } {
  const notes = Object.entries(t.partyNotes ?? {}).filter(
    ([id, note]) => t.party.includes(id) && typeof note === 'string' && note.trim() !== ''
  );
  return notes.length > 0 ? { partyNotes: Object.fromEntries(notes) } : {};
}

function ideaToArchive(i: Idea): ArchiveIdea {
  return {
    id: i.id,
    title: i.title,
    kind: i.kind,
    city: i.city,
    place: i.place ? placeToArchive(i.place) : null,
    note: i.note,
    price: i.priceBand,
    costMinor: i.cost?.minor ?? null,
    costCurrency: i.cost?.currency ?? null,
    minutes: i.typicalMinutes,
    bestTime: i.bestTime,
    plannedDay: i.plannedDate?.toString() ?? null,
    interested: [...i.interestedTravelerIds],
    status: i.status,
    scheduledSegmentId: i.scheduledSegmentId,
    added: i.addedAtMillis
  };
}

function ideaFromArchive(row: ArchiveIdea, tripId: string): Idea | null {
  if (!(IDEA_KINDS as readonly string[]).includes(row.kind)) return null;
  return idea({
    id: row.id,
    tripId,
    title: row.title,
    kind: row.kind as Idea['kind'],
    city: row.city,
    place: row.place ? placeFromArchive(row.place) : null,
    note: row.note,
    priceBand: (PRICE_BANDS as readonly string[]).includes(row.price ?? '')
      ? (row.price as Idea['priceBand'])
      : null,
    cost:
      typeof row.costMinor === 'number' &&
      typeof row.costCurrency === 'string' &&
      Number.isInteger(row.costMinor) &&
      row.costMinor >= 0
        ? { minor: row.costMinor, currency: row.costCurrency }
        : null,
    typicalMinutes: row.minutes,
    bestTime: row.bestTime,
    plannedDate: parseDate(row.plannedDay),
    interestedTravelerIds: [...new Set(row.interested)],
    status: (IDEA_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as Idea['status'])
      : 'SAVED',
    scheduledSegmentId: row.scheduledSegmentId,
    addedAtMillis: row.added
  });
}
