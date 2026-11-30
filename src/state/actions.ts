// What the shelf's buttons do, kept out of the components so each is one call.

import { encodeArchive, archiveOf, MIME } from '../share/trip-archive';
import { systemZone, todayIn, type LocalDate } from '../domain/time';
import { newId } from '../db/trips';
import { foundCount, readBookingText, type BookingReading } from '../share/booking-text';
import { bookingOf, type FoundBooking } from '../share/booking-reading';
import { loadCatalog } from '../catalog/load';
import { segmentTitle, type Segment } from '../domain/model';
import {
  backupFileName,
  MAX_FILE_BYTES,
  readTripCode,
  readTripFile,
  saveFile,
  type Incoming
} from '../share/files';
import { readIncomingBytes, type FileReading } from '../share/incoming-file';
import { lockText } from '../share/locked';
import { readCode } from '../share/read-code';
import { seedSample } from '../db/seed';
import type { TripBundle } from '../share/trip-archive';
import { trips } from './app';
import { ui } from './ui.svelte';

/** Every trip, in one file the traveler keeps; locked, when a passphrase is given. */
export async function backUpEveryTrip(passphrase: string | null = null): Promise<void> {
  try {
    const bundles = await trips.bundles();
    const text = encodeArchive(archiveOf(bundles, Date.now(), { backup: true }));
    if (passphrase === null) saveFile(backupFileName(), text, MIME);
    else
      saveFile(backupFileName().replace(/\.json$/, '.locked.json'), await lockText(text, passphrase), MIME);
    const counted = bundles.length === 1 ? 'One trip backed up' : `${bundles.length} trips backed up`;
    ui.notify(passphrase === null ? `${counted}.` : `${counted}, locked.`, 'success');
  } catch (error) {
    console.error('Backup failed', error);
    ui.notify('The backup could not be written there.', 'error');
  }
}

/**
 * A file picked from the device — a backup, a shared trip, a calendar file or
 * a wallet pass: shown before anything changes.
 */
export async function openTripFile(file: File): Promise<void> {
  if (file.type.startsWith('image/')) {
    await showIncoming(await readCodePicture(file));
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    await showIncoming(await readTripFile(file));
    return;
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    await showIncoming(await readTripFile(file));
    return;
  }
  await showFileReading(readIncomingBytes(bytes, systemZone(), todayIn(systemZone())));
}

/** A file's contents, as the shell or the picker hands them over. */
export async function showFileReading(read: FileReading, tripId?: string): Promise<void> {
  switch (read.kind) {
    case 'trips':
      await showIncoming(read.incoming);
      return;
    case 'problem':
      ui.open({ name: 'problem', title: read.title, detail: read.detail });
      return;
    case 'locked':
      ui.open({ name: 'unlock', text: read.text });
      return;
    case 'bookings':
      ui.open({ name: 'sharedBookings', reading: read.reading, tripId });
      if (read.skipped > 0)
        ui.notify(
          read.skipped === 1
            ? 'One all-day event had nothing to book, and is left out.'
            : `${read.skipped} all-day events had nothing to book, and are left out.`
        );
  }
}

/** Trips from anywhere (a file, a code, a link): shown before anything changes. */
export async function showIncoming(incoming: Incoming): Promise<void> {
  if (incoming.kind === 'problem') {
    ui.open({ name: 'problem', title: incoming.title, detail: incoming.detail });
    return;
  }
  const existing = await trips.existingTripIds(incoming.bundles.map((b) => b.trip.id));
  ui.open({
    name: 'import',
    bundles: incoming.bundles,
    existing,
    backup: incoming.backup,
    skipped: incoming.skipped
  });
}

/** A picture of a trip code: a screenshot of one, or a photo of a printout. */
async function readCodePicture(file: File): Promise<Incoming> {
  const code = await readCode(file);
  if (code.kind === 'none') {
    return {
      kind: 'problem',
      title: 'No trip code in that picture',
      detail: 'Try a sharper picture, with the whole code in it.'
    };
  }
  return readTripCode(code.text);
}

