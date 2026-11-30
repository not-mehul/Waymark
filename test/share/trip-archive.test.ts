import { describe, expect, it } from 'vitest';
import { destinationOf, expense, type TripCosts, NO_BUDGET } from '../../src/domain/model';
import {
  InvalidArchive,
  MAX_CODE_CHARS,
  archiveOf,
  bundlesOf,
  decodeArchive,
  encodeArchive,
  fromCode,
  toCode,
  type TripBundle
} from '../../src/share/trip-archive';
import { date, sample } from '../helpers';

const bundle = sample();
const trip: TripBundle = {
  trip: bundle.trip,
  travelers: bundle.travelers,
  segments: bundle.segments,
  ideas: bundle.ideas,
  costs: null
};

const onlyBundle = (bundles: TripBundle[]) => {
  expect(bundles).toHaveLength(1);
  return bundles[0]!;
};
const failureOf = (run: () => unknown): unknown => {
  try {
    run();
    return null;
  } catch (error) {
    return error;
  }
};

const costs: TripCosts = {
  settleCurrency: 'GBP',
  budget: NO_BUDGET,
  expenses: [
    expense({
      id: 'e1',
      tripId: bundle.trip.id,
      description: 'Dinner at Dishoom',
      amount: { minor: 8_640, currency: 'GBP' },
      paidBy: bundle.travelers[0]!.id,
      // A set: the file writes it sorted, as the Kotlin app does.
      splitAmong: bundle.travelers.map((x) => x.id).sort(),
      spentOn: date(2026, 5, 15),
      category: 'FOOD',
      addedAtMillis: 5
    }),
    expense({
      id: 'e2',
      tripId: bundle.trip.id,
      description: "Musée d'Orsay",
      amount: { minor: 3_200, currency: 'EUR' },
      paidBy: bundle.travelers[bundle.travelers.length - 1]!.id,
      spentOn: date(2026, 5, 19),
      category: 'ACTIVITY',
      addedAtMillis: 6
    })
  ],
  rates: [{ currency: 'EUR', perUnit: 0.85, asOf: date(2026, 5, 1), manual: true }]
};

describe('TripArchive', () => {
  it('a trip survives the round trip through a file exactly', () => {
    const text = encodeArchive(archiveOf([trip], 1));
    const back = onlyBundle(bundlesOf(decodeArchive(text)));
    expect(back.trip).toEqual(trip.trip);
    expect(back.travelers).toEqual(trip.travelers);
    expect(back.segments).toEqual(trip.segments);
    expect(back.ideas).toEqual(trip.ideas);
  });

  it('contact, price, cancellation, uneven splits, payments back, receipts and budgets all travel', () => {
    const [first, ...rest] = trip.segments;
    const booked = {
      ...first!,
      phone: '+44 20 7946 0000',
      website: 'https://hotel.example/manage',
      price: { minor: 54000, currency: 'GBP' },
      freeCancellationUntil: first!.startEpochMillis - 86_400_000
    };
    const [a, b] = trip.travelers.map((t) => t.id);
    const withCosts = {
      ...trip,
      segments: [booked, ...rest],
      costs: {
        ...costs,
        budget: { total: 300000, byCategory: { FOOD: 40000 } },
        expenses: [
          ...costs.expenses.map((e, i) =>
            i === 0
              ? { ...e, split: { by: 'SHARES' as const, parts: { [a!]: 2, [b!]: 1 } }, segmentId: booked.id }
              : e
          ),
          expense({
            id: 'pay',
            tripId: trip.trip.id,
            description: 'paid back',
            amount: { minor: 1500, currency: 'GBP' },
            paidBy: b!,
            splitAmong: [a!],
            spentOn: date(2026, 5, 20),
            category: 'REPAYMENT',
            addedAtMillis: 9
          })
        ]
      },
      documents: [
        {
          id: 'receipt',
          tripId: trip.trip.id,
          segmentId: null,
          expenseId: costs.expenses[0]!.id,
          name: 'receipt.png',
          mime: 'image/png',
          dataBase64: 'iVBORw0KGgo=',
          code: null,
          addedAtMillis: 3
        }
      ]
    };
    const back = onlyBundle(bundlesOf(decodeArchive(encodeArchive(archiveOf([withCosts], 1)))));
    expect(back.segments[0]).toEqual(booked);
    expect(back.costs!.budget).toEqual(withCosts.costs.budget);
    expect(back.costs!.expenses).toEqual(withCosts.costs.expenses);
    expect(back.documents![0]!.expenseId).toBe(costs.expenses[0]!.id);
  });

  it('a website from a file is kept only when it is a web address', () => {
    const [first, ...rest] = trip.segments;
    const sly = { ...trip, segments: [{ ...first!, website: 'javascript:alert(1)' }, ...rest] };
    const back = onlyBundle(bundlesOf(decodeArchive(encodeArchive(archiveOf([sly], 1)))));
    expect(back.segments[0]!.website).toBeNull();
  });

  it('the worked example fits in a QR code, bookings intact', () => {
    const code = toCode(archiveOf([trip], 1));
    expect(code, 'the example is too large for a code').not.toBeNull();
    expect(code!.payload.length).toBeLessThanOrEqual(MAX_CODE_CHARS);
    const back = onlyBundle(bundlesOf(fromCode(code!.payload)));
    expect(back.trip).toEqual(trip.trip);
    expect(back.travelers).toEqual(trip.travelers);
    // Whatever was left out to fit, every booking arrives with its times, its
    // places and its reference.
    expect(back.segments).toHaveLength(trip.segments.length);
    back.segments.forEach((got, i) => {
      const sent = trip.segments[i]!;
      expect(got.id).toBe(sent.id);
      expect(got.startEpochMillis).toBe(sent.startEpochMillis);
      expect(got.endEpochMillis).toBe(sent.endEpochMillis);
      expect(got.origin).toEqual(sent.origin);
      expect(destinationOf(got)).toEqual(destinationOf(sent));
      expect(got.confirmationCode).toBe(sent.confirmationCode);
    });
  });

  it('a small trip travels in a code complete', () => {
    const small = { ...trip, segments: trip.segments.slice(0, 3), ideas: trip.ideas.slice(0, 1) };
    const code = toCode(archiveOf([small], 1))!;
    expect(code.detail).toBe('EVERYTHING');
    const back = onlyBundle(bundlesOf(fromCode(code.payload)));
    expect(back.segments).toEqual(small.segments);
    expect(back.ideas).toEqual(small.ideas);
  });

  it('something that is not a Waymark file says so', () => {
    for (const text of ['', '{}', '{"format":"other","version":1,"exportedAt":0}', 'not json']) {
      expect(
        failureOf(() => decodeArchive(text)),
        text
      ).toBeInstanceOf(InvalidArchive);
    }
    expect(failureOf(() => fromCode('%%%'))).toBeInstanceOf(InvalidArchive);
  });

  it('a file from a newer version is refused with a reason', () => {
    const failure = failureOf(() => decodeArchive('{"format":"waymark","version":99,"exportedAt":0}'));
    expect(failure).toBeInstanceOf(InvalidArchive);
    expect((failure as Error).message).toContain('newer');
  });

  it('fields a later version adds are ignored rather than fatal', () => {
    const text = encodeArchive(archiveOf([trip], 1)).replace('"format"', '"somethingNew": 1, "format"');
    expect(decodeArchive(text).trips).toHaveLength(1);
  });

  it('what a trip cost travels with it in a file', () => {
    const text = encodeArchive(archiveOf([{ ...trip, costs }], 1));
    expect(onlyBundle(bundlesOf(decodeArchive(text))).costs).toEqual(costs);
  });

  it('a file that says nothing of costs leaves them unknown, not empty', () => {
    const text = encodeArchive(archiveOf([trip], 1));
    expect(onlyBundle(bundlesOf(decodeArchive(text))).costs).toBeNull();
  });

  it('a code carries the itinerary, not the spending', () => {
    const code = toCode(archiveOf([{ ...trip, costs }], 1))!;
    expect(onlyBundle(bundlesOf(fromCode(code.payload))).costs).toBeNull();
  });
});

