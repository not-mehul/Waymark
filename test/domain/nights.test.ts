import { describe, expect, it } from 'vitest';
import { flight, ground, lodging, experience, place, type Segment } from '../../src/domain/model';
import { stayClashes, unbookedNights } from '../../src/domain/nights';
import { buildTimeline, type DayBreak, type TimelineEntry } from '../../src/domain/timeline';
import { at, date, dossierOf, instant, sample } from '../helpers';

const pacific = 'America/Los_Angeles';
const tokyo = 'Asia/Tokyo';
const sfo = place({
  name: 'San Francisco International',
  code: 'SFO',
  city: 'San Francisco',
  country: 'US',
  latitude: 37.62,
  longitude: -122.38,
  timeZoneId: pacific
});
const nrt = place({
  name: 'Narita International',
  code: 'NRT',
  city: 'Tokyo',
  country: 'JP',
  latitude: 35.77,
  longitude: 140.39,
  timeZoneId: tokyo
});
const hnd = place({
  name: 'Haneda',
  code: 'HND',
  city: 'Tokyo',
  country: 'JP',
  latitude: 35.55,
  longitude: 139.78,
  timeZoneId: tokyo
});
const kyoto = place({
  name: 'Kyoto Station',
  city: 'Kyoto',
  country: 'JP',
  latitude: 34.98,
  longitude: 135.76,
  timeZoneId: tokyo
});

const out = flight({
  id: 'ua837',
  tripId: 't',
  carrierCode: 'UA',
  flightNumber: '837',
  origin: sfo,
  destination: nrt,
  startEpochMillis: at(date(2026, 12, 13), '11:20', pacific),
  endEpochMillis: at(date(2026, 12, 14), '15:25', tokyo),
  startZoneId: pacific,
  endZoneId: tokyo
});
const home = flight({
  id: 'nh108',
  tripId: 't',
  carrierCode: 'NH',
  flightNumber: '108',
  origin: hnd,
  destination: sfo,
  startEpochMillis: at(date(2026, 12, 19), '16:50', tokyo),
  endEpochMillis: at(date(2026, 12, 19), '09:45', pacific),
  startZoneId: tokyo,
  endZoneId: pacific
});
const stay = (id: string, from: number, to: number, where = nrt, travelerIds: string[] = []) =>
  lodging({
    id,
    tripId: 't',
    propertyName: id,
    origin: { ...where, code: null, name: id },
    startEpochMillis: at(date(2026, 12, from), '15:00', tokyo),
    endEpochMillis: at(date(2026, 12, to), '11:00', tokyo),
    startZoneId: tokyo,
    endZoneId: tokyo,
    travelerIds
  });

describe('Unbooked nights', () => {
  it('a trip of two flights and no stay has every night in between unbooked, in one run', () => {
    const runs = unbookedNights([out, home]);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ nights: 5, zoneId: tokyo });
    expect(runs[0]!.place.city).toBe('Tokyo');
    expect(String(runs[0]!.firstNight)).toBe('2026-12-14');
  });

  it('a stay for every night leaves none', () => {
    expect(unbookedNights([out, stay('hotel', 14, 19), home])).toEqual([]);
  });

  it('a stay that ends early leaves the nights after it', () => {
    const runs = unbookedNights([out, stay('hotel', 14, 17), home]);
    expect(runs.map((r) => [String(r.firstNight), r.nights])).toEqual([['2026-12-17', 2]]);
  });

  it('a night spent on an overnight train is not unbooked', () => {
    const sleeper = ground({
      id: 'sleeper',
      tripId: 't',
      mode: 'TRAIN',
      origin: nrt,
      destination: kyoto,
      startEpochMillis: at(date(2026, 12, 16), '22:00', tokyo),
      endEpochMillis: at(date(2026, 12, 17), '07:00', tokyo),
      startZoneId: tokyo,
      endZoneId: tokyo
    });
    const runs = unbookedNights([out, stay('hotel', 14, 16), sleeper, stay('ryokan', 17, 19, kyoto), home]);
    expect(runs).toEqual([]);
  });

  it('a trip of bookings only is not one that needs a bed', () => {
    const dinner = (day: number) =>
      experience({
        id: `dinner-${day}`,
        tripId: 't',
        name: 'Dinner',
        category: 'Food',
        origin: nrt,
        startEpochMillis: at(date(2026, 12, day), '19:00', tokyo),
        endEpochMillis: at(date(2026, 12, day), '21:00', tokyo),
        startZoneId: tokyo,
        endZoneId: tokyo
      });
    expect(unbookedNights([dinner(14), dinner(16)])).toEqual([]);
  });

  it('the worked example sleeps somewhere every night', () => {
    expect(unbookedNights(sample().segments)).toEqual([]);
  });
});

