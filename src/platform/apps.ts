// Handing something to a sibling app (style.md §14.1): its link when it is
// installed, otherwise the plain text, copied, for wherever it should go.
// (Android's WebView has no Web Share, so there is no share sheet to offer.)

import { callNative } from './native';

export type Handoff = 'opened' | 'copied' | 'failed';

export async function handOff(url: string, fallbackText: string): Promise<Handoff> {
  try {
    if (await callNative<boolean>('canOpenUrl', { url })) {
      if (await callNative<boolean>('openUrl', { url })) return 'opened';
    }
  } catch (err) {
    console.warn('Opening a sibling app', err);
  }
  try {
    await navigator.clipboard.writeText(fallbackText);
    return 'copied';
  } catch {
    return 'failed';
  }
}