describe('documents, the checklist and passports', () => {
  it('travel in a backup and come back whole', () => {
    const [first, ...rest] = trip.travelers;
    const full: TripBundle = {
      ...trip,
      travelers: [
        { ...first!, identityDocs: [{ kind: 'PASSPORT', label: 'UK', expires: '2030-02-01' }] },
        ...rest
      ],
      documents: [
        {
          id: 'doc-1',
          tripId: trip.trip.id,
          segmentId: trip.segments[0]!.id,
          expenseId: null,
          name: 'pass.png',
          mime: 'image/png',
          dataBase64: 'iVBORw0KGgo=',
          code: 'M1ELLISON/MARA',
          addedAtMillis: 5
        }
      ]
    };
    const back = onlyBundle(bundlesOf(decodeArchive(encodeArchive(archiveOf([full])))));
    expect(back.documents).toEqual(full.documents);
    expect(back.travelers[0]!.identityDocs).toEqual(full.travelers[0]!.identityDocs);
  });

  it('are left out of a trip code, and an older file says nothing about them', () => {
    const back = onlyBundle(bundlesOf(decodeArchive(encodeArchive(archiveOf([trip])))));
    expect(back.documents).toBeNull();
    const code = toCode(archiveOf([{ ...trip, documents: [] }]))!;
    expect(onlyBundle(bundlesOf(fromCode(code.payload))).documents).toBeNull();
  });
});

it('a file from before the packing list went still opens, its list left behind', () => {
  const archive = JSON.parse(encodeArchive(archiveOf([{ ...sample(), costs: null }]))) as {
    trips: Record<string, unknown>[];
  };
  archive.trips[0]!.checklist = [{ id: 'chk-1', text: 'Passport', done: true }];
  const back = onlyBundle(bundlesOf(decodeArchive(JSON.stringify(archive))));
  expect(back.trip.name).toBe(sample().trip.name);
  expect('checklist' in back).toBe(false);
});

it('an idea’s price and a note about someone on the trip go through a file', () => {
  const [first, ...others] = trip.ideas;
  const who = trip.travelers[0]!.id;
  const priced = {
    ...trip,
    trip: { ...trip.trip, partyNotes: { [who]: 'Arrives a day late', stranger: 'Not on this trip' } },
    ideas: [{ ...first!, cost: { minor: 1450, currency: 'EUR' } }, ...others]
  };
  const back = onlyBundle(bundlesOf(decodeArchive(encodeArchive(archiveOf([priced], 1)))));
  expect(back.ideas[0]!.cost).toEqual({ minor: 1450, currency: 'EUR' });
  expect(back.ideas[1]?.cost ?? null).toBeNull();
  expect(back.trip.partyNotes).toEqual({ [who]: 'Arrives a day late' });
});
