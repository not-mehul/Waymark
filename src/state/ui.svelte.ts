// Where the traveler is: which screen, which dialog over it, and the toast
// that says something finished. Screens read and set this;
// it holds no trip data, which comes live from IndexedDB.

import { flushSync } from 'svelte';
import type { BookingReading } from '../share/booking-text';
import type { FlightDraft } from './add-flight';
import type { TripTab } from './trip.svelte';
import type { TripBundle } from '../share/trip-archive';
import type { Traveler } from '../domain/model';
import { pushBackHandler } from '../platform/native';
import { layout } from './layout.svelte';

export type Screen =
  | { name: 'shelf' }
  | { name: 'people' }
  /** A trip, and optionally one of its bookings open over it. */
  | {
      name: 'trip';
      tripId: string;
      segmentId?: string;
      adding?: 'flight';
      /** What is already known of the flight being added: read from an email or a pass. */
      draft?: FlightDraft;
      view?: TripView;
      /** The tab to show: Ideas or Costs, for something found there. */
      tab?: TripTab;
    };

/** The trip's own screens beyond its tabs, reached from its menu. */
export type TripView = 'map' | 'numbers' | 'notes' | 'checklist';

/** Where Back goes from a screen: a booking returns to its trip, anything else to the shelf. */
export function parentOf(screen: Screen): Screen | null {
  if (screen.name === 'shelf') return null;
  if (screen.name === 'trip' && (screen.segmentId || screen.adding || screen.view))
    return { name: 'trip', tripId: screen.tripId };
  return { name: 'shelf' };
}

/** How many levels below the shelf a screen is: the shelf 0, a trip 1, a booking in it 2. */
function depthOf(screen: Screen): number {
  let depth = 0;
  for (let at = parentOf(screen); at; at = parentOf(at)) depth++;
  return depth;
}

/**
 * Which way a move goes, for the transition: deeper slides in from the
 * right, shallower back from the left, and a move across (one trip to
 * another, a view to a view) cross-fades.
 */
export function directionOf(from: Screen, to: Screen): 'forward' | 'back' | 'across' {
  const [a, b] = [depthOf(from), depthOf(to)];
  return b > a ? 'forward' : b < a ? 'back' : 'across';
}

/**
 * On a wide screen a trip's timeline and its open booking are two panes, so
 * opening, changing or closing the booking moves only the right one.
 */
export function withinPanes(from: Screen, to: Screen, wide: boolean): boolean {
  const plain = (s: Screen) => s.name === 'trip' && !s.adding && !s.view;
  return (
    wide &&
    plain(from) &&
    plain(to) &&
    from.name === 'trip' &&
    to.name === 'trip' &&
    from.tripId === to.tripId
  );
}

/** View Transitions, where the WebView has them and motion is wanted. */
function transitions(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export type ToastKind = 'success' | 'error' | 'info' | 'celebrate';

export interface ToastAction {
  label: string;
  run: () => void;
  /** Called when the toast goes away without the action being taken. */
  dismissed?: () => void;
}

export interface Toast {
  message: string;
  kind: ToastKind;
  key: number;
  action?: ToastAction;
  /** Fading out. */
  leaving?: boolean;
}

/** How long a toast stays (style.md §8.12): longer when it offers an action. */
export const TOAST_MS = 4000;
export const TOAST_ACTION_MS = 6000;
/** --dur-exit */
const TOAST_EXIT_MS = 160;

export type Modal =
  | { name: 'newTrip' }
  | { name: 'shelfMenu' }
  | { name: 'about' }
  | { name: 'import'; bundles: TripBundle[]; existing: Set<string>; backup: boolean; skipped: number }
  | { name: 'problem'; title: string; detail: string }
  | { name: 'traveler'; traveler: Traveler }
  | { name: 'sharedBookings'; reading: BookingReading; tripId?: string }
  | { name: 'search' }
  | { name: 'lifetime' }
  | { name: 'lockedBackup' }
  | { name: 'unlock'; text: string }
  | { name: 'sync' };

class Ui {
  screen = $state<Screen>({ name: 'shelf' });
  // Raw: a dialog carries domain objects on their way to IndexedDB, which
  // cannot store the proxies that deep $state would wrap them in.
  modal = $state.raw<Modal | null>(null);
  /**
   * The booking being opened from the timeline, for the length of the
   * transition: its card and the booking's screen share a name, so one grows
   * into the other.
   */
  opening = $state<string | null>(null);
  /** Bumped whenever a dialog replaces another, so the modal can reset its scroll and focus. */
  modalKey = $state(0);
  toast = $state.raw<Toast | null>(null);

  private releaseBack: (() => void) | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private toastKey = 0;

  /** Off the shelf, Back climbs one level. Where it can, the move is animated (style.md §11). */
  go(screen: Screen): void {
    const from = this.screen;
    const apply = () => {
      this.screen = screen;
      this.releaseBack?.();
      const parent = parentOf(screen);
      this.releaseBack = parent ? pushBackHandler(() => this.go(parent)) : null;
      if (!withinPanes(from, screen, layout.wide)) window.scrollTo({ top: 0 });
    };
    if (!transitions()) {
      apply();
      return;
    }
    const root = document.documentElement;
    const panes = withinPanes(from, screen, layout.wide);
    // Beside the timeline the card stays where it is, so nothing grows out of it.
    const booking =
      !panes && screen.name === 'trip' && from.name === 'trip' && !from.segmentId
        ? screen.segmentId
        : undefined;
    // The card is named before the old page is captured; the booking's screen always carries the name.
    flushSync(() => (this.opening = booking ?? null));
    root.dataset.nav = panes ? 'pane' : directionOf(from, screen);
    const moving = document.startViewTransition(() => flushSync(apply));
    // A transition cut short (the window resized, another move began) still
    // leaves the new screen in place; only its animation is dropped.
    moving.ready.catch(() => undefined);
    void moving.finished.finally(() => {
      delete root.dataset.nav;
      this.opening = null;
    });
  }

  back(): void {
    const parent = parentOf(this.screen);
    if (parent) this.go(parent);
  }

  open(modal: Modal): void {
    this.modal = modal;
    this.modalKey++;
  }

  close(): void {
    this.modal = null;
  }

  /** Shows one toast, replacing any current one. */
  notify(message: string, kind: ToastKind = 'info', action?: ToastAction): void {
    if (!this.toast?.leaving) this.toast?.action?.dismissed?.();
    this.toast = { message, kind, key: ++this.toastKey, action };
    this.resumeToast();
  }

  /** Holds the toast on screen while it is touched or hovered. */
  pauseToast(): void {
    clearTimeout(this.toastTimer);
  }

  resumeToast(): void {
    clearTimeout(this.toastTimer);
    const toast = this.toast;
    if (!toast) return;
    this.toastTimer = setTimeout(
      () => this.dismissToast(toast.key),
      toast.action ? TOAST_ACTION_MS : TOAST_MS
    );
  }

  dismissToast(key: number): void {
    const toast = this.toast;
    if (toast?.key !== key || toast.leaving) return;
    clearTimeout(this.toastTimer);
    toast.action?.dismissed?.();
    this.toast = { ...toast, action: undefined, leaving: true };
    setTimeout(() => {
      if (this.toast?.key === key) this.toast = null;
    }, TOAST_EXIT_MS);
  }

  /** Runs the toast's action and closes it. */
  actOnToast(): void {
    const toast = this.toast;
    if (!toast?.action) return;
    clearTimeout(this.toastTimer);
    this.toast = null;
    toast.action.run();
  }
}

export const ui = new Ui();
