<script lang="ts">
  // The command centre: one trip, four views of it. The header carries the
  // trip's name, its dates, and one control; everything else is in the menu.
  import { tripEndDate, tripStartDate } from '../../domain/model';
  import { dateRange } from '../../domain/time-text';
  import { TRIP_TABS } from '../../state/trip.svelte';
  import { ui } from '../../state/ui.svelte';
  import Fab from '../ui/Fab.svelte';
  import Icon from '../ui/Icon.svelte';
  import NoticeBanner from '../ui/NoticeBanner.svelte';
  import IconTabs from '../ui/IconTabs.svelte';
  import { useTrip } from './context';
  import CostsTab from './CostsTab.svelte';
  import IdeasTab from './IdeasTab.svelte';
  import PartyTab from './PartyTab.svelte';
  import Timeline from './Timeline.svelte';

  const { model, open } = useTrip();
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

<section class="screen" aria-labelledby="trip-title">
  <header class="screen-head">
    <button type="button" class="btn-icon" aria-label="Back to trips" onclick={() => ui.back()}>
      <Icon name="arrowLeft" />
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

  <IconTabs
    tabs={TRIP_TABS}
    value={model.tab}
    label="Views of this trip"
    onselect={(tab) => (model.tab = tab)}
  />

  <div role="tabpanel" id="trip-tab-panel" aria-labelledby={TRIP_TABS.find((t) => t.id === model.tab)?.domId}>
    {#key model.tab}<div class="tab-settle">
        {#if model.tab === 'TIMELINE'}
          <Timeline onopen={openSegment} />
        {:else if model.tab === 'IDEAS'}
          <IdeasTab />
        {:else if model.tab === 'PARTY'}
          <PartyTab />
        {:else}
          <CostsTab />
        {/if}
      </div>{/key}
  </div>

  {#if add}<Fab label={add.label} onclick={add.run} />{/if}
</section>

<style>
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
