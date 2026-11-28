// Opening and writing trip files: a backup of every trip, or one somebody sent.

import { todayIn, systemZone, type LocalDate } from '../domain/time';
import { callNative } from '../platform/native';
import { InvalidArchive, bundlesOf, decodeArchive, fromCode, type TripBundle } from './trip-archive';

/** Larger than any real archive by far; a file this size is something else. */
export const MAX_FILE_BYTES = 16 * 1024 * 1024;

export type Incoming =
  | {
      kind: 'trips';
      bundles: TripBundle[];
      /** A backup puts profiles back as they were; a shared trip only fills in what is missing. */
      backup: boolean;
      /** Trips in the file with no date Waymark can read, left out. */
      skipped: number;
    }
  | { kind: 'problem'; title: string; detail: string };

/** What is in a file the traveler picked: its trips, or why there are none. */
export async function readTripFile(file: Pick<Blob, 'size' | 'text'>): Promise<Incoming> {
  let text: string;
  try {
    if (file.size > MAX_FILE_BYTES) throw new Error('Too large');
    text = await file.text();
  } catch {
    return {
      kind: 'problem',
      title: 'That file could not be opened',
      detail: 'It may be too large, or no longer there.'
    };
  }
  return readTripText(text);
}

/** What a trip code says: a link the phone's camera hands to Waymark. */
export const TRIP_CODE_PREFIX = 'waymark://import?d=';

/** The text in a scanned trip code, with or without the link around it. */
export function readTripCode(text: string): Incoming {
  const trimmed = text.trim();
  const payload = trimmed.startsWith(TRIP_CODE_PREFIX) ? trimmed.slice(TRIP_CODE_PREFIX.length) : trimmed;
  return readArchive(() => fromCode(payload));
}

export function readTripText(text: string): Incoming {
  return readArchive(() => decodeArchive(text));
}

function readArchive(decode: () => ReturnType<typeof decodeArchive>): Incoming {
  try {
    const archive = decode();
    const bundles = bundlesOf(archive);
    const named = new Set(archive.trips.map((t) => t.id)).size;
    if (bundles.length === 0) {
      return {
        kind: 'problem',
        title: 'Nothing to open',
        detail:
          named === 0
            ? 'That file has no trips in it.'
            : 'None of the trips in that file has a date Waymark can read.'
      };
    }
    return { kind: 'trips', bundles, backup: archive.backup === true, skipped: named - bundles.length };
  } catch (error) {
    if (error instanceof InvalidArchive) {
      return { kind: 'problem', title: 'That is not a trip Waymark can open', detail: error.message };
    }
    // Anything else is a file this version reads wrongly: say so, rather than open nothing.
    console.error('Reading a trip file', error);
    return {
      kind: 'problem',
      title: 'That file could not be opened',
      detail: 'Waymark could not read the trips in it.'
    };
  }
}

/** "waymark-backup-2026-11-01.json". */
export function backupFileName(today: LocalDate = todayIn(systemZone())): string {
  return `waymark-backup-${today.toString()}.json`;
}

/** A file to keep: the share sheet, where Files is one choice. */
export function saveFile(name: string, text: string, type: string): void {
  void shareFile(name, text, type, name);
}

/**
 * Hand a file to whatever the traveler wants to keep it in, through the
 * system share sheet. Nothing is uploaded by Waymark itself.
 */
export async function shareFile(name: string, text: string, type: string, title: string): Promise<'shared'> {
  await callNative('shareFile', { name, text, type, title });
  return 'shared';
}
