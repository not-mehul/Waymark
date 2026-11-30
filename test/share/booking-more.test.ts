import { beforeAll, describe, expect, it } from 'vitest';
import { segmentEnd, segmentStart } from '../../src/domain/model';
import { isStayComplete, isTrainComplete, stayOf, trainOf } from '../../src/share/booking-more';
import { foundCount, readBookingText, toSegment } from '../../src/share/booking-text';
import { date, installWorldPlaces, t } from '../helpers';

const today = date(2026, 10, 22);

beforeAll(installWorldPlaces);

describe('Reading stays and trains', () => {
  it('a flight keeps the cabin and seat printed beside it', () => {
    const email = [
      'BA 286  San Francisco (SFO) to London Heathrow (LHR), 14 May 2026',
      'Departs 16:20   Arrives 10:55',
      'Club World · Seat 11K'
    ].join('\n');
    const [found] = readBookingText(email, today).flights;
    expect(found!.cabin).toBe('Club World');
    expect(found!.seat).toBe('11K');
    const flight = toSegment(found!, 'trip-1', 'seg-1', null, 'mara')!;
    expect(flight.cabin).toBe('Club World');
    expect(flight.seats).toEqual({ mara: '11K' });
    // With nobody to give it to, the seat is left for the traveler to assign.
    expect(toSegment(found!, 'trip-1', 'seg-1', null)!.seats).toEqual({});
  });

  it('"first" in a sentence is not a cabin', () => {
    const email = 'BA 286 SFO to LHR, 14 May 2026, 16:20 – 10:55. First, check in online.';
    expect(readBookingText(email, today).flights[0]!.cabin).toBeNull();
    const labelled = 'BA 286 SFO to LHR, 14 May 2026, 16:20 – 10:55. Cabin: first';
    expect(readBookingText(labelled, today).flights[0]!.cabin).toBe('First');
  });

  it('a hotel confirmation becomes a stay in the hotel’s own zone', () => {
    const email = [
      'Your reservation is confirmed. Confirmation number: 83920417',
      '',
      'Hotel Lisboa Plaza',
      'Address: Travessa do Salitre 7, Lisbon, Portugal',
      'Check-in: Friday 12 June 2026, from 15:00',
      'Check-out: Monday 15 June 2026, until 12:00',
      '1 Superior Double Room'
    ].join('\n');
    const reading = readBookingText(email, today);
    expect(reading.flights).toEqual([]);
    expect(reading.stays).toHaveLength(1);
    const stay = reading.stays[0]!;
    expect(stay.name).toBe('Hotel Lisboa Plaza');
    expect(stay.address).toBe('Travessa do Salitre 7, Lisbon, Portugal');
    expect(stay.checkIn).toEqual(date(2026, 6, 12));
    expect(stay.checkOut).toEqual(date(2026, 6, 15));
    expect(stay.checkInTime).toEqual(t('15:00'));
    expect(stay.checkOutTime).toEqual(t('12:00'));
    expect(isStayComplete(stay)).toBe(true);

    const booking = stayOf(stay, 'trip-1', 'seg-1', reading.reference, 'America/New_York')!;
    expect(booking.propertyName).toBe('Hotel Lisboa Plaza');
    expect(booking.startZoneId).toBe('Europe/Lisbon');
    expect(booking.origin.city).toBe('Lisbon');
    expect(booking.origin.address).toBe('Travessa do Salitre 7, Lisbon, Portugal');
    expect(segmentStart(booking).toPlainTime()).toEqual(t('15:00'));
    expect(segmentEnd(booking).toPlainDate()).toEqual(date(2026, 6, 15));
    expect(booking.confirmationCode).toBe('83920417');
  });

  it('a stay with no times takes the usual ones, and one somewhere unknown keeps the trip’s zone', () => {
    const email = 'Your stay at Casa Azul. Check in 3 July 2026. Check out 5 July 2026.';
    const [stay] = readBookingText(email, today).stays;
    expect(stay!.name).toBe('Casa Azul');
    const booking = stayOf(stay!, 'trip-1', 'seg-1', null, 'Europe/Madrid')!;
    expect(booking.startZoneId).toBe('Europe/Madrid');
    expect(segmentStart(booking).toPlainTime()).toEqual(t('15:00'));
    expect(segmentEnd(booking).toPlainTime()).toEqual(t('11:00'));
  });

  it('online check-in for a flight is not a stay', () => {
    const email = 'BA 286 SFO to LHR, 14 May 2026, 16:20 – 10:55. Online check-in opens 24 hours before.';
    expect(readBookingText(email, today).stays).toEqual([]);
  });

  it('a train ticket becomes a train leg between its stations', () => {
    const email = [
      'Eurostar booking ABC123 — Thursday 18 June 2026',
      'Eurostar 9014  London St Pancras International → Paris Gare du Nord',
      'Departs 08:01  Arrives 11:20',
      'Coach 5, Seat 61'
    ].join('\n');
    const reading = readBookingText(email, today);
    expect(reading.trains).toHaveLength(1);
    const train = reading.trains[0]!;
    expect(train.service).toBe('Eurostar 9014');
    expect(train.from).toBe('London St Pancras International');
    expect(train.to).toBe('Paris Gare du Nord');
    expect(train.date).toEqual(date(2026, 6, 18));
    expect(train.departs).toEqual(t('08:01'));
    expect(train.arrives).toEqual(t('11:20'));
    expect(train.place).toBe('Coach 5, seat 61');
    expect(isTrainComplete(train)).toBe(true);

    const leg = trainOf(train, 'trip-1', 'seg-1', null, 'UTC')!;
    expect(leg.mode).toBe('TRAIN');
    expect(leg.provider).toBe('Eurostar 9014');
    expect(leg.startZoneId).toBe('Europe/London');
    expect(leg.endZoneId).toBe('Europe/Paris');
    // 08:01 in London to 11:20 in Paris is two hours nineteen.
    expect((leg.endEpochMillis - leg.startEpochMillis) / 60_000).toBe(2 * 60 + 19);
    expect(leg.note).toBe('Coach 5, seat 61');
  });

  it('stations on their own lines are read from the labels', () => {
    const email = ['ICE 578, 2 July 2026', 'From: München Hbf 09:28', 'To: Berlin Hbf 13:31'].join('\n');
    const [train] = readBookingText(email, today).trains;
    expect(train!.from).toBe('München Hbf');
    expect(train!.to).toBe('Berlin Hbf');
    expect(train!.departs).toEqual(t('09:28'));
  });

  it('a whole trip in one email is read as everything in it', () => {
    const email = [
      'BA 286 SFO to LHR, 14 May 2026, 16:20 – 10:55',
      'Eurostar 9014 London St Pancras → Paris Gare du Nord, 16 May 2026, 08:01 – 11:20',
      'Hôtel Le Marais Suites',
      'Check-in 16 May 2026 · Check-out 19 May 2026'
    ].join('\n');
    const reading = readBookingText(email, today);
    expect(reading.flights).toHaveLength(1);
    expect(reading.trains).toHaveLength(1);
    expect(reading.stays).toHaveLength(1);
    expect(reading.stays[0]!.name).toBe('Hôtel Le Marais Suites');
    expect(foundCount(reading)).toBe(3);
  });
});
