<script lang="ts">
  import { tripEndDate, tripStartDate, type Trip } from '../../domain/model';
  import { dateRange } from '../../domain/time-text';
  import { cardStatus, tripProgress } from '../../state/shelf';
  import Icon from '../ui/Icon.svelte';

  interface Props {
    trip: Trip;
    now: number;
    dimmed?: boolean;
    onclick: () => void;
  }

  let { trip, now, dimmed = false, onclick }: Props = $props();
  const status = $derived(cardStatus(trip, now));
  const progress = $derived(tripProgress(trip, now));
</script>

<button type="button" class="panel trip-card dd-pressable dd-lift" class:dimmed {onclick}>
  <div class="trip-card-top">
    <div>
      <span class="t-card-title">{trip.name}</span>
      {#if trip.destinationSummary}
        <span class="t-body-small ellipsis">{trip.destinationSummary}</span>
      {/if}
    </div>
    <Icon name="chevronRight" />
  </div>
  <div class="trip-card-foot">
    <span class="t-data-small">{dateRange(tripStartDate(trip), tripEndDate(trip))}</span>
    <span class="t-data-small status-{status.tone}">
      {progress ? `Day ${progress.day} of ${progress.of}` : status.text}
    </span>
  </div>
  {#if progress}
    <span class="chart-track trip-card-meter" aria-hidden="true"
      ><span class="chart-fill sage" style:width="{progress.fraction * 100}%"></span></span
    >
  {/if}
</button>

<style>
  /* The shelf is returned to often; its meter is just there. */
  .trip-card-meter .chart-fill {
    animation: none;
  }
  .trip-card-top :global(svg) {
    transition: color var(--dur-hover) var(--ease-standard);
  }
  .trip-card:hover .trip-card-top :global(svg) {
    color: var(--text-dim);
  }
  .trip-card-top,
  .trip-card-foot {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .trip-card-top > div {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .trip-card-top :global(svg) {
    color: var(--text-faint);
    flex-shrink: 0;
  }
  .trip-card-foot {
    margin-top: var(--space-3);
    align-items: flex-end;
  }
  .trip-card-meter {
    margin-top: var(--space-3);
    height: 3px;
  }
  .trip-card.dimmed .t-card-title {
    color: var(--text-muted);
  }
</style>
