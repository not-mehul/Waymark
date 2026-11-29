import { describe, expect, it } from 'vitest';
import { airportPlace, findAirport } from '../../src/catalog/airports';
import { net, settleBalances, type Balance } from '../../src/domain/costs';
import { icsText } from '../../src/domain/ics';
import { relative } from '../../src/domain/time-text';
import { liveJourneyOf } from '../../src/domain/live-journey';
import { flight, ground, parseMoney } from '../../src/domain/model';
import { ReminderPreferences } from '../../src/domain/reminders';
import { buildTimeline, type TimelineLink } from '../../src/domain/timeline';
import { parseBoardingPass } from '../../src/share/bcbp';
import { readBookingText } from '../../src/share/booking-text';
import { at, date, sample } from '../helpers';

// The cases the audit of November 2026 turned up, one describe per finding.

const today = date(2026, 10, 22);

describe('The email reader’s booking reference', () => {
  const ref = (text: string) => readBookingText(text, today).reference;

  it('is not the word after "confirmation" or "reference"', () => {
    expect(ref('This is your confirmation email.\nBooking reference: K7QH2P')).toBe('K7QH2P');
    expect(ref('Booking reference number: X7YZ3P')).toBe('X7YZ3P');
    expect(ref('Confirmation number #ABC123')).toBe('ABC123');
    expect(ref('See the confirmation below.')).toBeNull();
    expect(ref('CONFIRMATION: BELOW')).toBeNull();
  });

  it('can be letters alone, when printed in capitals', () => {
    expect(ref('Record locator: QWERTY')).toBe('QWERTY');
    expect(ref('PNR is ZXCVBN')).toBe('ZXCVBN');
  });
});

describe('Flights far apart', () => {
  const s = sample();
  const sfo = airportPlace(findAirport('SFO')!);
  const lhr = airportPlace(findAirport('LHR')!);
  const leg = (
    id: string,
    from: typeof sfo,
    to: typeof sfo,
    day: number,
    departs: string,
    arrives: string,
    nextDay = false
  ) =>
    flight({
      id,
      tripId: s.trip.id,
      carrierCode: 'BA',
      flightNumber: id === 'out' ? '286' : '287',
      origin: from,
      destination: to,
      startEpochMillis: at(date(2026, 5, day), departs, from.timeZoneId),
      endEpochMillis: at(date(2026, 5, nextDay ? day + 1 : day), arrives, to.timeZoneId),
      startZoneId: from.timeZoneId,
      endZoneId: to.timeZoneId
    });
  const linkBetween = (segments: ReturnType<typeof leg>[]) =>
    buildTimeline(
      { trip: s.trip, party: { tripId: s.trip.id, travelers: s.travelers }, segments },
      { nowMillis: 0 }
    ).find((e): e is TimelineLink => e.type === 'link');

  it('a fortnight apart are free time, not a connection', () => {
    const link = linkBetween([
      leg('out', sfo, lhr, 14, '16:20', '10:55', true),
      leg('back', lhr, sfo, 29, '13:00', '16:00')
    ]);
    expect(link?.nature).toBe('FREE_TIME');
    expect(link?.verdict).toBeNull();
  });

  it('a few hours apart are still a connection', () => {
    const link = linkBetween([
      leg('out', sfo, lhr, 14, '16:20', '10:55', true),
      leg('back', lhr, sfo, 15, '14:00', '17:00')
    ]);
    expect(link?.nature).toBe('CONNECTION');
  });
});

describe('A rental car kept for a week', () => {
  it('is not a journey counted down on the lock screen', () => {
    const cdg = airportPlace(findAirport('CDG')!);
    const start = Date.UTC(2026, 5, 1, 9);
    const car = ground({
      id: 'car',
      tripId: 't',
      mode: 'RENTAL_CAR',
      origin: cdg,
      destination: cdg,
      startEpochMillis: start,
      endEpochMillis: start + 7 * 86_400_000,
      startZoneId: cdg.timeZoneId,
      endZoneId: cdg.timeZoneId
    });
    expect(liveJourneyOf([car], ReminderPreferences.DEFAULT, start + 3 * 86_400_000)).toBeNull();
    const train = { ...car, id: 'train', mode: 'TRAIN' as const, endEpochMillis: start + 3 * 3_600_000 };
    expect(liveJourneyOf([train], ReminderPreferences.DEFAULT, start + 3_600_000)?.segment.id).toBe('train');
  });
});

