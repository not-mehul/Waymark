import { describe, expect, it } from 'vitest';
import { ReminderPreferences } from '../../src/domain/reminders';
import { readTripText } from '../../src/share/files';
import { bundlesOf, decodeArchive, isKeptDocumentType } from '../../src/share/trip-archive';
import { shellSchedule, widgetEntries } from '../../src/state/shell-data';
import { sample } from '../helpers';

// A trip file is somebody else's text. Whatever it says, what reaches the
// database is something every screen can show and every sum can count.

const DAY = Date.UTC(2026, 11, 11);
const file = (trips: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 'waymark',
    version: 1,
    exportedAt: 0,
    travelers: [{ id: 'p1', fullName: 'Ann Lee' }],
    trips,
    ...extra
  });
const tripRow = (fields: Record<string, unknown> = {}) => ({
  id: 't1',
  name: 'Lisbon',
  start: DAY,
  end: DAY + 2 * 86_400_000,
  homeZone: 'Europe/Lisbon',
  party: ['p1'],
  ...fields
});
const visit = (id: string, start: number, end: number, fields: Record<string, unknown> = {}) => ({
  id,
  kind: 'EXPERIENCE',
  start,
  end,
  name: 'Museum',
  origin: { name: 'Gulbenkian', zone: 'Europe/Lisbon' },
  ...fields
});
const read = (text: string) => bundlesOf(decodeArchive(text));

describe('Values in a trip file', () => {
  it('leaves out a booking at a time no calendar can show', () => {
    const [trip] = read(
      file([tripRow({ segments: [visit('bad', 9e15, 9e15 + 1), visit('ok', DAY, DAY + 3_600_000)] })])
    );
    expect(trip!.segments.map((s) => s.id)).toEqual(['ok']);
  });

  it('ends a booking that ends before it starts as it starts', () => {
    const [trip] = read(file([tripRow({ segments: [visit('s', DAY + 7_200_000, DAY)] })]));
    expect(trip!.segments[0]!.endEpochMillis).toBe(DAY + 7_200_000);
  });

  it('puts a trip’s dates in order, or takes them from its bookings', () => {
    expect(read(file([tripRow({ start: DAY + 86_400_000, end: DAY })]))[0]!.trip).toMatchObject({
      startEpochMillis: DAY,
      endEpochMillis: DAY + 86_400_000
    });
    const fromBookings = read(
      file([tripRow({ start: 9e15, end: 9e15, segments: [visit('s', DAY, DAY + 60_000)] })])
    );
    expect(fromBookings[0]!.trip).toMatchObject({ startEpochMillis: DAY, endEpochMillis: DAY + 60_000 });
  });

  it('leaves out a trip with no readable date at all, and says how many', () => {
    const incoming = readTripText(file([tripRow({ start: 9e15, end: 9e15 }), tripRow({ id: 't2' })]));
    expect(incoming).toMatchObject({ kind: 'trips', skipped: 1 });
    const none = readTripText(file([tripRow({ start: 9e15, end: 9e15 })]));
    expect(none).toMatchObject({ kind: 'problem', title: 'Nothing to open' });
  });

  it('reads a trip named twice once, as its last copy', () => {
    const trips = read(file([tripRow({ name: 'First' }), tripRow({ name: 'Second' })]));
    expect(trips.map((t) => t.trip.name)).toEqual(['Second']);
  });

  it('reads a zone this phone does not know as UTC', () => {
    const [trip] = read(
      file([
        tripRow({
          homeZone: 'Mars/Olympus',
          segments: [
            visit('s', DAY, DAY + 1, { startZone: 'Nowhere', origin: { name: 'x', zone: 'Also/Nowhere' } })
          ]
        })
      ])
    );
    expect(trip!.trip.homeZoneId).toBe('UTC');
    expect(trip!.segments[0]).toMatchObject({ startZoneId: 'UTC', endZoneId: 'UTC' });
    expect(trip!.segments[0]!.origin.timeZoneId).toBe('UTC');
  });

  it('reads currencies in capitals, and only whole minor units', () => {
    const [trip] = read(
      file([
        tripRow({
          costs: {
            settleIn: 'usd',
            expenses: [
              {
                id: 'e1',
                description: 'Lunch',
                amount: 1250,
                currency: 'eur',
                paidBy: 'p1',
                day: '2026-12-11'
              },
              {
                id: 'e2',
                description: 'Half a cent',
                amount: 12.5,
                currency: 'EUR',
                paidBy: 'p1',
                day: '2026-12-11'
              },
              {
                id: 'e3',
                description: 'Not money',
                amount: 100,
                currency: 'e1',
                paidBy: 'p1',
                day: '2026-12-11'
              }
            ],
            rates: [{ currency: 'eur', perUnit: 1.1, asOf: '2026-12-11' }]
          }
        })
      ])
    );
    expect(trip!.costs!.settleCurrency).toBe('USD');
    expect(trip!.costs!.expenses.map((e) => [e.id, e.amount.currency])).toEqual([['e1', 'EUR']]);
    expect(trip!.costs!.rates.map((r) => r.currency)).toEqual(['EUR']);
  });

  it('keeps pictures and PDFs, and nothing else', () => {
    const doc = (id: string, mime: string, data = 'AAAA') => ({ id, mime, data, name: id });
    const [trip] = read(
      file([
        tripRow({
          documents: [
            doc('pass', 'image/png'),
            doc('ticket', 'application/PDF'),
            doc('page', 'text/html', 'PHNjcmlwdD4='),
            doc('app', 'application/vnd.android.package-archive'),
            doc('garbled', 'image/png', 'not base64!')
          ]
        })
      ])
    );
    expect(trip!.documents!.map((d) => [d.id, d.mime])).toEqual([
      ['pass', 'image/png'],
      ['ticket', 'application/pdf']
    ]);
    expect(isKeptDocumentType('image/svg+xml')).toBe(true);
    expect(isKeptDocumentType('text/html')).toBe(false);
  });

  it('a file that is a backup says so; a shared trip does not', () => {
    expect(readTripText(file([tripRow()], { backup: true }))).toMatchObject({ backup: true });
    expect(readTripText(file([tripRow()]))).toMatchObject({ backup: false });
  });
});

describe('One damaged booking among good ones', () => {
  const bundle = sample();
  const bad = { ...bundle.segments[0]!, id: 'bad', startEpochMillis: 9e15, endEpochMillis: 9e15 + 1 };
  const now = bundle.segments[0]!.startEpochMillis - 3 * 86_400_000;

  it('still leaves the reminders of every other booking', () => {
    const good = shellSchedule(bundle.segments, ReminderPreferences.DEFAULT, now);
    const withBad = shellSchedule([...bundle.segments, bad], ReminderPreferences.DEFAULT, now);
    expect(withBad).toEqual(good);
  });

  it('still leaves the widget its bookings', () => {
    const rows = [...bundle.segments, bad].map((s) => [bundle.trip, s] as const);
    expect(widgetEntries(rows).map((e) => e.segmentId)).not.toContain('bad');
    expect(widgetEntries(rows)).toHaveLength(Math.min(12, bundle.segments.length));
  });
});
