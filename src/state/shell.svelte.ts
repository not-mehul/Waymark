// The page's side of the Android shell: what it hands over (the reminders to
// post, the journey to draw, the widget's bookings) and what comes in from it
// (a reminder or the widget tapped, an email or a trip shared in, a link from
// a sibling app, the earlier app's trips on the first launch).

import { liveQuery } from 'dexie';
import { parseLink } from '../platform/links';
import { callNative, onNativeEvent } from '../platform/native';
import type { HandoverSource } from '../share/handover';
import { systemZone, todayIn } from '../domain/time';
import { readTripCode } from '../share/files';
import { readIncomingBytes, readIncomingText } from '../share/incoming-file';
import { openSharedText, showFileReading, showIncoming } from './actions';
import { bytesOfBase64 } from './documents';
import { settings, trips } from './app';
import { shellSchedule, WIDGET_ENTRIES, widgetEntries } from './shell-data';
import { ui } from './ui.svelte';

/** The earlier app's last copy of every trip, kept in its private storage (HandoverSnapshot.kt). */
export const nativeHandover: HandoverSource = {
  read: () => callNative<string | null>('readHandover'),
  remove: () => callNative('removeHandover').then(() => undefined),
  stranded: () => callNative<boolean>('handoverStranded')
};

/** Writes settle for this long before the shell hears about them: an import is many writes. */
const SETTLE_MILLIS = 1_000;

/** Keeps the shell's reminders, journey and widget in step with the trips. */
export function startShellSync(): void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const soon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void push(), SETTLE_MILLIS);
  };

  // Any change to a trip or a booking; the value itself is read fresh in push().
  liveQuery(() => trips.reminderItinerary(Date.now())).subscribe({
    next: soon,
    error: (err: unknown) => console.error('Watching trips for the shell', err)
  });
  $effect.root(() => {
    $effect(() => {
      void settings.reminders;
      soon();
    });
  });
  // Leaving the app is when the shell next has to manage alone.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void push();
  });
}

async function push(): Promise<void> {
  const now = Date.now();
  // Two separate jobs: a widget that cannot be drawn must not stop reminders, nor the other way round.
  try {
    const itinerary = await trips.reminderItinerary(now);
    await callNative('schedule', { ...shellSchedule(itinerary, settings.reminders, now) });
  } catch (err) {
    console.error('Could not update the reminders', err);
  }
  try {
    await callNative('updateWidget', {
      entries: widgetEntries(await trips.nextAcrossTrips(now, WIDGET_ENTRIES))
    });
  } catch (err) {
    console.error('Could not update the widget', err);
  }
}

/**
 * Asks once for permission to post reminders, the first time a booking is
 * saved with reminders on: never on the way in, before there is anything to
 * remind about. Turned down, they can be allowed from system settings.
 */
export async function askForReminders(): Promise<void> {
  if (!settings.reminders.anyOn || asked()) return;
  try {
    localStorage.setItem(ASKED, '1');
  } catch {
    // Private storage unavailable: the system's own limit on asking still holds.
  }
  try {
    await callNative('requestNotifications');
  } catch (err) {
    console.warn('Notification permission', err);
  }
}

const ASKED = 'waymark:asked-notifications';
function asked(): boolean {
  try {
    return localStorage.getItem(ASKED) !== null;
  } catch {
    return false;
  }
}

/** Requests from outside the page. The shell keeps each until this subscribes. */
export function listenToShell(): void {
  onNativeEvent('openBooking', (data: { tripId?: unknown; segmentId?: unknown }) => {
    if (typeof data.tripId !== 'string') return;
    ui.close();
    ui.go({
      name: 'trip',
      tripId: data.tripId,
      segmentId: typeof data.segmentId === 'string' ? data.segmentId : undefined
    });
  });
  onNativeEvent('sharedText', (data: { text?: unknown }) => {
    if (typeof data.text === 'string') void openSharedText(data.text);
  });
  onNativeEvent('openFile', (data: { text?: unknown; base64?: unknown; problem?: unknown }) => {
    const zone = systemZone();
    if (typeof data.text === 'string') void showFileReading(readIncomingText(data.text, zone));
    else if (typeof data.base64 === 'string')
      void showFileReading(readIncomingBytes(bytesOfBase64(data.base64), zone, todayIn(zone)));
    else
      ui.open({
        name: 'problem',
        title: 'That file could not be opened',
        detail: typeof data.problem === 'string' ? data.problem : 'It may be too large, or no longer there.'
      });
  });
  onNativeEvent('openCode', (data: { code?: unknown }) => {
    if (typeof data.code === 'string') void showIncoming(readTripCode(data.code));
  });
  onNativeEvent('link', (data: { url?: unknown }) => {
    if (typeof data.url === 'string') void openLink(data.url);
  });
}

/**
 * A waymark:// link from a sibling app (style.md §14.1). `open?trip=<id>`
 * shows that trip when it is on this phone; anything else just opens Waymark.
 */
export async function openLink(url: string): Promise<void> {
  const link = parseLink(url, 'waymark');
  if (!link || link.action !== 'open' || !link.params.trip) return;
  const tripId = link.params.trip;
  if (!(await trips.trip(tripId))) return;
  ui.close();
  ui.go({ name: 'trip', tripId });
}
