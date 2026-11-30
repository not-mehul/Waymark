// Hotel stays and train legs read out of a confirmation email, beside the
// flights booking-text.ts finds. The same skimming reader: a stay is a
// check-in date followed by a check-out date, with the hotel's name above
// them; a train is a service and number ("Eurostar 9014", "ICE 578") with
// two stations and two times after it. Nothing is sent anywhere.

import { resolvePlace, type ResolvedPlace } from '../catalog/places';
import { flightLeg } from '../domain/leg-times';
import { ground, lodging, type Ground, type LatLon, type Lodging } from '../domain/model';
import {
  compareDates,
  daysBetween,
  localTime,
  zonedOf,
  type LocalDate,
  type LocalTime
} from '../domain/time';
import { datesIn, TIME, timeOf } from './booking-text';

export interface FoundStay {
  /** Where in the text the stay was read, to keep several in order. */
  at: number;
  name: string | null;
  address: string | null;
  checkIn: LocalDate | null;
  checkOut: LocalDate | null;
  checkInTime: LocalTime | null;
  checkOutTime: LocalTime | null;
}

export interface FoundTrain {
  at: number;
  /** The service as printed: "Eurostar 9014", "ICE 578". */
  service: string;
  date: LocalDate | null;
  from: string | null;
  to: string | null;
  departs: LocalTime | null;
  arrives: LocalTime | null;
  /** "Coach 5, seat 61", when the email gives one. */
  place: string | null;
}

export function isStayComplete(s: FoundStay): boolean {
  return (
    s.name !== null && s.checkIn !== null && s.checkOut !== null && compareDates(s.checkIn, s.checkOut) < 0
  );
}

export function isTrainComplete(t: FoundTrain): boolean {
  return t.date !== null && t.from !== null && t.to !== null && t.departs !== null && t.arrives !== null;
}

// — Stays ———————————————————————————————————————————————————————————————

const CHECK_IN = /\bcheck[\s-]?in\b/gi;
const CHECK_OUT = /\bcheck[\s-]?out\b/gi;
/** How far after a check-in or check-out label its date and time are looked for. */
const LABEL_REACH = 90;
const LONGEST_STAY = 90;

const STAY_WORD =
  /\b(?:Hotel|Hostel|Inn|Suites|Resort|Ryokan|Lodge|Apartments?|Aparthotel|Guesthouse|Guest House|B&B|Motel|Pousada|Riad)\b/;
const NAME_LABEL = /\b(?:hotel|property|accommodation)(?:\s+name)?\s*:\s*([^\n]{2,80})/gi;
const STAY_AT = /\b(?:stay|reservation|booking) at\s+([^\n.,!;]{2,60})/gi;
const ADDRESS = /\baddress\s*:\s*([^\n]{4,140})/gi;

export function readStays(text: string, today: LocalDate): FoundStay[] {
  const ins = [...text.matchAll(CHECK_IN)].map((m) => m.index!);
  const outs = [...text.matchAll(CHECK_OUT)].map((m) => m.index!);
  const names = namesIn(text);
  const addresses = [...text.matchAll(ADDRESS)].map((m) => [m.index!, clean(m[1]!)] as const);
  const stays: FoundStay[] = [];
  ins.forEach((at, i) => {
    const nextIn = ins[i + 1] ?? text.length;
    const out = outs.find((o) => o > at && o < nextIn);
    if (out === undefined) return;
    const inPart = dateAndTime(text, at, Math.min(out, at + LABEL_REACH), today);
    const outPart = dateAndTime(text, out, Math.min(nextIn, out + LABEL_REACH), today);
    if (!inPart.date || !outPart.date) return;
    const nights = daysBetween(inPart.date, outPart.date);
    if (nights < 1 || nights > LONGEST_STAY) return;
    stays.push({
      at,
      name: closestBefore(names, at),
      address: closestBefore(addresses, at),
      checkIn: inPart.date,
      checkOut: outPart.date,
      checkInTime: inPart.time,
      checkOutTime: outPart.time
    });
  });
  return stays;
}

/** Hotel names: after a label, after "your stay at", or a line with a hotel word in it. */
function namesIn(text: string): (readonly [number, string])[] {
  const found: [number, string][] = [];
  for (const m of text.matchAll(NAME_LABEL)) found.push([m.index!, clean(m[1]!)]);
  for (const m of text.matchAll(STAY_AT)) found.push([m.index!, clean(m[1]!)]);
  let offset = 0;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.length <= 80 && STAY_WORD.test(trimmed) && !/check[\s-]?(?:in|out)/i.test(trimmed)) {
      const name = clean(trimmed.replace(/^(?:hotel|property|accommodation)(?:\s+name)?\s*:\s*/i, ''));
      if (name.length >= 3) found.push([offset, name]);
    }
    offset += line.length + 1;
  }
  return found.filter(([, name]) => name !== '').sort((a, b) => a[0] - b[0]);
}

