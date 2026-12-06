<script lang="ts">
  import { WavyProgress, fitSegments } from 'dusk-dawn';
  import { tripEndDate, tripStartDate } from '../../domain/model';
  import { dateRange } from '../../domain/time-text';
  import type { TripBundle } from '../../share/trip-archive';
  import {
    changesAnything,
    mergeBundles,
    type MergeCount,
    type MergePreview
  } from '../../share/import-merge';
  import { trips } from '../../state/app';
  import { importTrips } from '../../state/actions';
  import { plural } from '../../state/shelf';
  import { ui } from '../../state/ui.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';

  let {
    bundles,
    existing,
    backup,
    skipped
  }: { bundles: TripBundle[]; existing: Set<string>; backup: boolean; skipped: number } = $props();
  let busy = $state(false);
  const overlapping = $derived(bundles.some((b) => existing.has(b.trip.id)));
  // A trip already here is merged with it unless the traveler chooses to replace it.
  let mode = $state<'merge' | 'replace'>('merge');
  let merged = $state.raw<Record<string, { bundle: TripBundle; preview: MergePreview }>>({});
  $effect(() => {
    const ids = bundles.map((b) => b.trip.id).filter((id) => existing.has(id));
    if (ids.length === 0) return;
    void trips.bundles(ids).then((here) => {
      const out: Record<string, { bundle: TripBundle; preview: MergePreview }> = {};
      for (const mine of here) {
        const theirs = bundles.find((b) => b.trip.id === mine.trip.id);
        if (theirs) out[mine.trip.id] = mergeBundles(mine, theirs);
      }
      merged = out;
    });
  });
  const ready = $derived(!overlapping || mode === 'replace' || Object.keys(merged).length > 0);

  function counted(n: number, noun: string, verb: string): string | null {
    return n === 0 ? null : `${verb} ${plural(n, noun)}`;
  }

  /** "Adds 2 bookings, changes 1, keeps 3 only on this phone." */
  function mergeText(preview: MergePreview): string {
    if (!changesAnything(preview)) return 'Nothing new: the copy here already has all of it.';
    const line = (c: MergeCount, noun: string) =>
      [counted(c.added, `new ${noun}`, 'adds'), counted(c.changed, `changed ${noun}`, 'updates')]
        .filter((p) => p !== null)
        .join(', ');
    const parts = [line(preview.bookings, 'booking'), line(preview.rest, 'other thing')].filter(
      (p) => p !== ''
    );
    const kept = preview.bookings.kept + preview.rest.kept;
    return (
      parts.join('; ').replace(/^./, (c) => c.toUpperCase()) +
      (kept > 0 ? `. Keeps ${kept === 1 ? 'one thing' : `${kept} things`} only this phone has.` : '.')
    );
  }

  async function confirm() {
    busy = true;
    try {
      const chosen = mode === 'merge' ? bundles.map((b) => merged[b.trip.id]?.bundle ?? b) : bundles;
      await importTrips(chosen, backup);
    } catch (error) {
      console.error('Import failed', error);
      busy = false;
      ui.open({ name: 'problem', title: 'That file could not be opened', detail: String(error) });
    }
  }
</script>

<ModalHead
  eyebrow="Open in Waymark"
  title={bundles.length === 1 ? bundles[0]!.trip.name : `${bundles.length} trips`}
/>
<ul class="menu-list">
  {#each bundles as bundle (bundle.trip.id)}
    <li class="credit" style:padding="var(--space-2) 0">
      <span class="t-body-small">{bundle.trip.name}</span>
      <span class="t-hint">
        {dateRange(tripStartDate(bundle.trip), tripEndDate(bundle.trip))} · {plural(
          bundle.segments.length,
          'booking'
        )}
        · {plural(bundle.travelers.length, 'traveler')}
      </span>
      {#if existing.has(bundle.trip.id)}
        {#if mode === 'replace'}
          <span class="t-hint" style:color="var(--accent-amber)">Replaces the copy already on this phone</span
          >
        {:else if merged[bundle.trip.id]}
          <span class="t-hint">{mergeText(merged[bundle.trip.id]!.preview)}</span>
        {/if}
      {/if}
    </li>
  {/each}
</ul>
{#if overlapping}
  <div class="field">
    <span class="t-field-label" id="import-mode"
      >{bundles.length === 1 ? 'This trip is' : 'Some of these are'} already here</span
    >
    <div class="segmented full" role="radiogroup" aria-labelledby="import-mode" use:fitSegments>
      <button type="button" role="radio" aria-checked={mode === 'merge'} onclick={() => (mode = 'merge')}
        >Merge</button
      >
      <button type="button" role="radio" aria-checked={mode === 'replace'} onclick={() => (mode = 'replace')}
        >Replace</button
      >
    </div>
    <p class="t-hint">
      {mode === 'merge'
        ? 'Merging adds what the file has, takes its copy of anything both have, and keeps what only this phone has.'
        : 'Replacing leaves only the file’s copy: anything only this phone has is gone.'}
    </p>
  </div>
{/if}
<p class="t-hint">
  {backup
    ? 'A backup puts the travelers’ profiles back as it has them.'
    : 'Profiles already on this phone keep what they have; the file only fills in what they are missing.'}
</p>
{#if skipped > 0}
  <p class="t-hint" style:color="var(--accent-amber)">
    {plural(skipped, 'trip')} in the file {skipped === 1 ? 'has' : 'have'} no date Waymark can read, and
    {skipped === 1 ? 'is' : 'are'} left out.
  </p>
{/if}
<!-- Long work shows it is going, with words saying what (style.md §8.21). -->
{#if busy}<WavyProgress label={mode === 'merge' && overlapping ? 'Merging…' : 'Adding the trips…'} />{/if}
<div class="btn-row">
  <button type="button" class="btn btn-muted" onclick={() => ui.close()}>Cancel</button>
  <button type="button" class="btn btn-primary" disabled={busy || !ready} onclick={confirm}>
    <Icon name="download" />
    {!overlapping ? 'Add' : mode === 'merge' ? 'Merge' : 'Replace'}
  </button>
</div>
