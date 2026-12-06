<script lang="ts">
  // The command centre: one trip, four views of it. The header carries the
  // trip's name, its dates, and one control; everything else is in the menu.
  import { IconTabs, axisStage, markStuck } from 'dusk-dawn';
  import { tripEndDate, tripStartDate } from '../../domain/model';
  import { dateRange } from '../../domain/time-text';
  import { TRIP_TABS } from '../../state/trip.svelte';
  import { ui } from '../../state/ui.svelte';
  import Fab from '../ui/Fab.svelte';
  import Icon from '../ui/Icon.svelte';
  import NoticeBanner from '../ui/NoticeBanner.svelte';
  import { useTrip } from './context';
  import CostsTab from './CostsTab.svelte';
  import IdeasTab from './IdeasTab.svelte';
  import PartyTab from './PartyTab.svelte';
  import Timeline from './Timeline.svelte';

  const { model, open } = useTrip();
  // The package's IconTabs, compact (style.md §8.5.2): each tab's icon is a snippet.
  const tabIcons = { TIMELINE: timelineIcon, IDEAS: ideasIcon, PARTY: partyIcon, COSTS: costsIcon };
  const tabs = TRIP_TABS.map((tab) => ({ ...tab, icon: tabIcons[tab.id] }));
  const tabIndex = $derived(
    Math.max(
      0,
      TRIP_TABS.findIndex((tab) => tab.id === model.tab)
    )
  );

  // A tab chosen while the bar is pinned starts at the top of its view, just under the bar.
  let tabsAnchor = $state<HTMLElement>();
  function choose(tab: (typeof TRIP_TABS)[number]['id']) {
    const stuck = document.querySelector('.trip-tabs')?.classList.contains('is-stuck');
    model.tab = tab;
    if (stuck) tabsAnchor?.scrollIntoView({ block: 'start' });
  }
  const trip = $derived(model.dossier?.trip);
  const openSegment = (segmentId: string) => ui.go({ name: 'trip', tripId: model.tripId, segmentId });

  // The add of whichever view is showing. An expense needs someone to have
  // paid it, so Costs has none until there is a party (its tab says so).
  const add = $derived.by(() => {
    switch (model.tab) {
      case 'TIMELINE':
        return { label: 'Add a plan', run: () => open({ name: 'addPlan' }) };
      case 'IDEAS':
        return { label: 'Add an idea', run: () => open({ name: 'addIdea' }) };
      case 'PARTY':
        return { label: 'Add traveler', run: () => open({ name: 'addTraveler' }) };
      default:
        return model.party.length > 0
          ? { label: 'Add an expense', run: () => open({ name: 'expense', expense: null }) }
          : null;
    }
  });
</script>

{#snippet timelineIcon()}<Icon name="route" />{/snippet}
{#snippet ideasIcon()}<Icon name="lightbulb" />{/snippet}
{#snippet partyIcon()}<Icon name="users" />{/snippet}
{#snippet costsIcon()}<Icon name="wallet" />{/snippet}

<section class="screen" aria-labelledby="trip-title">
  <header class="screen-head">
    <button type="button" class="btn-icon" aria-label="Back to trips" onclick={() => ui.back()}>
      <Icon name="chevronLeft" />
    </button>
    <div class="trip-head">
      <h1 class="t-card-title ellipsis" id="trip-title">{trip?.name ?? '…'}</h1>
      {#if trip}
        <span class="t-data-small">
          {dateRange(tripStartDate(trip), tripEndDate(trip))}{trip.archived ? ' · archived' : ''}
        </span>
      {/if}
    </div>
    <button type="button" class="btn-icon" aria-label="More" onclick={() => open({ name: 'menu' })}>
      <Icon name="menu" />
    </button>
  </header>

  {#if model.banner}
    {@const banner = model.banner}
    <NoticeBanner
      icon="bell"
      headline={banner.headline}
      detail={banner.detail}
      onclick={() => openSegment(banner.segmentId)}
      ondismiss={() => model.dismissBanner(banner.segmentId)}
    />
  {/if}

  <div class="trip-tabs-anchor" bind:this={tabsAnchor}></div>
  <!-- Pinned under the status bar as the trip scrolls, frosted once it is (style.md §8.5). -->
  <nav class="trip-tabs tab-bar-sticky" use:markStuck>
    <IconTabs {tabs} value={model.tab} label="Views of this trip" labels="selected" onselect={choose} />
  </nav>

  <!-- Each tab slides in from the side it is on (style.md §11.2); only the panel moves. -->
  <div class="trip-stage" use:axisStage={tabIndex}>
    <div
      role="tabpanel"
      id="trip-tab-panel"
      aria-labelledby={TRIP_TABS.find((t) => t.id === model.tab)?.domId}
    >
      {#if model.tab === 'TIMELINE'}
        <Timeline onopen={openSegment} />
      {:else if model.tab === 'IDEAS'}
        <IdeasTab />
      {:else if model.tab === 'PARTY'}
        <PartyTab />
      {:else}
        <CostsTab />
      {/if}
    </div>
  </div>

  {#if add}<Fab label={add.label} onclick={add.run} />{/if}
</section>

<style>
  /* Takes no room in the column: the screen's gap is not doubled around it. */
  .trip-tabs-anchor {
    margin-bottom: calc(-1 * var(--space-4));
  }
  .trip-head {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .trip-head .t-data-small {
    color: var(--text-dim);
  }
</style>
