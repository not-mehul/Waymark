<script lang="ts">
  // The map, full bleed, or the same trip as a list. The map is a picture,
  // and a picture says nothing to a screen reader; the list says what the
  // map shows, leg by leg, with the distance each covers and a way into the
  // booking. It is one tap away for everyone, because "which leg was the
  // long one" is easier read than looked for.
  import {
    destinationOf,
    nights,
    segmentStart,
    segmentTitle,
    tripEndDate,
    tripStartDate
  } from '../../domain/model';
  import { tripFileStem } from '../../domain/file-name';
  import { callNative } from '../../platform/native';
  import { plural } from '../../state/shelf';
  import { cardData, drawShareCard } from './share-card';
  import { formatDistance } from '../../domain/geo';
  import { dateRange, dayCompact } from '../../domain/time-text';
  import { chartPlaces, chartRoutes, legDistance, mapLegs, mapStays } from '../../state/map';
  import { layout } from '../../state/layout.svelte';
  import { ui } from '../../state/ui.svelte';
  import Icon from '../ui/Icon.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import { useTrip } from '../trip/context';
  import WorldMap from './WorldMap.svelte';

  const { model } = useTrip();
  let projection = $state<'FLAT' | 'GLOBE'>('FLAT');
  let asList = $state(false);

  const segments = $derived(model.dossier?.segments ?? []);
  const places = $derived(chartPlaces(segments, model.ideas));
  const routes = $derived(chartRoutes(segments));
  const legs = $derived(mapLegs(segments));
  const stays = $derived(mapStays(segments));
  const total = $derived(legs.map(legDistance).reduce<number>((sum, km) => sum + (km ?? 0), 0));

  const back = () => ui.go({ name: 'trip', tripId: model.tripId });

  /** The map as it is now, chart or globe, on a card in the theme, the way up the phone is held. */
  async function shareMap() {
    const canvas = document.querySelector<HTMLCanvasElement>('.world-map canvas');
    const d = model.dossier;
    if (!canvas || !d) return;
    const card = drawShareCard(
      canvas,
      {
        title: d.trip.name,
        dates: dateRange(tripStartDate(d.trip), tripEndDate(d.trip)),
        places: d.trip.destinationSummary,
        stats: [total > 0 ? formatDistance(total) : null, plural(legs.length, 'leg')]
          .filter((s) => s !== null)
          .join(' · ')
      },
      innerHeight >= innerWidth
    );
    try {
      await callNative('shareBytes', {
        name: `${tripFileStem(d)}-map.png`,
        data: cardData(card),
        type: 'image/png',
        title: d.trip.name
      });
    } catch (err) {
      console.error('Sharing the map', err);
      ui.notify('The map could not be shared.', 'error');
    }
  }
  const openSegment = (segmentId: string) => ui.go({ name: 'trip', tripId: model.tripId, segmentId });
</script>

