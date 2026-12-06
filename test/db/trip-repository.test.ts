// The rules the repository keeps, against a real IndexedDB (fake-indexeddb).
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CostRepository } from '../../src/db/costs';
import { ideaRow, openDatabase, type ExpenseRow, type WaymarkDb } from '../../src/db/database';
import { IdeaRepository } from '../../src/db/ideas';
import { TripRepository } from '../../src/db/trips';
import { copyCommon, type Segment } from '../../src/domain/model';
import type { TripBundle } from '../../src/share/trip-archive';
import { date, flightsIn, sample as buildSample, t } from '../helpers';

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

  it('a deleted trip comes back whole with Undo, and only while it is gone', async () => {
    const before = await trips.bundles();
    const removal = (await trips.deleteTrip(sample.trip.id))!;
    expect(removal.trip).toEqual(sample.trip);
    expect(await trips.bundles()).toEqual([]);

    await trips.restoreTrip(removal);
    expect(await trips.bundles()).toEqual(before);
    expect(await db.travelers.count()).toBe(sample.travelers.length);

    // Back already: a second Undo changes nothing.
    await trips.restoreTrip({ ...removal, trip: { ...removal.trip, name: 'Changed' } });
    expect((await db.trips.get(sample.trip.id))!.name).toBe(sample.trip.name);
    expect(await trips.deleteTrip('no-such-trip')).toBeNull();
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
    const [b] = await trips.bundles();
    expect(b!.documents).toHaveLength(1);
    await trips.importBundles([bundle]);
    expect(await db.documents.count()).toBe(1);
    await trips.importBundles([{ ...bundle, documents: [] }]);
    expect(await db.documents.count()).toBe(0);
  });
});

describe('Profiles in a trip somebody sent', () => {
  const me = sample.travelers[0]!;
  const mine = {
    ...me,
    contactPhone: '+44 7700 900123',
    loyaltyRefs: ['BA 12345678'],
    identityDocs: [{ kind: 'PASSPORT' as const, label: 'UK passport', expires: '2034-01-31' }],
    nickname: null
  };
  const theirCopy = {
    ...me,
    fullName: 'Old Name',
    contactPhone: null,
    loyaltyRefs: [],
    identityDocs: [{ kind: 'PASSPORT' as const, label: 'UK passport', expires: '2026-12-01' }],
    nickname: 'Mara'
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
    expect(back.nickname).toBe('Mara');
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

describe('an idea taken off the timeline', () => {
  it('loses its booking, goes back on the list, and Undo puts both back', async () => {
    const ideas = new IdeaRepository(db);
    const first = (await ideas.forTrip(sample.trip.id))[0]!;
    const segmentId = await ideas.schedule(first, date(2026, 5, 18), t('10:00'), 'Europe/London', []);
    const scheduled = (await ideas.find(first.id))!;
    const removed = (await ideas.unschedule(first.id))!;
    expect(removed.id).toBe(segmentId);
    expect(await db.segments.get(segmentId)).toBeUndefined();
    expect(await ideas.find(first.id)).toMatchObject({ status: 'SAVED', scheduledSegmentId: null });

    await ideas.reschedule(scheduled, removed);
    expect(await db.segments.get(segmentId)).toBeDefined();
    expect(await ideas.find(first.id)).toMatchObject({ status: 'SCHEDULED', scheduledSegmentId: segmentId });
  });
});
