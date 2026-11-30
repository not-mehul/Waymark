// Getting to a booking: its place in the phone's maps app, its number in
// the dialer, its site in the browser. Waymark fetches none of it; it hands
// a link to whichever app the phone has for it, and when there is none, the
// words are copied instead, so the address can still be pasted somewhere.
// An offline maps app (Organic Maps, OsmAnd) answers a `geo:` link with no
// signal, which is the point.

import { handOff } from '../platform/apps';
import { ui } from './ui.svelte';

/** Opens [url] in the app that reads it, or copies [words] and says so. */
export async function openOutside(url: string, words: string, what: 'maps' | 'phone' | 'web'): Promise<void> {
  const outcome = await handOff(url, words);
  if (outcome === 'opened') return;
  const app = what === 'maps' ? 'maps app' : what === 'phone' ? 'dialer' : 'browser';
  ui.notify(
    outcome === 'copied'
      ? `No ${app} opened it here, so it is copied: ${words}`
      : `No ${app} opened it here. ${words}`,
    outcome === 'copied' ? 'info' : 'error'
  );
}
