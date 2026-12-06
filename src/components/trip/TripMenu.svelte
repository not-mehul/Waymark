<script lang="ts">
  // What is done to a trip rather than read in it: sending it somewhere, its
  // other screens, how it behaves, and taking it off the shelf. One word each.
  import { settings } from '../../state/app';
  import { printItinerary, shareCalendar, shareTripFile } from '../../state/exports';
  import { ui, type TripView } from '../../state/ui.svelte';
  import type { IconName } from '../../util/icons';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import { useTrip, type TripSheet } from './context';

  const { model, open, close } = useTrip();
  const trip = $derived(model.dossier?.trip);
  const archived = $derived(trip?.archived === true);

  interface Tile {
    icon: IconName;
    title: string;
    label: string;
    act: () => void;
  }
  interface Row {
    icon: IconName;
    title: string;
    value?: string;
    danger?: boolean;
    act: () => void;
  }
  const opens = (sheet: TripSheet) => () => open(sheet);
  const exports = (act: () => unknown) => () => {
    close();
    void act();
  };
  const view = (v: TripView) => () => {
    close();
    ui.go({ name: 'trip', tripId: model.tripId, view: v });
  };

  const shareTiles: Tile[] = [
    { icon: 'share', title: 'Send', label: 'Send the trip', act: exports(() => shareTripFile(model)) },
    { icon: 'qr', title: 'Code', label: 'Show as a code', act: opens({ name: 'tripCode' }) },
    {
      icon: 'calendar',
      title: 'Calendar',
      label: 'Add to a calendar',
      act: exports(() => shareCalendar(model))
    },
    {
      icon: 'printer',
      title: 'Print',
      label: 'Print or save as PDF',
      act: exports(() => printItinerary(model))
    }
  ];
  const viewTiles: Tile[] = $derived([
    { icon: 'map', title: 'Map', label: 'Map', act: view('map') },
    { icon: 'chart', title: 'Numbers', label: 'Numbers', act: view('numbers') },
    { icon: 'fileText', title: 'Details', label: 'Details', act: view('notes') },
    ...(trip && trip.startEpochMillis <= model.now
      ? [{ icon: 'star' as const, title: 'Rate', label: 'Rate the trip', act: opens({ name: 'afterTrip' }) }]
      : [])
  ]);

  const settingsRows: Row[] = $derived([
    { icon: 'edit', title: 'Edit', act: opens({ name: 'edit' }) },
    {
      icon: 'globe',
      title: 'Online',
      value: settings.onlineExtras ? 'On' : 'Off',
      act: opens({ name: 'online' })
    },
    {
      icon: 'bell',
      title: 'Reminders',
      value: settings.reminders.anyOn ? 'On' : 'Off',
      act: opens({ name: 'reminders' })
    }
  ]);
  const tripRows: Row[] = $derived([
    {
      icon: 'archive',
      title: archived ? 'Unarchive' : 'Archive',
      act: () => {
        close();
        if (!archived) ui.go({ name: 'shelf' });
        void model.setArchived(!archived);
      }
    },
    // Last, and the only row in the danger colour. It goes at once, with Undo in the toast (style.md §8.12).
    {
      icon: 'trash',
      title: 'Delete',
      danger: true,
      act: () => {
        close();
        ui.go({ name: 'shelf' });
        void model.deleteTrip();
      }
    }
  ]);
</script>

{#snippet tiles(list: Tile[], label: string)}
  <ul class="menu-tiles" aria-label={label}>
    {#each list as tile (tile.title)}
      <li>
        <button type="button" class="menu-tile" aria-label={tile.label} onclick={tile.act}>
          <Icon name={tile.icon} />
          <span>{tile.title}</span>
        </button>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet rows(list: Row[])}
  <ul class="menu-list">
    {#each list as row (row.title)}
      <li>
        <button type="button" class="menu-row" class:is-danger={row.danger} onclick={row.act}>
          <Icon name={row.icon} />
          <span class="menu-row-text">{row.title}</span>
          {#if row.value}<span class="menu-row-value">{row.value}</span>{/if}
          <Icon name="chevronRight" />
        </button>
      </li>
    {/each}
  </ul>
{/snippet}

<ModalHead title={trip?.name ?? 'This trip'} />
<SectionHeader label="Share" />
{@render tiles(shareTiles, 'Share')}
<SectionHeader label="Open" />
{@render tiles(viewTiles, 'More of this trip')}
<SectionHeader label="Settings" />
{@render rows(settingsRows)}
{@render rows(tripRows)}