describe('Stays that clash', () => {
  it('two stays holding the same night for the whole party clash, on the nights they share', () => {
    const clashes = stayClashes([stay('first', 14, 17), stay('second', 16, 18)]);
    expect(clashes.map((c) => [c.first.id, c.second.id, String(c.firstNight), c.nights])).toEqual([
      ['first', 'second', '2026-12-16', 1]
    ]);
  });

  it('checking out and into another stay on the same day is not a clash', () => {
    expect(stayClashes([stay('first', 14, 16), stay('second', 16, 18)])).toEqual([]);
  });

  it('a party split across two hotels, each with its own people, is not a clash', () => {
    expect(stayClashes([stay('first', 14, 17, nrt, ['a']), stay('second', 14, 17, nrt, ['b'])])).toEqual([]);
  });
});

describe('The timeline says what the bookings leave unsaid', () => {
  const trip = (segments: Segment[]) => ({
    ...dossierOf(sample(), segments),
    party: { tripId: 't', travelers: [] }
  });
  const kinds = (entries: TimelineEntry[]) =>
    entries.map((e) =>
      e.type === 'day' ? `day ${String(e.date)}` : e.type === 'event' ? `${e.type} ${e.role}` : e.type
    );

  it('the day a flight lands has its own heading, with the clock change on it', () => {
    const entries = buildTimeline(trip([out, home]), { nowMillis: instant('2026-11-29T21:00:00Z') });
    const landing = entries.find((e): e is DayBreak => e.type === 'day' && String(e.date) === '2026-12-14');
    expect(landing?.clockChange).toBe('Clocks go forward 17h');
    expect(kinds(entries)).toEqual(
      [
        'now',
        'day 2026-12-13',
        'event WHOLE',
        'day 2026-12-14',
        'event ARRIVE',
        'nights',
        'day 2026-12-19',
        'link',
        'event WHOLE',
        'now'
      ].filter((k, i, all) => !(k === 'now' && i === all.length - 1))
    );
    const finalBreak = entries.find(
      (e): e is DayBreak => e.type === 'day' && String(e.date) === '2026-12-19'
    );
    expect(finalBreak?.clockChange).toBeNull();
  });

  it('two stays on one night are named on the timeline, after the second check-in', () => {
    const entries = buildTimeline(trip([out, stay('first', 14, 17), stay('second', 16, 19), home]), {
      nowMillis: instant('2026-11-29T21:00:00Z')
    });
    const at = entries.findIndex((e) => e.type === 'clash');
    expect(at).toBeGreaterThan(0);
    const before = entries[at - 1]!;
    expect(before.type === 'event' && before.segment.id).toBe('second');
  });

  it('entries stay in clock order with the new rows among them', () => {
    const keys = buildTimeline(trip([out, stay('first', 14, 16), home]), {
      nowMillis: instant('2026-11-29T21:00:00Z')
    }).map((e) => e.sortKey);
    expect(keys).toEqual([...keys].sort((a, b) => a - b));
  });
});