{#snippet list()}
  <div class="tab-body">
    {#if legs.length === 0 && stays.length === 0}
      <p class="t-hint">Nothing on the map yet.</p>
    {/if}
    {#if legs.length > 0}<SectionHeader label="Legs" />{/if}
    {#each legs as segment (segment.id)}
      {@const km = legDistance(segment)}
      <button type="button" class="panel expense-row" onclick={() => openSegment(segment.id)}>
        <span class="menu-text">
          <span class="t-body-small">{segmentTitle(segment)}</span>
          <span class="t-hint">
            {[
              dayCompact(segmentStart(segment).toPlainDate()),
              `${segment.origin.name} to ${destinationOf(segment).name}`,
              km ? formatDistance(km) : null
            ]
              .filter((part) => part !== null)
              .join(' · ')}
          </span>
        </span>
      </button>
    {/each}
    {#if stays.length > 0}<SectionHeader label="Stays" />{/if}
    {#each stays as stay (stay.id)}
      {@const n = nights(stay)}
      <button type="button" class="panel expense-row" onclick={() => openSegment(stay.id)}>
        <span class="menu-text">
          <span class="t-body-small">{stay.propertyName}</span>
          <span class="t-hint"
            >{stay.origin.city.trim() || stay.origin.name} · {n === 1 ? '1 night' : `${n} nights`}</span
          >
        </span>
      </button>
    {/each}
    {#if total > 0}<p class="t-hint">{formatDistance(total)} in all, as the crow flies.</p>{/if}
  </div>
{/snippet}

{#if asList && !layout.wide}
  <section class="screen" aria-labelledby="map-list-title">
    <header class="screen-head">
      <button type="button" class="btn-icon" aria-label="Back to the map" onclick={() => (asList = false)}>
        <Icon name="chevronLeft" />
      </button>
      <h1 id="map-list-title" class="t-card-title">Where the trip goes</h1>
    </header>
    {@render list()}
  </section>
{:else}
  <section class="map-screen" class:with-panel={layout.wide} aria-label="Map of the trip">
    <WorldMap
      {places}
      {routes}
      {projection}
      description="Map of the trip: {routes.length} legs between {places.length} places. The list button above reads them out."
      onselect={openSegment}
    />
    <div class="map-top">
      <button type="button" class="btn-icon map-button" aria-label="Back" onclick={back}>
        <Icon name="chevronLeft" />
      </button>
      <span class="map-actions">
        <button type="button" class="btn-icon map-button" aria-label="Share the map" onclick={shareMap}>
          <Icon name="share" />
        </button>
        {#if !layout.wide}
          <button
            type="button"
            class="btn-icon map-button"
            aria-label="Show as a list"
            onclick={() => (asList = true)}
          >
            <Icon name="list" />
          </button>
        {/if}
      </span>
    </div>
    <div class="segmented map-projection" role="radiogroup" aria-label="Projection">
      <button
        type="button"
        role="radio"
        aria-checked={projection === 'FLAT'}
        onclick={() => (projection = 'FLAT')}>Chart</button
      >
      <button
        type="button"
        role="radio"
        aria-checked={projection === 'GLOBE'}
        onclick={() => (projection = 'GLOBE')}>Globe</button
      >
    </div>
    {#if layout.wide}
      <aside class="map-panel" aria-labelledby="map-panel-title">
        <h2 id="map-panel-title" class="t-card-title">Where the trip goes</h2>
        {@render list()}
      </aside>
    {/if}
  </section>
{/if}

<style>
  .map-actions {
    display: flex;
    gap: var(--space-2);
  }
  .map-screen {
    position: fixed;
    inset: 0;
    z-index: 5;
    background: var(--map-water);
  }
  .map-top {
    position: absolute;
    top: calc(var(--space-2) + env(safe-area-inset-top));
    left: var(--space-2);
    right: var(--space-2);
    display: flex;
    justify-content: space-between;
    pointer-events: none;
  }
  .map-button {
    pointer-events: auto;
    background: var(--modal-bg);
    border: 1px solid var(--border-faint);
  }
  .map-projection {
    position: absolute;
    left: 50%;
    bottom: calc(var(--space-4) + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    width: 180px;
    display: flex;
    background: var(--modal-bg);
  }
  .map-projection button {
    flex: 1;
  }
  /* Wide: the list stays beside the chart instead of being a screen of its own. */
  .map-screen.with-panel {
    --map-panel: 24rem;
  }
  .map-screen.with-panel :global(.world-map),
  .map-screen.with-panel .map-top {
    right: var(--map-panel);
  }
  .map-screen.with-panel .map-projection {
    left: calc((100% - var(--map-panel)) / 2);
  }
  .map-panel {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: var(--map-panel);
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: calc(var(--inset-top) + var(--space-6)) calc(var(--inset-right) + var(--space-5))
      calc(var(--inset-bottom) + var(--space-6)) var(--space-5);
    background: var(--sheet-bg);
    border-left: 1px solid var(--border-soft);
  }
</style>
