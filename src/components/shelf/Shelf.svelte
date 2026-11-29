<script lang="ts">
  import { liveQuery } from 'dexie';
  import { APP_VERSION, trips } from '../../state/app';
  import { loadExample } from '../../state/actions';
  import { arrangeShelf } from '../../state/shelf';
  import { segmentStart, segmentTitle } from '../../domain/model';
  import { systemZone, todayIn } from '../../domain/time';
  import { clock, day, dayCompact, relative } from '../../domain/time-text';
  import { ui } from '../../state/ui.svelte';
  import Fab from '../ui/Fab.svelte';
  import Icon from '../ui/Icon.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import Waiting from '../ui/Waiting.svelte';
  import { konami, play, secretTaps } from 'dusk-dawn';
  import { flyBy, hatch } from '../../util/delight';
  import TripCard from './TripCard.svelte';

  const everything = liveQuery(() => trips.trips());
  let showArchived = $state(false);

  const now = Date.now();
  const today = day(todayIn(systemZone(), now));
  // The one booking that comes next, whichever trip it is on: what the widget shows.
  const upNext = liveQuery(() => trips.nextAcrossTrips(Date.now(), 1));
  const next = $derived($upNext?.[0] ?? null);
  const shelf = $derived($everything ? arrangeShelf($everything, now) : null);
  // Headings appear only where there is more than one group to tell apart.
  const grouped = $derived(
    shelf !== null && shelf.active.length > 0 && (shelf.upcoming.length > 0 || shelf.past.length > 0)
  );
  const open = (tripId: string) => ui.go({ name: 'trip', tripId });

  // Easter eggs (style.md §11.3). The Konami code clears a paper plane for
  // take-off; seven taps on the title find where you are.
  let title = $state<HTMLElement>();
  $effect(() =>
    konami(() => {
      void flyBy();
      hatch('konami', 'Cleared for take-off.');
    })
  );
  function youAreHere() {
    play(title, 'spin-once');
    hatch('title', 'You are here. Probably.');
  }
  /** "In 6d 6h", cased like the trip card's "In 6 days" below it. */
  const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
</script>

