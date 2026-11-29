import { beforeAll, describe, expect, it } from 'vitest';
import { renderIcs } from '../../src/domain/ics';
import { segmentEnd, segmentStart, type Flight, type Lodging } from '../../src/domain/model';
import { calendarBookings, isCalendar, parseCalendar } from '../../src/share/calendar-read';
import { date, dossierOf, installWorldPlaces, sample, t } from '../helpers';

beforeAll(installWorldPlaces);

const calendar = (...events: string[][]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']),
    'END:VCALENDAR'
  ].join('\r\n');

describe('Reading a calendar file', () => {
  it('an airline’s event is a flight at the event’s own times', () => {
    const ics = calendar([
      'SUMMARY:BA286 San Francisco to London',
      'DTSTART;TZID=America/Los_Angeles:20260514T162000',
      'DTEND;TZID=Europe/London:20260515T105500',
      'LOCATION:San Francisco International (SFO)',
      'DESCRIPTION:Booking reference: K7QH2P\\nFrom SFO to LHR\\nClub World',
      'BEGIN:VALARM',
      'DESCRIPTION:Time to go',
      'END:VALARM'
    ]);
    expect(isCalendar(ics)).toBe(true);
    const events = parseCalendar(ics, 'UTC');
    expect(events).toHaveLength(1);
    expect(events[0]!.description).toContain('From SFO to LHR');
    const { bookings, skipped } = calendarBookings(events, 'UTC');
    expect(skipped).toBe(0);
    const flight = bookings[0] as Flight;
    expect(flight.kind).toBe('FLIGHT');
    expect(flight.carrierCode).toBe('BA');
    expect(flight.origin.code).toBe('SFO');
    expect(flight.destination.code).toBe('LHR');
    expect(segmentStart(flight).toPlainTime()).toEqual(t('16:20'));
    expect(segmentEnd(flight).toPlainTime()).toEqual(t('10:55'));
    expect(flight.confirmationCode).toBe('K7QH2P');
    expect(flight.cabin).toBe('Club World');
  });

  it('an all-day hotel event is a stay, and a holiday is left out', () => {
    const ics = calendar(
      [
        'SUMMARY:Hotel Lisboa Plaza',
        'DTSTART;VALUE=DATE:20260612',
        'DTEND;VALUE=DATE:20260615',
        'LOCATION:Travessa do Salitre 7\\, Lisbon\\, Portugal'
      ],
      ['SUMMARY:Bank holiday', 'DTSTART;VALUE=DATE:20260525', 'DTEND;VALUE=DATE:20260526']
    );
    const { bookings, skipped } = calendarBookings(parseCalendar(ics, 'UTC'), 'UTC');
    expect(skipped).toBe(1);
    const stay = bookings[0] as Lodging;
    expect(stay.kind).toBe('LODGING');
    expect(stay.propertyName).toBe('Hotel Lisboa Plaza');
    expect(stay.startZoneId).toBe('Europe/Lisbon');
    expect(segmentStart(stay).toPlainDate()).toEqual(date(2026, 6, 12));
    expect(segmentEnd(stay).toPlainDate()).toEqual(date(2026, 6, 15));
  });

  it('anything else with a time is a plan at its place', () => {
    const ics = calendar([
      'SUMMARY:Dinner at Cervejaria Ramiro',
      'DTSTART;TZID=Europe/Lisbon:20260613T200000',
      'DTEND;TZID=Europe/Lisbon:20260613T220000',
      'LOCATION:Lisbon'
    ]);
    const [plan] = calendarBookings(parseCalendar(ics, 'UTC'), 'UTC').bookings;
    expect(plan!.kind).toBe('EXPERIENCE');
    expect(plan!.origin.city).toBe('Lisbon');
    expect(segmentStart(plan!).toPlainTime()).toEqual(t('20:00'));
  });

  it('Waymark’s own calendar comes back as the same kinds of booking', () => {
    const bundle = sample();
    const ics = renderIcs(dossierOf(bundle), 0);
    const { bookings } = calendarBookings(parseCalendar(ics, 'UTC'), 'UTC');
    expect(bookings).toHaveLength(bundle.segments.length);
    const byStart = (a: { startEpochMillis: number }, b: { startEpochMillis: number }) =>
      a.startEpochMillis - b.startEpochMillis;
    const original = [...bundle.segments].sort(byStart);
    const read = [...bookings].sort(byStart);
    expect(read.map((s) => s.kind)).toEqual(original.map((s) => s.kind));
    expect(read.map((s) => s.startEpochMillis)).toEqual(original.map((s) => s.startEpochMillis));
    expect(read.find((s) => s.kind === 'FLIGHT')!.confirmationCode).toBe('K7QH2P');
  });

  it('a file that is not a calendar is not read as one', () => {
    expect(isCalendar('{"format":"waymark"}')).toBe(false);
    expect(parseCalendar('BEGIN:VCALENDAR\r\nEND:VCALENDAR', 'UTC')).toEqual([]);
  });
});
