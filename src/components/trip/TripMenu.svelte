<script lang="ts">
  // What is done to a trip rather than read in it, in three groups: sending
  // it somewhere, how it behaves, and taking it off the shelf. The trip's
  // other screens (Before you go, the map, the numbers, the notes) are on the
  // overview at the top of its timeline.
  import { settings } from '../../state/app';
  import { printItinerary, shareCalendar, shareMarkdown, shareTripFile } from '../../state/exports';
  import { ui } from '../../state/ui.svelte';
  import type { IconName } from '../../util/icons';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import { useTrip, type TripSheet } from './context';

  const { model, open, close } = useTrip();
  const archived = $derived(model.dossier?.trip.archived === true);

  interface Row {
    icon: IconName;
    title: string;
    detail: string;
    danger?: boolean;
    act: () => void;
  }
  const opens = (sheet: TripSheet) => () => open(sheet);

  const exports = (act: () => unknown) => () => {
    close();
    void act();
  };
  // Five ways out, as tiles: each is one tap and needs no explaining past its name.
  const shareTiles: { icon: IconName; title: string; label: string; act: () => void }[] = [
    {
      icon: 'share',
      title: 'Send',
      label: 'Send the trip to the party',
      act: exports(() => shareTripFile(model))
    },
    { icon: 'qr', title: 'Code', label: 'Show as a code to scan', act: opens({ name: 'tripCode' }) },
    {
      icon: 'calendar',
      title: 'Calendar',
      label: 'Add every booking to a calendar',
      act: exports(() => shareCalendar(model))
    },
    {
      icon: 'printer',
      title: 'Print',
      label: 'Print the itinerary, or save it as a PDF',
      act: exports(() => printItinerary(model))
    },
    {
      icon: 'fileText',
      title: 'Text',
      label: 'Export the trip as markdown text',
      act: exports(() => shareMarkdown(model))
    }
  ];

  const settingsRows: Row[] = $derived([
    {
      icon: 'edit',
      title: 'Edit this trip',
      detail: 'Name, destinations, first and last day',
      act: opens({ name: 'edit' })
    },
    {
      icon: 'globe',
      title: 'Online extras',
      detail: settings.onlineExtras
        ? 'On: weather and live exchange rates'
        : 'Off: Waymark makes no network request',
      act: opens({ name: 'online' })
    },
    {
      icon: 'bell',
      title: 'Reminders',
      detail: settings.reminders.summary(),
      act: opens({ name: 'reminders' })
    }
  ]);
  const tripRows: Row[] = $derived([
    {
      icon: 'copy',
      title: 'Go again',
      detail: 'A new trip with this party, list and ideas',
      act: opens({ name: 'copy' })
    },
    {
      icon: 'archive',
      title: archived ? 'Bring it back' : 'Put it away',
      detail: archived ? 'Back on the shelf with the others' : 'Off the shelf, kept whole, quiet',
      act: () => {
        close();
        if (!archived) ui.go({ name: 'shelf' });
        void model.setArchived(!archived);
      }
    },
    // Last, and the only row in the danger colour.
    {
      icon: 'trash',
      title: 'Delete this trip',
      detail: 'Everything on it goes with it',
      danger: true,
      act: opens({ name: 'delete' })
    }
  ]);
</script>

{#snippet rows(list: Row[])}
  <ul class="menu-list">
    {#each list as row (row.title)}
      <li>
        <button type="button" class="menu-item" class:danger={row.danger} onclick={row.act}>
          <Icon name={row.icon} />
          <span class="menu-text">
            <span class="t-body-small">{row.title}</span>
            <span class="t-hint">{row.detail}</span>
          </span>
          <Icon name="chevronRight" />
        </button>
      </li>
    {/each}
  </ul>
{/snippet}

<ModalHead title="This trip" />
<SectionHeader label="Share" />
<ul class="share-tiles">
  {#each shareTiles as tile (tile.title)}
    <li>
      <button type="button" class="share-tile" aria-label={tile.label} onclick={tile.act}>
        <Icon name={tile.icon} />
        <span>{tile.title}</span>
      </button>
    </li>
  {/each}
</ul>
<SectionHeader label="Settings" />
{@render rows(settingsRows)}
<SectionHeader label="Off the shelf" />
{@render rows(tripRows)}

<style>
  /* The trip menu's ways out: five tiles in a row, each a full touch target. */
  .share-tiles {
    display: grid;
    /* Five across on a phone; fewer, and wrapping, as the text grows. */
    grid-template-columns: repeat(auto-fit, minmax(3.5rem, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .share-tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: 72px;
    padding: var(--space-3) 2px;
    border: 1px solid var(--border-soft);
    border-radius: var(--corner-md);
    background: var(--chip-bg);
    color: var(--text-body);
    transition: background-color var(--spring-effects-fast-dur) var(--spring-effects-fast);
  }
  .share-tile:hover {
    background: var(--chip-bg-hover);
  }
  .share-tile:active {
    transform: scale(var(--press-scale));
  }
  .share-tile span {
    font-family: var(--font-sans);
    font-size: 0.75rem;
    line-height: 1.2;
    text-align: center;
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .share-tile :global(svg) {
    width: 20px;
    height: 20px;
    color: var(--accent-amber);
  }
</style>
