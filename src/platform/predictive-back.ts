// Android's predictive Back, inside the page. While the gesture is under way
// the shell reports how far it has gone; whatever Back would close (the
// topmost dialog, or else the screen) shrinks a little and leans away from
// the edge the finger came from, as Material's in-app predictive back does.
// Let go early and it springs back; carry on and the ordinary Back runs,
// from wherever the surface had got to.

import { onNativeEvent } from './native';

interface BackProgress {
  progress: number;
  edge: 'left' | 'right';
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * What Back closes: the card of the last dialog open (a picker opens over a
 * sheet), the booking open beside the timeline, or the screen.
 */
function surface(): HTMLElement | null {
  const cards = document.querySelectorAll<HTMLElement>('dialog[open] .modal-card');
  if (cards.length > 0) return cards[cards.length - 1]!;
  return (
    document.querySelector<HTMLElement>('.pane-detail .screen') ??
    document.querySelector<HTMLElement>('.screen')
  );
}

let moving: HTMLElement | null = null;

function follow({ progress, edge }: BackProgress): void {
  if (reduced()) return;
  moving ??= surface();
  if (!moving) return;
  // Material's numbers: down to 90%, 8% of the way across, corners rounding in.
  const p = Math.min(Math.max(progress, 0), 1);
  const lean = (edge === 'left' ? 1 : -1) * p * 8;
  moving.style.transition = 'none';
  moving.style.transformOrigin = edge === 'left' ? 'right center' : 'left center';
  moving.style.transform = `translateX(${lean}%) scale(${1 - 0.1 * p})`;
  moving.style.borderRadius = `${p * 28}px`;
}

function settle(): void {
  const el = moving;
  moving = null;
  if (!el) return;
  el.style.transition =
    'transform var(--spring-spatial-fast-dur) var(--spring-spatial-fast), border-radius var(--spring-spatial-fast-dur) var(--spring-spatial-fast)';
  el.style.transform = '';
  el.style.borderRadius = '';
  setTimeout(() => {
    el.style.transition = '';
    el.style.transformOrigin = '';
  }, 400);
}

/** Once, before the app mounts. */
export function installPredictiveBack(): void {
  onNativeEvent('backProgress', (data: BackProgress) => follow(data));
  onNativeEvent('backCancel', settle);
  // Committed: the screen changes (or the dialog closes) from where the
  // surface had got to; a surface still on the page is let go after.
  onNativeEvent('back', () => requestAnimationFrame(settle));
}
