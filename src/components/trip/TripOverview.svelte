<script lang="ts">
  // The top of a trip, and the one thing to read at a glance: how far off it
  // is or which day of it this is, where it goes, and what comes next.
  import {
    daysUntilStart,
    segmentStart,
    segmentTitle,
    tripEndDate,
    tripStartDate,
    tripStatus
  } from '../../domain/model';
  import { clock, dateRange, dayCompact, relative } from '../../domain/time-text';
  import { tripProgress } from '../../state/shelf';
  import { ui } from '../../state/ui.svelte';
  import { segmentIcon } from '../../util/segment-icon';
  import Icon from '../ui/Icon.svelte';
  import { useTrip } from './context';

  const { model } = useTrip();
  const trip = $derived(model.dossier?.trip);
  const now = $derived(model.now);
  const status = $derived(trip ? tripStatus(trip, now) : null);
  const progress = $derived(trip ? tripProgress(trip, now) : null);
  const until = $derived(trip && status === 'UPCOMING' ? daysUntilStart(trip, now) : null);

  /** The figure, and the words beside it: "6 · days to go", "3 · of 9", "Done". */
  const figure = $derived.by(() => {
    if (progress) return { big: String(progress.day), lead: 'Day', small: `of ${progress.of}` };
    if (until === 0) return { big: 'Today', lead: null, small: null };
    if (until === 1) return { big: 'Tomorrow', lead: null, small: null };
    if (until !== null) return { big: String(until), lead: null, small: 'days to go' };
    return { big: 'Done', lead: null, small: null };
  });

  const next = $derived.by(() => {
    if (!model.dossier) return null;
    const ahead = model.dossier.segments.filter((s) => s.startEpochMillis > now);
    return ahead.reduce<(typeof ahead)[number] | null>(
      (soonest, s) => (soonest === null || s.startEpochMillis < soonest.startEpochMillis ? s : soonest),
      null
    );
  });
</script>

{#if trip && status}
  <section class="trip-hero tone-{status.toLowerCase()}" aria-label="This trip at a glance">
    <div class="hero-figure">
      {#if figure.lead}<span class="hero-lead">{figure.lead}</span>{/if}
      <span class="hero-big" class:word={!/^\d+$/.test(figure.big)}>{figure.big}</span>
      {#if figure.small}<span class="hero-small">{figure.small}</span>{/if}
    </div>
    {#if progress}
      <span class="hero-track" aria-hidden="true"
        ><span class="hero-fill" style:width="{progress.fraction * 100}%"></span></span
      >
    {/if}
    <div class="hero-where">
      {#if trip.destinationSummary}<span class="hero-places">{trip.destinationSummary}</span>{/if}
      <span class="t-data-small dim">{dateRange(tripStartDate(trip), tripEndDate(trip))}</span>
    </div>
    {#if next}
      {@const start = segmentStart(next)}
      <button
        type="button"
        class="hero-next"
        onclick={() => ui.go({ name: 'trip', tripId: model.tripId, segmentId: next.id })}
      >
        <span class="hero-next-icon" aria-hidden="true"><Icon name={segmentIcon(next)} /></span>
        <span class="hero-next-text">
          <!-- Before the trip the big figure already says how far off it is. -->
          <span class="t-field-label"
            >Next{progress ? ` · ${relative(next.startEpochMillis, now, trip.homeZoneId)}` : ''}</span
          >
          <span class="hero-next-title">{segmentTitle(next)}</span>
          <span class="t-data-small dim">{dayCompact(start.toPlainDate())} · {clock(start)} local</span>
        </span>
        <Icon name="chevronRight" />
      </button>
    {/if}
  </section>
{/if}

<style>
  /* The trip's hero: a figure large enough to read across a room, the places
     and dates under it, and the next booking as one tap. */
  .trip-hero {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-5) var(--space-4) var(--space-4);
    border: 1px solid var(--border-soft);
    border-radius: var(--corner-lg);
    background:
      radial-gradient(
        120% 90% at 0% 0%,
        color-mix(in srgb, var(--accent-amber) 14%, transparent),
        transparent 60%
      ),
      var(--panel-bg);
  }
  .hero-figure {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2);
    color: var(--text-heading);
  }
  .hero-lead,
  .hero-small {
    font-family: var(--font-serif);
    font-size: 1.375rem;
    font-style: italic;
    color: var(--text-body);
  }
  .hero-big {
    font-family: var(--font-serif);
    font-size: 4.5rem;
    font-weight: 400;
    line-height: 0.9;
    letter-spacing: -0.03em;
    color: var(--accent-amber);
    font-variant-numeric: lining-nums;
  }
  .hero-big.word {
    font-size: 3rem;
    letter-spacing: -0.02em;
  }
  .tone-past .hero-big {
    color: var(--text-heading);
  }
  .hero-track {
    display: block;
    height: 4px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--border-soft);
  }
  .hero-fill {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--accent-amber);
  }
  .hero-where {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .hero-places {
    font-family: var(--font-serif);
    font-size: 1.25rem;
    line-height: 1.3;
    color: var(--text-heading);
  }
  .hero-next {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-1);
    padding: var(--space-3);
    border: 0;
    border-radius: var(--corner-md);
    background: var(--chip-bg);
    color: var(--text-dim);
    text-align: left;
    cursor: pointer;
  }
  .hero-next:hover {
    background: var(--chip-bg-hover);
  }
  .hero-next-icon {
    display: grid;
    width: 40px;
    height: 40px;
    place-items: center;
    border-radius: 50%;
    background: color-mix(in srgb, var(--accent-amber) 16%, transparent);
    color: var(--accent-amber);
  }
  .hero-next-icon :global(svg) {
    width: 20px;
    height: 20px;
  }
  .hero-next-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .hero-next-title {
    overflow-wrap: anywhere;
    font-family: var(--font-sans);
    font-size: 1rem;
    color: var(--text-heading);
  }
</style>
