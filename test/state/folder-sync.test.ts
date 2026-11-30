import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/db/database';
import { TripRepository } from '../../src/db/trips';
import type { SyncFolderIO } from '../../src/platform/folder';
import { installNativeBridge } from '../../src/platform/native';
import { conflictName } from '../../src/share/sync-merge';
import { backupDue, FolderSyncState } from '../../src/state/keeping.svelte';
import { Settings, type KeyValueStore } from '../../src/state/settings.svelte';
import { sample } from '../helpers';

// Two phones and one folder that a sync app keeps the same between them,
// run through the real sync, database and merge: nothing either phone
// changed may be lost, whatever order they open and leave Waymark in.

class MemoryStore implements KeyValueStore {
  private readonly values = new Map<string, string>();
  getItem = (key: string) => this.values.get(key) ?? null;
  setItem = (key: string, value: string) => void this.values.set(key, value);
}

/** The folder: one file, and a clock that moves on every write. */
class Folder implements SyncFolderIO {
  data: string | undefined;
  modified = 0;
  pick = async () => ({ uri: 'content://folder', name: 'Sync' });
  release = async () => undefined;
  read = async ({ since }: { since?: number }) =>
    this.data === undefined || since === this.modified
      ? { modified: this.modified }
      : { data: this.data, modified: this.modified };
  write = async ({ data }: { data: string }) => {
    this.data = data;
    return { modified: ++this.modified };
  };
}

let run = 0;
function phone(folder: Folder) {
  const trips = new TripRepository(openDatabase(`phone-${++run}`));
  const settings = new Settings(new MemoryStore());
  settings.setSyncFolder({ uri: 'content://folder', name: 'Sync' });
  return { trips, sync: new FolderSyncState(folder, { trips, settings }) };
}

const names = async (p: ReturnType<typeof phone>) => (await p.trips.trips()).map((t) => t.name).sort();
const rename = async (p: ReturnType<typeof phone>, name: string) => {
  const [trip] = await p.trips.trips();
  await p.trips.saveTrip({ ...trip!, name });
};

beforeAll(() => {
  installNativeBridge({ call: async () => ({}), on: () => undefined, setBarStyle: () => undefined });
});

describe('Sync through a folder, between two phones', () => {
  let folder: Folder;
  let a: ReturnType<typeof phone>;
  let b: ReturnType<typeof phone>;

  beforeEach(async () => {
    folder = new Folder();
    a = phone(folder);
    b = phone(folder);
    await a.trips.importBundles([{ ...sample(), costs: null }]);
    expect(await a.sync.now()).toBe('synced');
    expect(await b.sync.now()).toBe('synced');
    expect(await names(b)).toEqual(['London & Paris']);
  });

  it('leaving Waymark on one phone does not undo an edit made on the other', async () => {
    await rename(b, 'Edited on B');
    await b.sync.now();
    // A was open the whole time, and is now left.
    await a.sync.now();
    await b.sync.now();
    expect(await names(b)).toEqual(['Edited on B']);
    await a.sync.now();
    expect(await names(a)).toEqual(['Edited on B']);
  });

  it('leaving Waymark on one phone does not bring back a trip the other deleted', async () => {
    const [trip] = await b.trips.trips();
    await b.trips.deleteTrip(trip!.id);
    await b.sync.now();
    await a.sync.now();
    await b.sync.now();
    expect(await names(b)).toEqual([]);
    expect(await names(a)).toEqual([]);
  });

  it('a trip changed on both phones keeps both versions on both phones', async () => {
    await rename(a, 'Edited on A');
    await rename(b, 'Edited on B');
    expect(await a.sync.now()).toBe('synced');
    expect(await b.sync.now()).toBe('conflicts');
    expect(await names(b)).toEqual([conflictName('Edited on A'), 'Edited on B']);
    await a.sync.now();
    expect(await names(a)).toEqual([conflictName('Edited on A'), 'Edited on B']);
    // And it settles: nothing more moves, and no conflict comes back.
    expect(await b.sync.now()).toBe('synced');
    expect(await a.sync.now()).toBe('synced');
    expect(await names(a)).toEqual(await names(b));
  });

  it('a conflicting copy carries its own bookings, not the original’s', async () => {
    await rename(a, 'Edited on A');
    await rename(b, 'Edited on B');
    await a.sync.now();
    await b.sync.now();
    const all = await b.trips.trips();
    const [original, copy] = [
      all.find((t) => t.name === 'Edited on B')!,
      all.find((t) => t.name !== 'Edited on B')!
    ];
    const ours = await b.trips.segments(original.id);
    const theirs = await b.trips.segments(copy.id);
    expect(theirs).toHaveLength(ours.length);
    expect(theirs.every((s) => s.tripId === copy.id)).toBe(true);
    expect(theirs.some((s) => ours.some((o) => o.id === s.id))).toBe(false);
  });
});

describe('How often a backup is due', () => {
  const DAY = 86_400_000;
  it('daily, weekly and monthly, each with an hour of slack; never when off; at once the first time', () => {
    const now = 100 * DAY;
    expect(backupDue('DAILY', now - DAY + 3_600_000, now)).toBe(true);
    expect(backupDue('DAILY', now - DAY / 2, now)).toBe(false);
    expect(backupDue('WEEKLY', now - 6 * DAY, now)).toBe(false);
    expect(backupDue('WEEKLY', now - 7 * DAY, now)).toBe(true);
    expect(backupDue('MONTHLY', now - 29 * DAY, now)).toBe(false);
    expect(backupDue('MONTHLY', null, now)).toBe(true);
    expect(backupDue('OFF', null, now)).toBe(false);
  });
});
