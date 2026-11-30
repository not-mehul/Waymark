// How a booking is reached from outside Waymark: the link that opens its
// place in a maps app, its number in a dialer, its site in a browser. Pure
// text in, text out; state/handoff.ts does the opening.

import { positionOf, type Place } from './model';

/** The words a place is found by: its address, else its name and city. */
export function placeWords(p: Place): string {
  const address = p.address?.trim();
  if (address) return p.city && !address.includes(p.city) ? `${address}, ${p.city}` : address;
  return [p.name, p.city !== p.name ? p.city : '', p.country].filter((s) => s.trim() !== '').join(', ');
}

/**
 * A `geo:` link for [p]: on its pin when it has one, labelled with its name,
 * else a search for its address. Null for a place with neither.
 */
export function mapsUrl(p: Place): string | null {
  const at = positionOf(p);
  const words = placeWords(p);
  if (at) {
    const point = `${at.latitude.toFixed(6)},${at.longitude.toFixed(6)}`;
    return `geo:${point}?q=${point}(${encodeURIComponent(p.name || words)})`;
  }
  return words === '' ? null : `geo:0,0?q=${encodeURIComponent(words)}`;
}

/** A `tel:` link for a typed number, keeping only what a dialer reads; null for no number. */
export function phoneUrl(phone: string | null): string | null {
  // "+44 (0)20…": the (0) is dialled at home only, never after the country code.
  const typed = (phone ?? '').trim();
  const international = typed.startsWith('+') ? typed.replace(/\(0\)/g, '') : typed;
  const digits = international.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
  return digits.replace(/\D/g, '').length >= 3 ? `tel:${digits}` : null;
}

/**
 * A web address as typed ("hotel.example", "https://hotel.example/manage"),
 * made whole; null for anything that is not a web address.
 */
export function websiteUrl(text: string | null): string | null {
  const typed = (text ?? '').trim();
  if (typed === '' || /\s/.test(typed)) return null;
  const whole = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  try {
    const url = new URL(whole);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.')
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** "hotel.example/manage" for a link shown in a row: no scheme, no trailing slash. */
export function websiteLabel(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

/**
 * The flight's live status page, opened in the browser: Waymark fetches no
 * status itself. FlightAware takes the airline's two-letter code and number
 * ("BA286") and finds the day's flight.
 */
export function flightStatusUrl(carrierCode: string, flightNumber: string): string | null {
  const id = `${carrierCode}${flightNumber}`.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(id) ? `https://www.flightaware.com/live/flight/${id}` : null;
}