<section class="screen shelf" aria-labelledby="shelf-title">
  <header class="masthead">
    <div>
      <span class="t-section-label shelf-eyebrow">{today}</span>
      <h1
        class="t-page-title title-word"
        id="shelf-title"
        bind:this={title}
        use:secretTaps={{ count: 7, onunlock: youAreHere }}
      >
        Waymark
      </h1>
      <p class="t-tagline">Your whole trip, offline.</p>
    </div>
    <div class="masthead-controls">
      <button
        type="button"
        class="btn-icon"
        aria-label="Find a booking"
        onclick={() => ui.open({ name: 'search' })}
      >
        <Icon name="search" />
      </button>
      <button
        type="button"
        class="btn-icon"
        aria-label="Every trip"
        onclick={() => ui.open({ name: 'shelfMenu' })}
      >
        <Icon name="menu" />
      </button>
    </div>
  </header>

  {#if next}
    {@const [nextTrip, segment] = next}
    {@const start = segmentStart(segment)}
    {@const under = segment.startEpochMillis <= now}
    <button
      type="button"
      class="up-next"
      onclick={() => ui.go({ name: 'trip', tripId: nextTrip.id, segmentId: segment.id })}
    >
      <span class="t-field-label">{under ? 'Under way' : 'Up next'} · {nextTrip.name}</span>
      <span class="up-next-row">
        <span class="t-body ellipsis">{segmentTitle(segment)}</span>
        <span class="t-data-small accent up-next-when">
          {sentence(
            under ? `ends ${relative(segment.endEpochMillis, now)}` : relative(segment.startEpochMillis, now)
          )}
        </span>
      </span>
      <span class="t-data-small dim">{dayCompact(start.toPlainDate())} · {clock(start)} local</span>
    </button>
  {/if}

  {#if shelf}
    {#if shelf.active.length > 0}
      {#if grouped}<SectionHeader label="Under way" />{/if}
      <div class="trip-grid">
        {#each shelf.active as trip (trip.id)}
          <TripCard {trip} {now} onclick={() => open(trip.id)} />
        {/each}
      </div>
    {/if}

    {#if shelf.upcoming.length === 0 && shelf.active.length === 0}
      <!-- Only on a genuinely empty shelf is the example offered: somebody who
           has just deleted their last trip does not want somebody else's back. -->
      {#if $everything?.length === 0}
        <div class="empty-state">
          <Icon name="compass" />
          <p class="empty-title">No trips yet</p>
          <p class="empty-text">
            Every flight, stay and transfer for a trip, on one timeline that works offline. Start one with +,
            or look round the worked example first.
          </p>
          <button type="button" class="btn btn-secondary" onclick={loadExample}
            >Load the worked example</button
          >
        </div>
      {:else}
        <p class="t-hint empty-line">Nothing planned yet.</p>
      {/if}
    {:else}
      {#if grouped && shelf.upcoming.length > 0}<SectionHeader label="Ahead" />{/if}
      <div class="trip-grid">
        {#each shelf.upcoming as trip (trip.id)}
          <TripCard {trip} {now} onclick={() => open(trip.id)} />
        {/each}
      </div>
    {/if}

    {#if shelf.past.length > 0}
      <SectionHeader label="Behind" />
      <div class="trip-grid">
        {#each shelf.past as trip (trip.id)}
          <TripCard {trip} {now} dimmed onclick={() => open(trip.id)} />
        {/each}
      </div>
    {/if}

    <!-- Put-away trips stay out of sight until asked for: kept, not shelved. -->
    {#if shelf.archived.length > 0}
      <button type="button" class="link-button" onclick={() => (showArchived = !showArchived)}>
        {showArchived ? 'Hide what is put away' : `Put away (${shelf.archived.length})`}
      </button>
      {#if showArchived}
        <div class="trip-grid">
          {#each shelf.archived as trip (trip.id)}
            <TripCard {trip} {now} dimmed onclick={() => open(trip.id)} />
          {/each}
        </div>
      {/if}
    {/if}
  {:else}
    <Waiting label="Reading the shelf" />
  {/if}

  <button type="button" class="version-line t-data-small" onclick={() => ui.open({ name: 'about' })}>
    Waymark {APP_VERSION} · offline
  </button>
  <Fab label="New trip" onclick={() => ui.open({ name: 'newTrip' })} />
</section>

<style>
  /* The shelf: trips in a grid, Up next across the top. */
  .trip-grid {
    display: grid;
    gap: var(--space-4);
  }
  .masthead {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-3);
    padding-bottom: var(--space-3);
  }
  .masthead-controls {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .version-line {
    align-self: center;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius);
  }
  .version-line:hover {
    background: var(--hover-bg);
  }
  .shelf-eyebrow {
    display: block;
    margin-bottom: var(--space-2);
  }
  .up-next {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    text-align: left;
    padding: var(--space-3) var(--space-4) var(--space-3) calc(var(--space-4) + 4px);
    border-radius: var(--radius);
    /* A panel, not an amber tint: the inset bar carries the accent, and amber
     under dim or amber text costs Dawn its 4.5:1. */
    background: var(--panel-bg);
    transition: background var(--dur-hover) var(--ease-standard);
  }
  /* The accent as an inset bar, so it follows the card's rounded corner
   instead of squaring off one side of it. */
  .up-next::before {
    content: '';
    position: absolute;
    left: 6px;
    top: var(--space-3);
    bottom: var(--space-3);
    width: 3px;
    border-radius: var(--corner-full);
    background: var(--accent-amber);
  }
  .up-next:hover,
  .up-next:active {
    background: var(--hover-bg);
  }
  .up-next .t-field-label {
    margin: 0;
  }
  .up-next-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-3);
    color: var(--text-heading);
  }
  .up-next-when {
    flex-shrink: 0;
  }
  .version-line {
    color: var(--text-dim);
  }
  /* The title that spins when you find where you are (an easter egg). */
  .title-word {
    width: fit-content;
  }
  .masthead > :first-child {
    flex: 1 1 12rem;
    min-width: 0;
  }
</style>
