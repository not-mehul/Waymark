import { describe, expect, it } from 'vitest';
import { distanceLine, lifetimeReport } from '../../src/domain/lifetime';
import { date, dossierOf, sample } from '../helpers';

describe('Every trip, counted', () => {
  const last = dossierOf(sample(date(2025, 5, 14)));
  const thisYear = dossierOf(sample(date(2026, 5, 14)));
  const next = dossierOf(sample(date(2027, 5, 14)));
  const now = Date.UTC(2026, 10, 29);
  const report = lifetimeReport([last, thisYear, next], now);

  it('counts the trips that have begun, and the ones to come beside them', () => {
    expect(report.trips).toBe(2);
    expect(report.upcoming).toBe(1);
    expect(report.years.map((y) => [y.label, y.value])).toEqual([
      ['2025', 1],
      ['2026', 1]
    ]);
  });

  it('adds up the trips’ own numbers', () => {
    const one = lifetimeReport([thisYear], now);
    expect(report.flights).toBe(one.flights * 2);
    expect(report.nightsBooked).toBe(one.nightsBooked * 2);
    expect(report.flownKm).toBeCloseTo(one.flownKm * 2, 3);
    expect(report.countries).toEqual(one.countries);
    expect(report.cities[0]!.emphasis).toBe(true);
    expect(report.cities[0]!.value).toBe(one.cities[0]!.value * 2);
    expect(report.airlines.length).toBeGreaterThan(0);
    expect(report.longestFlight!.km).toBeGreaterThan(5000);
    expect(distanceLine(report)).toMatch(/flown/);
  });

  it('nothing begun is nothing counted', () => {
    const none = lifetimeReport([next], now);
    expect(none.trips).toBe(0);
    expect(none.flights).toBe(0);
    expect(none.longestFlight).toBeNull();
    expect(distanceLine(none)).toBeNull();
  });
});
