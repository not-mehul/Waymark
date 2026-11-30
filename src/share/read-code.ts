// The text inside a barcode in a picture: a screenshot of a mobile boarding
// pass, a photo of a printed one, or a trip code. Read on the phone, with no
// camera permission and nothing sent anywhere.
//
// The shell reads it with ZXing, as the Kotlin app did.

import { callNative } from '../platform/native';

export type CodeReading =
  | { kind: 'read'; text: string }
  /** Nothing in the picture could be read as a code. */
  | { kind: 'none' };

/** A photo is shrunk before it crosses to the shell: the code reads as well, and a 48 MP picture would not fit. */
const MAX_SIDE = 2048;

async function shrunk(file: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') return file;
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 4_000_000) return file;
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bitmap.close();
  }
}

function base64Of(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the picture'));
    reader.readAsDataURL(file);
  });
}

/** A boarding pass's text starts like this (IATA BCBP): format M, then how many legs. */
const BOARDING_PASS = /M[1-9][^\n\r]{20}/;

/**
 * Whether [bytes] open like a picture: PNG, JPEG, GIF, WebP or HEIC/AVIF.
 * A picked file's type can come back empty from Android's picker, so the
 * bytes decide, not the label.
 */
export function looksLikePicture(bytes: Uint8Array): boolean {
  const at = (i: number, ...want: number[]) => want.every((b, j) => bytes[i + j] === b);
  const ascii = (i: number, text: string) => at(i, ...[...text].map((c) => c.charCodeAt(0)));
  return (
    at(0, 0x89, 0x50, 0x4e, 0x47) ||
    at(0, 0xff, 0xd8, 0xff) ||
    ascii(0, 'GIF8') ||
    (ascii(0, 'RIFF') && ascii(8, 'WEBP')) ||
    (ascii(4, 'ftyp') && ['heic', 'heix', 'hevc', 'mif1', 'msf1', 'avif'].some((brand) => ascii(8, brand)))
  );
}

interface DetectedCode {
  rawValue: string;
}
interface CodeDetector {
  detect(image: ImageBitmapSource): Promise<DetectedCode[]>;
}
type CodeDetectorClass = (new (options: { formats: string[] }) => CodeDetector) & {
  getSupportedFormats?: () => Promise<string[]>;
};

/** The phone's own barcode reader, where the WebView offers one: it reads more than ZXing does. */
async function detected(file: Blob): Promise<string[]> {
  const Detector = (globalThis as { BarcodeDetector?: CodeDetectorClass }).BarcodeDetector;
  if (!Detector || typeof createImageBitmap !== 'function') return [];
  try {
    const wanted = ['qr_code', 'aztec', 'pdf417', 'data_matrix'];
    const supported = (await Detector.getSupportedFormats?.()) ?? wanted;
    const formats = wanted.filter((f) => supported.includes(f));
    if (formats.length === 0) return [];
    const bitmap = await createImageBitmap(file);
    try {
      return (await new Detector({ formats }).detect(bitmap)).map((c) => c.rawValue).filter((t) => t !== '');
    } finally {
      bitmap.close();
    }
  } catch (err) {
    console.warn('The phone could not read the code', err);
    return [];
  }
}

/** Read the code in a picture, a boarding pass before anything else in it. */
export async function readCode(file: Blob): Promise<CodeReading> {
  const own = await detected(file);
  const pass = own.find((t) => BOARDING_PASS.test(t));
  if (pass) return { kind: 'read', text: pass };
  try {
    // A picture the WebView cannot open (HEIC, say) still goes to the shell whole.
    const small = await shrunk(file).catch(() => file);
    const text = await callNative<string | null>('readCode', { image: await base64Of(small) });
    if (text) return { kind: 'read', text };
  } catch (err) {
    // A picture the shell could not decode at all reads as one with no code in it.
    console.warn('The app could not read the code', err);
  }
  return own[0] ? { kind: 'read', text: own[0] } : { kind: 'none' };
}
