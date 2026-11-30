// Keeping trips safe off this phone's database, as Ledger does it: one
// frequency, and one place. Until a folder is picked that is
// Documents/Waymark/Backups, a dated file each time with the newest five kept.
// A folder that a sync app (Syncthing, Drive, Nextcloud) keeps the same across
// phones gets one file instead, merged trip by trip with what the other phones
// wrote, so every phone that backs up there stays in step.

import { FolderSync, type SyncFolderIO } from '../platform/folder';
import { callNative } from '../platform/native';
import { fingerprint, mergeTrips } from '../share/sync-merge';
import { archiveOf, bundlesOf, decodeArchive, encodeArchive } from '../share/trip-archive';
import type { TripRepository } from '../db/trips';
import { settings, trips } from './app';
import type { BackupEvery, Settings } from './settings.svelte';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Each with an hour of slack, so a backup doesn't drift later each time. */
const INTERVAL: Record<Exclude<BackupEvery, 'OFF'>, number> = {
  DAILY: DAY - HOUR,
  WEEKLY: 7 * DAY - HOUR,
  MONTHLY: 30 * DAY - HOUR
};
/** The newest backups kept in the folder. */
const BACKUPS_KEPT = 5;
const SYNC_FILE = 'waymark-sync.json';

export function backupDue(every: BackupEvery, last: number | null, now: number): boolean {
  if (every === 'OFF') return false;
  return last === null || now - last >= INTERVAL[every];
}

/** "waymark-backup-2026-11-13-0935.json": sorts by time, and never collides within a day. */
function datedBackupName(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `waymark-backup-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}.json`;
}

/** Writes every trip to Documents/Waymark/Backups, keeping the newest five. Returns where it went. */
export async function backupToDocuments(at = Date.now()): Promise<string> {
  const now = new Date(at); // eslint-disable-line svelte/prefer-svelte-reactivity -- a timestamp, not state
  const text = encodeArchive(archiveOf(await trips.bundles(), now.getTime(), { backup: true }));
  const where = await callNative<string>('writeBackup', {
    name: datedBackupName(now),
    text,
    keep: BACKUPS_KEPT
  });
  settings.markBackedUp(now.getTime());
  return where;
}

let backingUp = false;

/** On launch and on coming back to the app: a backup when one is due and there is a trip to keep. */
async function autoBackupIfDue(): Promise<void> {
  const last = folderSync.on ? settings.lastSyncAt : settings.lastBackupAt;
  if (backingUp || !backupDue(settings.backupEvery, last, Date.now())) return;
  backingUp = true;
  try {
    if (folderSync.on) await folderSync.now();
    else if ((await trips.trips()).length > 0) await backupToDocuments();
  } catch (err) {
    console.warn('The backup could not be written', err);
  } finally {
    backingUp = false;
  }
}

// — Sync through a folder ——————————————————————————————————————————————

export type SyncResult = 'off' | 'synced' | 'conflicts' | 'failed';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(text: string): string {
  const bytes = encoder.encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(data: string): string {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return decoder.decode(bytes);
}

export class FolderSyncState {
  busy = $state(false);
  /** When the folder's file last changed, as this phone last saw it: an unchanged file isn't read again. */
  private seen: number | undefined;
  private running: Promise<SyncResult> | null = null;

  constructor(
    private readonly io: SyncFolderIO = FolderSync,
    /** The phone's trips and settings; a test gives each phone its own. */
    private readonly phone: { trips: TripRepository; settings: Settings } = { trips, settings }
  ) {}

  get on(): boolean {
    return this.phone.settings.syncFolder !== null;
  }

  /**
   * Reads and merges the folder's copy, then writes the result back. One
   * sync at a time. The folder is always read before it is written: writing
   * this phone's trips over a file another phone has changed since would
   * undo that phone's edits and bring back the trips it deleted.
   */
  now(): Promise<SyncResult> {
    this.running ??= this.run().finally(() => (this.running = null));
    return this.running;
  }

  private async run(): Promise<SyncResult> {
    const folder = this.phone.settings.syncFolder;
    if (!folder) return 'off';
    this.busy = true;
    try {
      let conflicts = 0;
      const theirs = await this.io.read({ uri: folder.uri, file: SYNC_FILE, since: this.seen });
      if (theirs.data) {
        const merge = mergeTrips(
          await this.phone.trips.bundles(),
          bundlesOf(decodeArchive(fromBase64(theirs.data))),
          this.phone.settings.syncBase()
        );
        if (merge.incoming.length > 0)
          await this.phone.trips.importBundles(merge.incoming, { profiles: 'replace' });
        for (const id of merge.removed) await this.phone.trips.deleteTrip(id);
        conflicts = merge.conflicts.length;
      }
      // What this phone now holds, read back as stored, is what the folder
      // gets and what the next sync compares against.
      const local = await this.phone.trips.bundles();
      const { modified } = await this.io.write({
        uri: folder.uri,
        file: SYNC_FILE,
        data: toBase64(encodeArchive(archiveOf(local)))
      });
      this.seen = modified || undefined;
      this.phone.settings.markSynced(
        Date.now(),
        Object.fromEntries(local.map((b) => [b.trip.id, fingerprint(b)]))
      );
      return conflicts > 0 ? 'conflicts' : 'synced';
    } catch (err) {
      console.error('Sync failed', err);
      return 'failed';
    } finally {
      this.busy = false;
    }
  }

  /** Opens the folder picker, then syncs straight away with the folder chosen. */
  async choose(): Promise<SyncResult> {
    const picked = await this.io.pick();
    if (!picked.uri) return 'off';
    const old = this.phone.settings.syncFolder;
    if (old && old.uri !== picked.uri) await this.io.release({ uri: old.uri }).catch(() => undefined);
    this.seen = undefined;
    // A new folder starts from nothing known: everything in it is new, nothing is a deletion.
    this.phone.settings.setSyncFolder(null);
    this.phone.settings.setSyncFolder({ uri: picked.uri, name: picked.name ?? '' });
    return this.now();
  }

  /** Stops syncing. The file stays in the folder. */
  async stop(): Promise<void> {
    const old = this.phone.settings.syncFolder;
    this.phone.settings.setSyncFolder(null);
    this.seen = undefined;
    if (old) await this.io.release({ uri: old.uri }).catch(() => undefined);
  }
}

export const folderSync = new FolderSyncState();

/** A backup on launch and on coming back, when one is due. */
export function startKeeping(): void {
  void autoBackupIfDue();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void autoBackupIfDue();
  });
}
