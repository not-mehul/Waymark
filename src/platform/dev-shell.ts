// ============================================================
// A stand-in for the Android shell, for development and the end-to-end tests
// only. Waymark is an Android app: the page runs inside the Capacitor shell
// and leans on the Waymark plugin for files, printing, barcodes, reminders and
// the widget. `npm run dev` and `npm run test:e2e` load the same page in
// Chromium, and this answers the plugin's calls there, so every screen can be
// worked on and tested at a desk.
//
// It is compiled into the dev server and the e2e build (`--mode e2e`) and
// left out of the release build (main.ts). Nothing here is a feature of the
// app: a call with no sensible stand-in resolves and is logged.
// ============================================================

import type { NativeShell } from './native';

/** Whether this build carries the stand-in: the dev server and `vite build --mode e2e`. */
export const DEV_SHELL_BUILD = import.meta.env.DEV || import.meta.env.MODE === 'e2e';

function download(name: string, text: string | Uint8Array<ArrayBuffer>, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const answers: Record<string, (params: Record<string, unknown>) => unknown> = {
  // The shell's own housekeeping: nothing to do at a desk.
  ready: () => true,
  setBackHandler: () => true,
  setBright: () => true,
  requestNotifications: () => false,
  notificationsAllowed: () => false,
  openNotificationSettings: () => true,
  // The page's own clipboard, where the browser allows it.
  readClipboard: async () => (await navigator.clipboard?.readText?.().catch(() => null)) ?? null,
  schedule: () => true,
  updateWidget: () => true,
  // No Kotlin app was ever installed here.
  readHandover: () => null,
  removeHandover: () => true,
  handoverStranded: () => false,
  // Files the app hands over go where downloads go.
  // At a desk the words go to the clipboard, where they can be pasted into anything.
  shareText: async (p) => {
    await navigator.clipboard?.writeText?.(String(p.text)).catch(() => undefined);
    console.warn('[dev shell] would share', p.text);
    return true;
  },
  shareFile: (p) => (download(String(p.name), String(p.text), String(p.type)), true),
  shareBytes: (p) => (
    download(
      String(p.name),
      Uint8Array.from(atob(String(p.data)), (c) => c.charCodeAt(0)),
      String(p.type)
    ),
    true
  ),
  writeBackup: (p) => (
    download(String(p.name), String(p.text), 'application/json'),
    `Downloads/${String(p.name)}`
  ),
  // The page is already laid out for print by the time the shell is asked.
  print: () => (window.print(), true),
  // ZXing lives in the shell; at a desk no picture holds a readable code.
  readCode: () => null,
  // A PDF would open in the phone's reader; here it is only noted.
  openDocument: (p) => (console.warn('[dev shell] would open', p.name, p.mime), true),
  // No sibling app is installed at a desk.
  canOpenUrl: () => false,
  openUrl: () => false
};

export function devShell(): NativeShell {
  return {
    call: async (method, params) => {
      const answer = answers[method];
      if (!answer) {
        console.warn(`[dev shell] ${method}`, params);
        return { value: null };
      }
      return { value: (await answer(params)) ?? null };
    },
    on: () => undefined,
    setBarStyle: () => undefined
  };
}