/** The nearest one written before [at], else the first one at all. */
function closestBefore(items: readonly (readonly [number, string])[], at: number): string | null {
  let best: string | null = null;
  for (const [where, value] of items) if (where <= at) best = value;
  return best ?? items[0]?.[1] ?? null;
}

function dateAndTime(
  text: string,
  from: number,
  until: number,
  today: LocalDate
): { date: LocalDate | null; time: LocalTime | null } {
  const part = text.substring(from, until);
  const date = datesIn(part, today)[0]?.[2] ?? null;
  const time = [...part.matchAll(TIME)].map(timeOf).find((t) => t !== null) ?? null;
  return { date, time };
}

/** A name or an address without the punctuation and labels around it. */
function clean(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[\s:–—-]+|[\s.,;:–—-]+$/g, '')
    .trim();
}

// — Trains ——————————————————————————————————————————————————————————————

/** A service with its number. "Train 9014" counts too; a bare number does not. */
const TRAIN =
  /\b(Eurostar|ICE|TGV(?: INOUI)?|OUIGO|Ouigo|Thalys|Lyria|Frecciarossa|Frecciargento|Italo|AVE|Alvia|Railjet|Acela|Amtrak|Nozomi|Hikari|Kodama|Sakura|Mizuho|Hayabusa|Komachi|EuroCity|InterCity|Train)\s*(?:no\.?|number|#)?\s*(\d{1,5})\b/g;
const TRAIN_WINDOW = 320;
const ARROW = /^(.+?)\s*(?:→|->|⟶|–|—|\s-\s|\bto\b)\s*(.+)$/i;
const FROM_LABEL = /\b(?:from|depart(?:s|ure|ing)?|leaves?)\b\s*:?\s+([^\n]+)/i;
const TO_LABEL = /\b(?:to|arriv(?:es|al|ing)?)\b\s*:?\s+([^\n]+)/i;
const COACH = /\b(?:coach|car(?:riage)?)\s*:?\s*(\w{1,3})\b[^\n]{0,12}?\bseats?\s*:?\s*(\w{1,4})\b/i;

export function readTrains(text: string, today: LocalDate): FoundTrain[] {
  const hits = [...text.matchAll(TRAIN)];
  const trains: FoundTrain[] = [];
  hits.forEach((hit, index) => {
    const start = hit.index!;
    const end = start + hit[0].length;
    const next = hits[index + 1]?.index ?? text.length;
    const window = text.substring(end, Math.min(next, end + TRAIN_WINDOW));
    const [from, to] = stationsIn(window);
    if (!from && !to) return;
    const times = [...window.matchAll(TIME)]
      .map(timeOf)
      .filter((t): t is LocalTime => t !== null)
      .slice(0, 2);
    const dates = datesIn(text.substring(0, end + window.length), today);
    // The date closest to the service, above it or after it.
    const date =
      dates
        .map(([first, last, d]) => [first > end ? first - end : start - last, d] as const)
        .sort((a, b) => a[0] - b[0])[0]?.[1] ?? null;
    const coach = COACH.exec(window);
    trains.push({
      at: start,
      service: `${hit[1]} ${hit[2]}`,
      date,
      from,
      to,
      departs: times[0] ?? null,
      arrives: times[1] ?? null,
      place: coach ? `Coach ${coach[1]}, seat ${coach[2]}` : null
    });
  });
  return trains;
}

/** Two stations: "London St Pancras → Paris Nord" on one line, else "From:" and "To:" lines. */
function stationsIn(window: string): [string | null, string | null] {
  const lines = window
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
  for (const line of lines.slice(0, 3)) {
    const arrow = ARROW.exec(line);
    if (!arrow) continue;
    const from = station(arrow[1]!);
    const to = station(arrow[2]!);
    if (from && to) return [from, to];
  }
  let from: string | null = null;
  let to: string | null = null;
  for (const line of lines) {
    from ??= station(FROM_LABEL.exec(line)?.[1] ?? '');
    const arrival = TO_LABEL.exec(line);
    if (arrival && !FROM_LABEL.test(line.substring(0, arrival.index))) to ??= station(arrival[1]!);
  }
  return [from, to];
}

const LEADING_WORDS = /^\s*(?:from|to|dep|departs?|departure|arr|arrives?|arrival)\b\.?\s*:?\s*/i;
const LABEL_ONLY = /^(?:dep|departs?|departure|arr|arrives?|arrival|from|to|train|seat|coach|platform)$/i;
const TRAILING_WORDS = /\s+(?:dep|depart|departs|departure|arr|arrive|arrives|arrival|at|on)\.?$/i;

/** A station's name out of the words around it, or null when what is left is no name. */
function station(text: string): string | null {
  let name = text;
  const cut = name.search(/[\d,(|;·•]|\s(?:at|on|platform|coach|seat|car)\b/i);
  if (cut >= 0) name = name.substring(0, cut);
  name = name.replace(LEADING_WORDS, '');
  for (let i = 0; i < 3; i++) name = name.replace(TRAILING_WORDS, '');
  name = clean(name);
  if (LABEL_ONLY.test(name)) return null;
  return /\p{L}{2}/u.test(name) && name.length <= 60 ? name : null;
}

// — Bookings ————————————————————————————————————————————————————————————

const CHECK_IN_DEFAULT = localTime(15, 0);
const CHECK_OUT_DEFAULT = localTime(11, 0);

/**
 * A complete stay as a booking on [tripId], placed where the address or the
 * name says ([fallbackZoneId] when neither names anywhere). Null when
 * something is missing.
 */
export function stayOf(
  found: FoundStay,
  tripId: string,
  id: string,
  reference: string | null,
  fallbackZoneId: string
): Lodging | null {
  if (!isStayComplete(found)) return null;
  const name = found.name!;
  const where = [found.address, name]
    .filter((t): t is string => t !== null)
    .map((t) => resolvePlace(t, null, fallbackZoneId))
    .find((r) => r.match !== 'TYPED');
  const zone = where?.place.timeZoneId ?? fallbackZoneId;
  const start = zonedOf(found.checkIn!, found.checkInTime ?? CHECK_IN_DEFAULT, zone);
  const end = zonedOf(found.checkOut!, found.checkOutTime ?? CHECK_OUT_DEFAULT, zone);
  if (end.epochMilliseconds <= start.epochMilliseconds) return null;
  return lodging({
    id,
    tripId,
    propertyName: name,
    origin: {
      ...(where?.place ?? { code: null, city: '', country: '', latitude: null, longitude: null }),
      name,
      address: found.address,
      timeZoneId: zone
    },
    startEpochMillis: start.epochMilliseconds,
    endEpochMillis: end.epochMilliseconds,
    startZoneId: zone,
    endZoneId: zone,
    confirmationCode: reference
  });
}

/** A complete train leg as a booking, each station in its own zone where it can be placed. */
export function trainOf(
  found: FoundTrain,
  tripId: string,
  id: string,
  reference: string | null,
  fallbackZoneId: string
): Ground | null {
  if (!isTrainComplete(found)) return null;
  const from = stationPlace(found.from!, null, fallbackZoneId);
  const to = stationPlace(
    found.to!,
    from.match === 'TYPED' ? null : positionOrNull(from.place),
    fallbackZoneId
  );
  // A station only one end of which can be placed is in the same country as the other, near enough.
  const fromZone =
    from.match === 'TYPED' && to.match !== 'TYPED' ? to.place.timeZoneId : from.place.timeZoneId;
  const toZone = to.match === 'TYPED' && from.match !== 'TYPED' ? from.place.timeZoneId : to.place.timeZoneId;
  const leg = flightLeg(found.date!, found.departs!, fromZone, found.arrives!, toZone);
  if (!leg) return null;
  return ground({
    id,
    tripId,
    mode: 'TRAIN',
    provider: found.service,
    origin: { ...from.place, name: found.from!, timeZoneId: fromZone },
    destination: { ...to.place, name: found.to!, timeZoneId: toZone },
    startEpochMillis: leg.departure.epochMilliseconds,
    endEpochMillis: leg.arrival.epochMilliseconds,
    startZoneId: fromZone,
    endZoneId: toZone,
    confirmationCode: reference,
    note: found.place
  });
}

/**
 * A station by its whole name, else by the words it starts with: "London St
 * Pancras International" is in London, whatever the gazetteer calls the station.
 */
function stationPlace(name: string, near: LatLon | null, fallbackZoneId: string): ResolvedPlace {
  const words = name.split(/\s+/);
  for (let n = words.length; n >= 1; n--) {
    const reading = resolvePlace(words.slice(0, n).join(' '), near, fallbackZoneId);
    if (reading.match !== 'TYPED') return reading;
  }
  return resolvePlace(name, near, fallbackZoneId);
}

function positionOrNull(p: { latitude: number | null; longitude: number | null }) {
  return p.latitude !== null && p.longitude !== null
    ? { latitude: p.latitude, longitude: p.longitude }
    : null;
}
