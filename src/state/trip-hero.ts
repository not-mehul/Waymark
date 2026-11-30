// What a trip's hero says: the figure (Day 3 of 9, 6 days to go), the places
// and dates, and the next booking. The card on screen and the text it shares
// are made from the same reading, so they never disagree.

import {
  daysUntilStart,
  segmentStart,
  segmentTitle,
  tripEndDate,
  tripStartDate,
  tripStatus,
  type Segment,
  type TripDossier,
  type TripStatus
} from '../domain/model';
import { clock, dateRange, dayCompact } from '../domain/time-text';
import { tripProgress, type TripProgress } from './shelf';

export interface HeroFigure {
  /** The number or word read across a room: "3", "6", "Today", "Done". */
  big: string;
  /** The word before it: "Day". */
  lead: string | null;
  /** The words after it: "of 9", "days to go". */
  small: string | null;
}

export interface Hero {
  status: TripStatus;
  progress: TripProgress | null;
  figure: HeroFigure;
  next: Segment | null;
}

export function heroOf(dossier: TripDossier, nowMillis: number): Hero {
  const { trip } = dossier;
  const status = tripStatus(trip, nowMillis);
  const progress = tripProgress(trip, nowMillis);
  const until = status === 'UPCOMING' ? daysUntilStart(trip, nowMillis) : null;
  const figure: HeroFigure = progress
    ? { big: String(progress.day), lead: 'Day', small: `of ${progress.of}` }
    : until === 0
      ? { big: 'Today', lead: null, small: null }
      : until === 1
        ? { big: 'Tomorrow', lead: null, small: null }
        : until !== null
          ? { big: String(until), lead: null, small: until === 1 ? 'day to go' : 'days to go' }
          : { big: 'Done', lead: null, small: null };
  const next = dossier.segments
    .filter((s) => s.startEpochMillis > nowMillis)
    .reduce<Segment | null>(
      (soonest, s) => (!soonest || s.startEpochMillis < soonest.startEpochMillis ? s : soonest),
      null
    );
  return { status, progress, figure, next };
}

/** The hero as a message: "London & Paris: Day 3 of 9", the places and dates, and what is next. */
export function heroText(dossier: TripDossier, nowMillis: number): string {
  const { trip } = dossier;
  const { figure, next } = heroOf(dossier, nowMillis);
  const headline = [figure.lead, figure.big, figure.small].filter((w) => w !== null).join(' ');
  const lines = [
    `${trip.name}: ${headline}`,
    [trip.destinationSummary.trim() || null, dateRange(tripStartDate(trip), tripEndDate(trip))]
      .filter((l) => l !== null)
      .join(' · ')
  ];
  if (next) {
    const start = segmentStart(next);
    lines.push(`Next: ${segmentTitle(next)}, ${dayCompact(start.toPlainDate())} ${clock(start)} local`);
  }
  return lines.join('\n');
}
