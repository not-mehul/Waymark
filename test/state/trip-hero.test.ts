import { describe, expect, it } from 'vitest';
import { heroOf, heroText } from '../../src/state/trip-hero';
import { sample } from '../helpers';

const bundle = sample();
const dossier = {
  trip: bundle.trip,
  party: { tripId: bundle.trip.id, travelers: bundle.travelers },
  segments: bundle.segments
};
const day = 86_400_000;

describe('the trip hero', () => {
  it('counts down before the trip and names what is first', () => {
    const before = bundle.trip.startEpochMillis - 6 * day;
    const hero = heroOf(dossier, before);
    expect(hero.figure.small).toBe('days to go');
    const text = heroText(dossier, before).split('\n');
    expect(text[0]).toBe(`${bundle.trip.name}: ${hero.figure.big} days to go`);
    expect(text[2]).toMatch(/^Next: /);
  });

  it('says which day it is once under way', () => {
    const during = bundle.trip.startEpochMillis + day + 3_600_000;
    expect(heroText(dossier, during)).toMatch(/: Day \d+ of \d+\n/);
  });

  it('has nothing next once the trip is over', () => {
    const after = bundle.trip.endEpochMillis + day;
    expect(heroOf(dossier, after).figure.big).toBe('Done');
    expect(heroText(dossier, after)).not.toContain('Next:');
  });
});
