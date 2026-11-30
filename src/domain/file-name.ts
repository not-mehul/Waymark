// What a file made from a trip is called: its first day, then its name as
// letters and digits, so a folder of them sorts by date and every
// filesystem takes it.

import { tripStartDate, type TripDossier } from './model';

const LETTER_OR_DIGIT = /^[\p{L}\p{Nd}]$/u;

/** "2026-05-30-london-paris", with no extension. */
export function tripFileStem(dossier: TripDossier): string {
  const lower = dossier.trip.name.toLowerCase();
  let mapped = '';
  for (let i = 0; i < lower.length; i++) {
    const c = lower.charAt(i);
    mapped += LETTER_OR_DIGIT.test(c) ? c : '-';
  }
  const slug =
    mapped
      .split('-')
      .filter((p) => p !== '')
      .join('-') || 'trip';
  return `${tripStartDate(dossier.trip).toString()}-${slug}`;
}
