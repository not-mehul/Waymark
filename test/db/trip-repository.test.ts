// The rules the repository keeps, against a real IndexedDB (fake-indexeddb).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CostRepository } from '../../src/db/costs';
import { ideaRow, openDatabase, type ExpenseRow, type WaymarkDb } from '../../src/db/database';
import { TripRepository } from '../../src/db/trips';
import { copyCommon, type Segment } from '../../src/domain/model';
import type { TripBundle } from '../../src/share/trip-archive';
import { flightsIn, sample as buildSample } from '../helpers';

const sample = buildSample();
const bundle: TripBundle = { ...sample, costs: null };
let db: WaymarkDb;
let trips: TripRepository;
let opened = 0;

beforeEach(async () => {
  db = openDatabase(`trip-repository-${opened++}`);
  trips = new TripRepository(db);
  await trips.importBundles([bundle]);
});

afterEach(async () => {
  await db.delete();
});

const dossier = async () => (await trips.dossier(sample.trip.id))!;
const copyAsOnly = (segment: Segment, travelerId: string, id: string) =>
  copyCommon(segment, { id, travelerIds: [travelerId] });

describe('TripRepository', () => {
  it('going again copies the party, the list unticked and the ideas reset, and no bookings', async () => {
    const mara = sample.travelers[0]!.id;
    await db.checklist.bulkPut([
      { id: 'c1', tripId: sample.trip.id, text: 'Passport', done: true, position: 0, travelerId: mara },
      { id: 'c2', tripId: sample.trip.id, text: 'Adapter', done: false, position: 1, travelerId: null }
    ]);
    const idea = sample.ideas[0]!;
    await db.ideas.put(ideaRow({ ...idea, status: 'DONE', scheduledSegmentId: 'seg-x' }));
    const id = (await trips.copyTrip(sample.trip.id, {
      name: 'Again',
      startEpochMillis: sample.trip.startEpochMillis + 365 * 86_400_000,
      endEpochMillis: sample.trip.endEpochMillis + 365 * 86_400_000,
      party: true,
      checklist: true,
      ideas: true
    }))!;
    const [copy] = await trips.bundles([id]);
    expect(copy!.trip.name).toBe('Again');
    expect(copy!.segments).toEqual([]);
    expect(copy!.costs!.expenses).toEqual([]);
    expect(copy!.travelers.map((t) => t.id)).toEqual(sample.travelers.map((t) => t.id));
    expect(copy!.checklist!.map((c) => [c.text, c.done, c.travelerId])).toEqual([
      ['Passport', false, mara],
      ['Adapter', false, null]
    ]);
    expect(copy!.ideas).toHaveLength(sample.ideas.length);
    expect(copy!.ideas.every((i) => i.status === 'SAVED' && i.scheduledSegmentId === null)).toBe(true);
    // The original is as it was.
    expect((await trips.bundles([sample.trip.id]))[0]!.checklist![0]!.done).toBe(true);

    const alone = (await trips.copyTrip(sample.trip.id, {
      name: 'Alone',
      startEpochMillis: 0,
      endEpochMillis: 86_400_000,
      party: false,
      checklist: true,
      ideas: false
    }))!;
    const [bare] = await trips.bundles([alone]);
    expect(bare!.travelers).toEqual([]);
    expect(bare!.ideas).toEqual([]);
    expect(bare!.checklist!.every((c) => c.travelerId === null)).toBe(true);
  });

  it('an imported trip reads back whole', async () => {
    const back = await trips.bundles();
    expect(back).toHaveLength(1);
    expect(back[0]!.trip).toEqual(sample.trip);
    expect(back[0]!.travelers.map((t) => t.id)).toEqual(sample.travelers.map((t) => t.id));
    expect(new Set(back[0]!.segments.map((s) => s.id))).toEqual(new Set(sample.segments.map((s) => s.id)));
    expect(new Set(back[0]!.ideas.map((i) => i.id))).toEqual(new Set(sample.ideas.map((i) => i.id)));
  });

  it('importing the same trip again replaces it rather than adding a second', async () => {
    await trips.importBundles([{ ...bundle, segments: bundle.segments.slice(1) }]);
    const back = await trips.bundles();
    expect(back).toHaveLength(1);
    expect(back[0]!.segments).toHaveLength(sample.segments.length - 1);
    expect(await trips.existingTripIds([sample.trip.id, 'other'])).toEqual(new Set([sample.trip.id]));
  });

  it('a booking with everyone ticked is stored as everyone', async () => {
    const everyone = sample.travelers.map((t) => t.id);
    const flight = flightsIn(sample.segments)[0]!;
    await trips.saveSegment({ ...flight, travelerIds: everyone });
    expect((await dossier()).segments.find((s) => s.id === flight.id)!.travelerIds).toEqual([]);
  });

  it("a booking saved outside the trip's dates widens the trip", async () => {
    const flight = flightsIn(sample.segments)[0]!;
    const later = {
      ...flight,
      id: 'seg-late',
      startEpochMillis: sample.trip.endEpochMillis + 86_400_000,
      endEpochMillis: sample.trip.endEpochMillis + 2 * 86_400_000
    };
    await trips.saveSegment(later);
    expect((await dossier()).trip.endEpochMillis).toBe(later.endEpochMillis);
  });

  it('removing a traveler takes their own bookings and keeps the shared ones', async () => {
    const leaving = sample.travelers[0]!;
    const stays = sample.travelers.slice(1).map((t) => t.id);
    await trips.saveSegment(copyAsOnly(sample.segments[0]!, leaving.id, 'seg-alone'));
    await trips.removeTraveler(sample.trip.id, leaving.id);

    const after = await dossier();
    expect(after.segments.some((s) => s.id === 'seg-alone')).toBe(false);
    expect(after.party.travelers.some((t) => t.id === leaving.id)).toBe(false);
    for (const s of after.segments) {
      expect(s.travelerIds.length === 0 || s.travelerIds.every((id) => stays.includes(id))).toBe(true);
    }
    // On no other trip, so the profile goes too.
    expect(await db.travelers.get(leaving.id)).toBeUndefined();
  });

  it('a profile on another trip outlives being taken off this one', async () => {
    const traveler = sample.travelers[0]!;
    const second = await trips.createTrip('Lisbon', 'Lisbon', 0, 86_400_000, 'Europe/Lisbon');
    await trips.addExistingTraveler(second, traveler.id);
    await trips.removeTraveler(sample.trip.id, traveler.id);

    expect((await db.travelers.get(traveler.id))?.fullName).toBe(traveler.fullName);
    expect((await trips.tripCounts()).get(traveler.id)).toBe(1);
    expect(second).not.toBe('');
  });

  it('deleting a trip removes everything on it', async () => {
    await trips.deleteTrip(sample.trip.id);
    expect(await trips.bundles()).toEqual([]);
    expect(await db.segments.count()).toBe(0);
    expect(await db.travelers.count()).toBe(0);
  });

  it('an archived trip stays quiet', async () => {
    await trips.setArchived(sample.trip.id, true);
    const now = sample.trip.startEpochMillis - 86_400_000;
    expect(await trips.reminderItinerary(now)).toEqual([]);
    expect(await trips.nextAcrossTrips(now)).toEqual([]);
  });

  it('the widget reads the next few bookings soonest first', async () => {
    const now = sample.trip.startEpochMillis - 86_400_000;
    const next = await trips.nextAcrossTrips(now, 3);
    expect(next).toHaveLength(3);
    const starts = next.map(([, s]) => s.startEpochMillis);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(next.every(([t]) => t.id === sample.trip.id)).toBe(true);
  });
});