describe('Amounts typed by hand', () => {
  const minor = (text: string, currency = 'EUR') => parseMoney(text, currency)?.minor ?? null;

  it('refuse what cannot be meant', () => {
    expect(minor('0.001')).toBeNull();
    expect(minor('0,500')).toBeNull();
    expect(minor('1.5.3')).toBeNull();
    expect(minor('1,23,4')).toBeNull();
    expect(minor('1.234,5.6')).toBeNull();
  });

  it('still read every way people write them', () => {
    expect(minor('12.5')).toBe(1250);
    expect(minor('12,50')).toBe(1250);
    expect(minor('1,200')).toBe(120_000);
    expect(minor('1.200,50')).toBe(120_050);
    expect(minor('1,234,567.89')).toBe(123_456_789);
    expect(minor('1 200')).toBe(120_000);
    expect(minor('1 200,00')).toBe(120_000);
    expect(minor('0,5')).toBe(50);
    expect(minor('.5')).toBe(50);
    expect(minor('1,200', 'JPY')).toBe(1200);
    expect(minor('1,200', 'KWD')).toBe(1200);
  });
});

describe('Settling up', () => {
  const balance = (id: string, n: number): Balance => ({
    travelerId: id,
    paid: Math.max(n, 0),
    share: Math.max(-n, 0),
    repaid: 0
  });
  const squares = (balances: Balance[]) => {
    const left = new Map(balances.map((b) => [b.travelerId, net(b)]));
    for (const t of settleBalances(balances)) {
      left.set(t.from, left.get(t.from)! + t.amount);
      left.set(t.to, left.get(t.to)! - t.amount);
    }
    return [...left.values()].every((v) => v === 0);
  };

  it('takes the fewest payments, where the largest-first rule takes more', () => {
    const balances = [balance('a', -4), balance('b', -3), balance('c', -3), balance('x', 6), balance('y', 4)];
    expect(settleBalances(balances)).toHaveLength(3);
    expect(squares(balances)).toBe(true);
  });

  it('squares a party too large to search exactly', () => {
    const balances = Array.from({ length: 20 }, (_, i) => balance(`p${i}`, i < 10 ? -(i + 1) : i - 9));
    expect(squares(balances)).toBe(true);
    expect(settleBalances(balances).length).toBeLessThan(20);
  });
});

describe('Names on a boarding pass', () => {
  const leg = 'ABC123 SFOLHRBA 0286 134Y021A0001 100';
  const name = (field: string) => parseBoardingPass(`M1${field.padEnd(20)}E${leg}`, today)[0]?.passenger;

  it('lose the title, and only the title', () => {
    expect(name('SMITH/WILLIAMS')).toBe('Williams Smith');
    expect(name('SMITH/JANE MRS')).toBe('Jane Smith');
    expect(name('SMITH/JANEMRS')).toBe('Jane Smith');
    expect(name('DOE/JOHNMSTR')).toBe('John Doe');
    expect(name('LEE/JANEMISS')).toBe('Jane Lee');
    expect(name('LEE/ANN MS')).toBe('Ann Lee');
    expect(name('KIM/ALEXANDR')).toBe('Alexandr Kim');
  });
});

describe('Calendar text', () => {
  it('escapes a lone carriage return as a line break', () => {
    expect(icsText('a\rb\r\nc\nd')).toBe('a\\nb\\nc\\nd');
  });
});

describe('Bookings days apart (UI review, phase 1)', () => {
  it('are free time, not a transfer with a verdict', () => {
    const s = sample();
    const timeline = buildTimeline(
      { trip: s.trip, party: { tripId: s.trip.id, travelers: s.travelers }, segments: s.segments },
      { nowMillis: 0 }
    );
    const judged = timeline.filter(
      (e): e is TimelineLink => e.type === 'link' && e.gapMinutes > 24 * 60 && e.verdict !== null
    );
    expect(judged).toEqual([]);
    expect(
      timeline.some((e) => e.type === 'link' && e.gapMinutes > 24 * 60 && e.nature === 'FREE_TIME')
    ).toBe(true);
  });
});

describe('Countdowns', () => {
  it('read in days from two days out, and in hours closer in', () => {
    const now = Date.UTC(2026, 4, 16, 9);
    const hours = (h: number) => now + h * 3_600_000;
    expect(relative(hours(6 * 24 + 14), now)).toBe('in 6 days');
    expect(relative(hours(6 * 24 + 16), now)).toBe('in 7 days');
    expect(relative(hours(6 * 24 + 7), now)).toBe('in 6 days');
    expect(relative(hours(47), now)).toBe('in 1d 23h');
    expect(relative(hours(-72), now)).toBe('3 days ago');
  });
});
