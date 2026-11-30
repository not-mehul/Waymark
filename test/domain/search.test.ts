import { describe, expect, it } from 'vitest';
import { fold, searchTrips } from '../../src/domain/search';
import { expense, tripCosts } from '../../src/domain/model';
import { date, sample } from '../helpers';

const bundle = sample();

describe('searchTrips', () => {
  it('finds a booking by its confirmation code, case aside', () => {
    const hits = searchTrips([bundle], 'k7qh2p');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.segmentId).not.toBeNull();
  });

  it('finds a hotel by its name with the accents left off', () => {
    const hits = searchTrips([bundle], 'hotel saint jacques');
    expect(hits.map((h) => h.title)).toContain('Hôtel Saint-Jacques');
  });

  it('needs every word, and takes the trip name into account', () => {
    expect(searchTrips([bundle], 'bloomsbury zanzibar')).toHaveLength(0);
    const named = { ...bundle, trip: { ...bundle.trip, name: 'Spring in Europe' } };
    const hits = searchTrips([named], 'spring bloomsbury');
    expect(hits.some((h) => h.title === 'The Bloomsbury Rooms')).toBe(true);
  });

  it('lists a trip found by name once, and nothing for one letter', () => {
    const named = { ...bundle, trip: { ...bundle.trip, name: 'Zebra weekend' } };
    expect(searchTrips([named], 'zebra')).toEqual([expect.objectContaining({ segmentId: null })]);
    expect(searchTrips([named], 'z')).toEqual([]);
  });

  it('finds ideas and costs by their own words, and a traveler by a loyalty number', () => {
    const lunch = expense({
      id: 'exp-lunch',
      tripId: bundle.trip.id,
      description: 'Borough Market lunch',
      amount: { minor: 2400, currency: 'GBP' },
      paidBy: bundle.travelers[0]!.id,
      spentOn: date(2026, 5, 16),
      category: 'FOOD'
    });
    const mara = { ...bundle.travelers[0]!, loyaltyRefs: ['BA 12345678'] };
    const full = {
      ...bundle,
      travelers: [mara, ...bundle.travelers.slice(1)],
      costs: tripCosts({ expenses: [lunch] })
    };
    const market = searchTrips([full], 'borough market');
    expect(market.map((h) => h.kind)).toContain('EXPENSE');
    expect(market.find((h) => h.kind === 'EXPENSE')!.about).toBe('£24.00 · Food and drink');

    const idea = bundle.ideas[0]!;
    const ideaHits = searchTrips([full], idea.title);
    expect(ideaHits).toContainEqual(expect.objectContaining({ kind: 'IDEA', itemId: idea.id }));

    const person = searchTrips([full, { ...full, trip: { ...full.trip, id: 'other' } }], '12345678');
    expect(person).toEqual([expect.objectContaining({ kind: 'TRAVELER', itemId: mara.id })]);
  });

  it('folds accents and case', () => {
    expect(fold('Hôtel ÉTÉ')).toBe('hotel ete');
  });
});