describe('documents and the checklist', () => {
  const doc = (segmentId: string | null) => ({
    id: `doc-${segmentId ?? 'trip'}`,
    tripId: sample.trip.id,
    segmentId,
    name: 'ticket.pdf',
    mime: 'application/pdf',
    dataBase64: 'JVBERi0=',
    code: null,
    expenseId: null,
    addedAtMillis: 1
  });

  it('keeps a booking’s tickets with the trip when the booking goes, and drops them with the trip', async () => {
    const segment = sample.segments[0]!;
    await db.documents.put(doc(segment.id));
    await trips.deleteSegment(segment.id);
    expect((await db.documents.get(doc(segment.id).id))!.segmentId).toBeNull();
    await trips.deleteTrip(sample.trip.id);
    expect(await db.documents.count()).toBe(0);
  });

  it('puts a removed booking back with its idea, tickets and unread reminders, for Undo', async () => {
    const segment = sample.segments[0]!;
    const idea = { ...sample.ideas[0]!, status: 'SCHEDULED' as const, scheduledSegmentId: segment.id };
    await db.ideas.put(ideaRow(idea));
    await db.documents.put(doc(segment.id));
    const reminder = {
      signature: 'sig-unread',
      segmentId: segment.id,
      label: 'Check in',
      headline: 'Check in opens',
      detail: '',
      startEpochMillis: segment.startEpochMillis,
      raisedAtMillis: 1,
      posted: true,
      acknowledged: false
    };
    await db.alerts.bulkPut([reminder, { ...reminder, signature: 'sig-read', acknowledged: true }]);

    const stored = await db.segments.get(segment.id);
    const removal = (await trips.deleteSegment(segment.id))!;
    expect(await db.segments.get(segment.id)).toBeUndefined();
    expect((await db.ideas.get(idea.id))!.scheduledSegmentId).toBeNull();

    await trips.restoreSegment(removal);
    expect(await db.segments.get(segment.id)).toEqual(stored);
    expect(await db.ideas.get(idea.id)).toEqual(ideaRow(idea));
    expect((await db.documents.get(doc(segment.id).id))!.segmentId).toBe(segment.id);
    expect((await db.alerts.get('sig-unread'))!.acknowledged).toBe(false);
    expect((await db.alerts.get('sig-read'))!.acknowledged).toBe(true);
  });

  it('Undo leaves alone what changed since, and does nothing once the trip is gone', async () => {
    const [segment, other] = sample.segments;
    await db.documents.put(doc(segment!.id));
    const removal = (await trips.deleteSegment(segment!.id))!;
    // The ticket was moved to another booking before Undo.
    await db.documents.update(doc(segment!.id).id, { segmentId: other!.id });
    await trips.restoreSegment(removal);
    expect((await db.documents.get(doc(segment!.id).id))!.segmentId).toBe(other!.id);

    const again = (await trips.deleteSegment(segment!.id))!;
    await trips.deleteTrip(sample.trip.id);
    await trips.restoreSegment(again);
    expect(await db.segments.count()).toBe(0);
    expect(await trips.deleteSegment('no-such-booking')).toBeNull();
  });

  it('carries them in a bundle, and an import without them leaves them alone', async () => {
    await db.documents.put(doc(null));
    // Saved before lines had owners: read as the shared list's.
    await db.checklist.put({
      id: 'c',
      tripId: sample.trip.id,
      text: 'Passport',
      done: false,
      position: 0
    } as never);
    const [b] = await trips.bundles();
    expect(b!.documents).toHaveLength(1);
    expect(b!.checklist).toHaveLength(1);
    expect(b!.checklist![0]!.travelerId).toBeNull();
    await trips.importBundles([bundle]);
    expect(await db.documents.count()).toBe(1);
    await trips.importBundles([{ ...bundle, documents: [], checklist: [] }]);
    expect(await db.documents.count()).toBe(0);
    expect(await db.checklist.count()).toBe(0);
  });
});

