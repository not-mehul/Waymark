import { beforeAll, describe, expect, it } from 'vitest';
import { AIRPORTS_ASSET, installAirports, parseAirportDirectory } from '../../src/catalog/airports';
import { buildSampleItinerary } from '../../src/catalog/sample-itinerary';
import { segmentEnd, segmentStart, type TripDossier } from '../../src/domain/model';
import { daysBetween, localDate, localTime } from '../../src/domain/time';
import { newPlanDraft, planSegment, stayDraft, suggestedStay, withKind } from '../../src/state/plan';
import { resolvePlace } from '../../src/catalog/places';
import { bundledLines, installWorldPlaces } from '../helpers';

const bundle = buildSampleItinerary(localDate(2026, 5, 14));
const dossier: TripDossier = {
  trip: bundle.trip,
  party: { tripId: bundle.trip.id, travelers: bundle.travelers },
  segments: bundle.segments
};

beforeAll(() => {
  installAirports(parseAirportDirectory(bundledLines(AIRPORTS_ASSET)));
  installWorldPlaces();
});

describe('planSegment', () => {
  it('reads a stay in Paris on the Paris clock, a night long', () => {
    const draft = { ...newPlanDraft(localDate(2026, 5, 19), []), title: 'Hôtel du Nord', where: 'Paris' };
    const stay = planSegment(draft, dossier.trip.id, dossier)!;
    expect(stay.kind).toBe('LODGING');
    expect(stay.startZoneId).toBe('Europe/Paris');
    expect(segmentStart(stay).toPlainTime()).toEqual(localTime(15));
    expect(segmentEnd(stay).toPlainDate()).toEqual(localDate(2026, 5, 20));
  });

  it('runs a late booking past midnight, and refuses one with no name', () => {
    const base = withKind(newPlanDraft(localDate(2026, 5, 16), []), 'EXPERIENCE');
    const late = { ...base, title: 'Jazz', where: 'London', startTime: localTime(22), endTime: localTime(1) };
    expect(segmentEnd(planSegment(late, dossier.trip.id, dossier)!).toPlainDate()).toEqual(
      localDate(2026, 5, 17)
    );
    expect(planSegment({ ...late, title: ' ' }, dossier.trip.id, dossier)).toBeNull();
  });

  it('takes a ground leg from one place to another, each on its own clock', () => {
    const draft = {
      ...withKind(newPlanDraft(localDate(2026, 5, 17), []), 'GROUND'),
      title: 'Eurostar',
      where: 'London',
      wherePlace: resolvePlace('London', null, 'UTC').place,
      destination: 'Paris',
      destinationPlace: resolvePlace('Paris', null, 'UTC').place,
      startTime: localTime(9),
      endTime: localTime(12, 30)
    };
    const leg = planSegment(draft, dossier.trip.id, dossier)!;
    expect(leg.kind === 'GROUND' && leg.destination.city).toBe('Paris');
    expect([leg.startZoneId, leg.endZoneId]).toEqual(['Europe/London', 'Europe/Paris']);
  });

  it('keeps a place nobody picked as typed, on the clock of where the trip is', () => {
    const draft = {
      ...withKind(newPlanDraft(localDate(2026, 5, 17), []), 'GROUND'),
      title: 'Eurostar',
      where: 'St Pancras',
      destination: 'Gare du Nord',
      startTime: localTime(9),
      endTime: localTime(12, 30)
    };
    const leg = planSegment(draft, dossier.trip.id, dossier)!;
    expect(leg.kind === 'GROUND' && leg.destination.name).toBe('Gare du Nord');
    expect(leg.kind === 'GROUND' && leg.destination.latitude).toBeNull();
    expect(leg.startZoneId).toBe('Europe/London');
  });
});

describe('A new stay starts on the nights the trip has nowhere to sleep', () => {
  // The worked example without its London hotel: four nights in London unbooked.
  const bloomsbury = bundle.segments.find(
    (s) => s.kind === 'LODGING' && s.propertyName.includes('Bloomsbury')
  )!;
  const without = { ...dossier, segments: bundle.segments.filter((s) => s.id !== bloomsbury.id) };

  it('a stay in London is offered the London nights, check-in to check-out', () => {
    const london = bloomsbury.origin;
    const nights = suggestedStay(without, london)!;
    expect(nights.where).toBe('London');
    expect(String(nights.from)).toBe(String(segmentStart(bloomsbury).toPlainDate()));
    expect(String(nights.to)).toBe(String(segmentEnd(bloomsbury).toPlainDate()));
  });

  it('a trip with a bed every night offers a night from the day it first lands', () => {
    expect(suggestedStay(dossier, null)).toBeNull();
    const outbound = bundle.segments.find((s) => s.kind === 'FLIGHT')!;
    const nights = suggestedStay(dossier, bloomsbury.origin)!;
    expect(String(nights.from)).toBe(String(segmentEnd(outbound).toPlainDate()));
    expect(daysBetween(nights.from, nights.to)).toBe(1);
  });

  it('"Add a stay" opens a draft already holding the city and the nights', () => {
    const draft = stayDraft(
      { where: 'Tokyo', from: localDate(2026, 12, 14), to: localDate(2026, 12, 19) },
      []
    );
    expect(draft).toMatchObject({ kind: 'LODGING', where: 'Tokyo' });
    expect(String(draft.startDate)).toBe('2026-12-14');
    expect(String(draft.endDate)).toBe('2026-12-19');
    expect(draft.startTime.hour).toBe(15);
  });
});
