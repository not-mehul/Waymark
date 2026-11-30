import { describe, expect, it } from 'vitest';
import { spellOut } from '../../src/domain/spelling';

describe('spelling a reference', () => {
  it('gives every letter and digit its word', () => {
    expect(spellOut('k7p')).toEqual([
      { character: 'K', word: 'Kilo' },
      { character: '7', word: 'Seven' },
      { character: 'P', word: 'Papa' }
    ]);
  });

  it('keeps punctuation as itself and drops spaces', () => {
    expect(spellOut('AB-1 2').map((s) => s.word)).toEqual(['Alfa', 'Bravo', null, 'One', 'Two']);
  });
});
