import { describe, expect, it } from 'vitest';
import { tripStartDate } from '../../src/domain/model';
import { tripFileStem } from '../../src/domain/file-name';
import { dossierOf, sample } from '../helpers';

describe('A trip’s file name', () => {
  it('sorts by date and is safe on any filesystem', () => {
    const bundle = sample();
    const stem = tripFileStem(dossierOf(bundle));
    expect(stem.startsWith(tripStartDate(bundle.trip).toString())).toBe(true);
    expect(stem).toMatch(/^[\p{L}\p{Nd}-]+$/u);
    expect(stem).not.toContain('--');
  });

  it('a name of nothing but punctuation is still a name', () => {
    const bundle = sample();
    const stem = tripFileStem(dossierOf({ ...bundle, trip: { ...bundle.trip, name: '!!!' } }));
    expect(stem.endsWith('-trip')).toBe(true);
  });
});
