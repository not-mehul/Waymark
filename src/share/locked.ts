// A backup locked with a passphrase, for a file that will sit in a cloud
// folder or an email. The trips are compressed and sealed with AES-GCM under
// a key drawn from the passphrase with PBKDF2 (SHA-256, many rounds, a fresh
// salt each time), all with the platform's own Web Crypto. Without the
// passphrase the file is noise, and Waymark cannot open it either: there is
// no way back from a forgotten one.

import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import { base64UrlDecode, base64UrlEncode } from './trip-archive';

export const LOCKED_FORMAT = 'waymark-locked';
const VERSION = 1;
/** OWASP's 2023 figure for PBKDF2-HMAC-SHA256. */
export const ITERATIONS = 600_000;

interface LockedFile {
  format: typeof LOCKED_FORMAT;
  version: number;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

/** A passphrase this short is not worth locking with. */
export const MIN_PASSPHRASE = 8;

export function isLocked(text: string): boolean {
  return /^\s*\{\s*"format"\s*:\s*"waymark-locked"/.test(text);
}

async function keyFrom(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    strToU8(passphrase.normalize('NFC')) as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** [text] (a backup), sealed under [passphrase]. */
export async function lockText(
  text: string,
  passphrase: string,
  iterations: number = ITERATIONS
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(passphrase, salt, iterations);
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      zlibSync(strToU8(text), { level: 9 }) as BufferSource
    )
  );
  const file: LockedFile = {
    format: LOCKED_FORMAT,
    version: VERSION,
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: base64UrlEncode(salt),
    iv: base64UrlEncode(iv),
    data: base64UrlEncode(sealed)
  };
  return JSON.stringify(file);
}

export type Unlocked = { kind: 'opened'; text: string } | { kind: 'wrong' } | { kind: 'damaged' };

/** The backup inside a locked file: wrong passphrase and a damaged file are told apart where they can be. */
export async function unlockText(locked: string, passphrase: string): Promise<Unlocked> {
  let file: Partial<LockedFile>;
  try {
    file = JSON.parse(locked) as Partial<LockedFile>;
  } catch {
    return { kind: 'damaged' };
  }
  const salt = typeof file.salt === 'string' ? base64UrlDecode(file.salt) : null;
  const iv = typeof file.iv === 'string' ? base64UrlDecode(file.iv) : null;
  const data = typeof file.data === 'string' ? base64UrlDecode(file.data) : null;
  const iterations = file.iterations;
  if (
    file.format !== LOCKED_FORMAT ||
    file.version !== VERSION ||
    !salt ||
    !iv ||
    !data ||
    typeof iterations !== 'number' ||
    !Number.isInteger(iterations) ||
    iterations < 1 ||
    iterations > 10_000_000
  ) {
    return { kind: 'damaged' };
  }
  let opened: Uint8Array;
  try {
    const key = await keyFrom(passphrase, salt, iterations);
    opened = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, data as BufferSource)
    );
  } catch {
    // GCM cannot tell a wrong key from altered bytes; the passphrase is by far the likelier.
    return { kind: 'wrong' };
  }
  try {
    return { kind: 'opened', text: strFromU8(unzlibSync(opened)) };
  } catch {
    return { kind: 'damaged' };
  }
}