describe('Profiles in a trip somebody sent', () => {
  const me = sample.travelers[0]!;
  const mine = {
    ...me,
    contactPhone: '+44 7700 900123',
    loyaltyRefs: ['BA 12345678'],
    identityDocs: [{ kind: 'PASSPORT' as const, label: 'UK passport', expires: '2034-01-31' }],
    mealPreference: null
  };
  const theirCopy = {
    ...me,
    fullName: 'Old Name',
    contactPhone: null,
    loyaltyRefs: [],
    identityDocs: [{ kind: 'PASSPORT' as const, label: 'UK passport', expires: '2026-12-01' }],
    mealPreference: 'Vegetarian'
  };
  const sent = { ...bundle, travelers: [theirCopy, ...sample.travelers.slice(1)] };

  it('keep what is on this phone, taking only what is missing', async () => {
    await trips.saveTraveler(mine);
    await trips.importBundles([sent], { profiles: 'fillBlanks' });
    const back = (await db.travelers.get(me.id))!;
    expect(back.fullName).toBe(me.fullName);
    expect(back.identityDocs).toEqual(mine.identityDocs);
    expect(back.loyaltyRefs).toEqual(['BA 12345678']);
    expect(back.contactPhone).toBe('+44 7700 900123');
    expect(back.mealPreference).toBe('Vegetarian');
  });

  it('are put back as they were by a backup', async () => {
    await trips.saveTraveler(mine);
    await trips.importBundles([sent], { profiles: 'replace' });
    expect((await db.travelers.get(me.id))!.identityDocs).toEqual(theirCopy.identityDocs);
  });

  it('arrive whole when the person is new to this phone', async () => {
    await trips.deleteTrip(sample.trip.id);
    await trips.importBundles([sent], { profiles: 'fillBlanks' });
    expect((await db.travelers.get(me.id))!.fullName).toBe('Old Name');
  });
});

