import { describe, expect, it } from 'vitest';
import { looksLikePicture } from '../../src/share/read-code';

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(values.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v])));

describe('a picked file is a picture by its bytes, whatever the picker called it', () => {
  it('knows PNG, JPEG, WebP and HEIC', () => {
    expect(looksLikePicture(bytes(0x89, 'PNG\r\n'))).toBe(true);
    expect(looksLikePicture(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(looksLikePicture(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))).toBe(true);
    expect(looksLikePicture(bytes(0, 0, 0, 24, 'ftypheic'))).toBe(true);
  });

  it('does not take a wallet pass or a calendar file for one', () => {
    expect(looksLikePicture(bytes('PK', 3, 4))).toBe(false);
    expect(looksLikePicture(bytes('BEGIN:VCALENDAR'))).toBe(false);
  });
});