/**
 * Writes the trips in. One trip opens, as in the Kotlin app; a whole backup
 * leaves the traveler on the shelf, where every trip in it now is.
 */
export async function importTrips(bundles: TripBundle[], backup = false): Promise<void> {
  await trips.importBundles(bundles, { profiles: backup ? 'replace' : 'fillBlanks' });
  ui.close();
  if (bundles.length === 1) ui.go({ name: 'trip', tripId: bundles[0]!.trip.id });
  else ui.notify(`${bundles.length} trips opened.`, 'success');
}

export async function loadExample(): Promise<void> {
  ui.go({ name: 'trip', tripId: await seedSample(trips) });
}

/**
 * Text shared into the app from another one: a trip code's link, or a
 * confirmation email to read the flights out of.
 */
export async function openSharedText(text: string, today: LocalDate = todayIn(systemZone())): Promise<void> {
  const link = TRIP_CODE_LINK.exec(text);
  if (link) {
    await showIncoming(readTripCode(link[0]));
    return;
  }
  const reading = readBookingText(text, today);
  if (foundCount(reading) === 0) {
    ui.open({
      name: 'problem',
      title: 'No bookings found in that',
      detail:
        'Waymark looks for a flight number with airport codes beside it (“BA 286 SFO to LHR”), a hotel’s check-in and check-out dates, or a train’s number with its stations.'
    });
    return;
  }
  ui.open({ name: 'sharedBookings', reading });
}

const TRIP_CODE_LINK = /waymark:\/\/import\?d=[A-Za-z0-9_-]+/;

/** Saves the bookings chosen from [reading] to a trip, and opens it. */
export async function addSharedBookings(
  reading: BookingReading,
  chosen: readonly FoundBooking[],
  tripId: string
): Promise<{ saved: number; duplicates: number; failed: number }> {
  // Stays and stations are placed with the world's places, which load in the background.
  await loadCatalog().catch(() => undefined);
  const trip = await trips.trip(tripId);
  const party = await trips.party(tripId);
  const target = {
    tripId,
    zoneId: trip?.homeZoneId ?? systemZone(),
    soleTraveler: party.length === 1 ? party[0]!.id : null
  };
  const already = await trips.segments(tripId);
  const made = chosen
    .map((b) => bookingOf(b, target, newId('seg'), reading.reference))
    .filter((s) => s !== null);
  // The same email or calendar opened twice adds nothing the second time.
  const saved = made.filter((s) => !already.some((a) => sameBooking(a, s)));
  await trips.saveSegments(saved);
  ui.close();
  ui.go({ name: 'trip', tripId });
  return { saved: saved.length, duplicates: made.length - saved.length, failed: chosen.length - made.length };
}

/** "3 bookings added. 1 was already on the trip." */
export function addedText(
  result: { saved: number; duplicates: number; failed: number },
  noun: string
): string {
  const parts = [result.saved === 1 ? `One ${noun} added.` : `${result.saved} ${noun}s added.`];
  if (result.duplicates > 0)
    parts.push(
      result.duplicates === 1
        ? 'One was already on the trip.'
        : `${result.duplicates} were already on the trip.`
    );
  if (result.failed > 0)
    parts.push(
      result.failed === 1
        ? 'One did not add up, and was left out.'
        : `${result.failed} did not add up, and were left out.`
    );
  return parts.join(' ');
}

/** One booking already on the trip that another would only repeat. */
function sameBooking(a: Segment, b: Segment): boolean {
  return (
    a.kind === b.kind &&
    a.startEpochMillis === b.startEpochMillis &&
    a.endEpochMillis === b.endEpochMillis &&
    segmentTitle(a) === segmentTitle(b)
  );
}

/** A reference onto the clipboard, to paste into an airline's app or a chat. */
export async function copyText(text: string, what: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    ui.notify(`${what} copied.`, 'success');
    return true;
  } catch {
    ui.notify(`${what} could not be copied. Hold it on the screen to select it instead.`, 'error');
    return false;
  }
}
