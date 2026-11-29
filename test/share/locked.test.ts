import { describe, expect, it } from 'vitest';
import { isLocked, lockText, unlockText } from '../../src/share/locked';

describe('A backup locked with a passphrase', () => {
  const backup = JSON.stringify({ format: 'waymark', version: 1, trips: [{ name: 'Lisbon' }] });

  it('opens with its passphrase, and not with another', async () => {
    const locked = await lockText(backup, 'correct horse battery', 1_000);
    expect(isLocked(locked)).toBe(true);
    expect(locked).not.toContain('Lisbon');
    expect(await unlockText(locked, 'correct horse battery')).toEqual({ kind: 'opened', text: backup });
    expect(await unlockText(locked, 'correct horse batter')).toEqual({ kind: 'wrong' });
  });

  it('each lock is fresh: the same backup twice is two different files', async () => {
    const a = await lockText(backup, 'passphrase', 1_000);
    const b = await lockText(backup, 'passphrase', 1_000);
    expect(a).not.toBe(b);
  });

  it('a damaged file says so rather than blaming the passphrase', async () => {
    expect(await unlockText('{"format":"waymark-locked"', 'x')).toEqual({ kind: 'damaged' });
    const locked = JSON.parse(await lockText(backup, 'passphrase', 1_000)) as Record<string, unknown>;
    expect(await unlockText(JSON.stringify({ ...locked, iterations: -1 }), 'passphrase')).toEqual({
      kind: 'damaged'
    });
    expect(await unlockText(JSON.stringify({ ...locked, salt: '***' }), 'passphrase')).toEqual({
      kind: 'damaged'
    });
  });

  it('an ordinary backup is not a locked one', () => {
    expect(isLocked(backup)).toBe(false);
  });
});
