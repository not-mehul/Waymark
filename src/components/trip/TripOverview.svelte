<script lang="ts">
  // The top of a trip: where it stands (how far off, or which day of how
  // many), where it goes, and the trip's other screens one tap away, with
  // what is still to do before leaving counted on its way in.
  import { liveQuery } from 'dexie';
  import { documentWarnings } from '../../domain/before-you-go';
  import { segmentTitle } from '../../domain/model';
  import { relative } from '../../domain/time-text';
  import { checklist } from '../../state/app';
  import { cardStatus, tripProgress } from '../../state/shelf';
  import { ui } from '../../state/ui.svelte';
  import type { IconName } from '../../util/icons';
  import Icon from '../ui/Icon.svelte';
  import { useTrip } from './context';

  const { model, open } = useTrip();
  const trip = $derived(model.dossier?.trip);
  const now = $derived(model.now);
  const status = $derived(trip ? cardStatus(trip, now) : null);
  const progress = $derived(trip ? tripProgress(trip, now) : null);

  // Under way, the next booking is worth a line; before, it is the first row below.
  const next = $derived.by(() => {
    if (!progress || !model.dossier) return null;
    const ahead = model.dossier.segments.filter((s) => s.startEpochMillis > now);
    return ahead.reduce<(typeof ahead)[number] | null>(
      (soonest, s) => (soonest === null || s.startEpochMillis < soonest.startEpochMillis ? s : soonest),
      null
    );
  });

  const items = liveQuery(() => checklist.forTrip(model.tripId));
  const toDo = $derived(
    ($items ?? []).filter((i) => !i.done).length +
      (model.dossier ? documentWarnings(model.dossier).length : 0)
  );

  type View = 'checklist' | 'map' | 'numbers' | 'notes';
  const go = (view: View) => ui.go({ name: 'trip', tripId: model.tripId, view });
  const links: { view: View; icon: IconName; label: string }[] = [
    { view: 'checklist', icon: 'checkSquare', label: 'Before you go' },
    { view: 'map', icon: 'map', label: 'Map' },
    { view: 'numbers', icon: 'chart', label: 'Numbers' },
    { view: 'notes', icon: 'compass', label: 'Notes' }
  ];
</script>

{#if trip && status}
  <section class="panel trip-overview" aria-label="This trip at a glance">
    <div class="overview-top">
      <span class="t-field-label status-{status.tone}">
        {progress ? `Day ${progress.day} of ${progress.of}` : status.text}
      </span>
      {#if trip.destinationSummary}
        <span class="t-body-small">{trip.destinationSummary}</span>
      {/if}
    </div>
    {#if progress}
      <span class="chart-track" aria-hidden="true"
        ><span class="chart-fill sage" style:width="{progress.fraction * 100}%"></span></span
      >
    {/if}
    {#if next}
      <button
        type="button"
        class="overview-next"
        onclick={() => ui.go({ name: 'trip', tripId: model.tripId, segmentId: next.id })}
      >
        <span class="t-field-label">Next</span>
        <span class="t-body-small ellipsis">{segmentTitle(next)}</span>
        <span class="t-data-small">{relative(next.startEpochMillis, now, trip.homeZoneId)}</span>
      </button>
    {/if}
    <nav class="overview-links" aria-label="More of this trip">
      {#each links as link (link.view)}
        <button type="button" class="chip" onclick={() => go(link.view)}>
          <Icon name={link.icon} />
          {link.label}
          {#if link.view === 'checklist' && toDo > 0}
            <span class="badge" aria-label="{toDo} still to do">{toDo}</span>
          {/if}
        </button>
      {/each}
      {#if trip.startEpochMillis <= now}
        <button type="button" class="chip" onclick={() => open({ name: 'afterTrip' })}>
          <Icon name="star" /> After the trip
        </button>
      {/if}
    </nav>
  </section>
{/if}

<style>
  /* The top of a trip's timeline: where it stands, and its other screens. */
  .trip-overview {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .overview-top {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .overview-next {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: baseline;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--border-faint);
    text-align: left;
    color: var(--text-body);
  }
  .overview-links {
    display: flex;
    gap: var(--space-2);
    overflow-x: auto;
    /* Runs to the panel's edges, so a chip half out of view says there is more. */
    margin: 0 calc(-1 * var(--space-5));
    padding: 0 var(--space-5);
    scrollbar-width: none;
  }
  .overview-links .chip {
    flex-shrink: 0;
  }
  .overview-links .chip :global(svg) {
    width: 16px;
    height: 16px;
  }
</style>