describe('Start-up repair of times an earlier version let in', () => {
  it('removes a booking no calendar can show, and ends a backwards one as it starts', async () => {
    const [first, second] = sample.segments;
    await db.segments.put({ ...first!, startEpochMillis: 9e15, endEpochMillis: 9e15 + 1 });
    await db.segments.put({ ...second!, endEpochMillis: second!.startEpochMillis - 60_000 });
    await db.trips.put({ ...sample.trip, startEpochMillis: 9e15 });
    await trips.repair();
    expect(await db.segments.get(first!.id)).toBeUndefined();
    const fixed = (await db.segments.get(second!.id))!;
    expect(fixed.endEpochMillis).toBe(fixed.startEpochMillis);
    const trip = (await db.trips.get(sample.trip.id))!;
    expect(trip.startEpochMillis).toBeLessThan(9e15);
    expect(await trips.dossier(sample.trip.id)).not.toBeNull();
  });
});

describe('Rows written before a field existed', () => {
  it('a booking stored before contact, price and cancellation reads with them empty', async () => {
    const [first] = sample.segments;
    const old = { ...first! } as Record<string, unknown>;
    for (const key of ['phone', 'website', 'price', 'freeCancellationUntil']) delete old[key];
    await db.segments.put(old as unknown as Segment);
    const back = (await trips.segments(sample.trip.id)).find((s) => s.id === first!.id)!;
    expect(back).toMatchObject({ phone: null, website: null, price: null, freeCancellationUntil: null });
  });

  it('an expense stored before uneven splits is even, and from no booking', async () => {
    await db.expenses.put({
      id: 'old',
      tripId: sample.trip.id,
      description: 'Dinner',
      amount: { minor: 4000, currency: 'GBP' },
      paidBy: sample.travelers[0]!.id,
      splitAmong: [],
      spentOn: '2026-05-15',
      category: 'FOOD',
      addedAtMillis: 1
    } as unknown as ExpenseRow);
    const costs = await new CostRepository(db).forTrip(sample.trip.id);
    expect(costs.expenses[0]).toMatchObject({ split: null, segmentId: null });
    expect(costs.budget).toEqual({ total: null, byCategory: {} });
  });
});
