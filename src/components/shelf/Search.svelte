<script lang="ts">
  // Every trip at once: a place, a hotel, an airline, a confirmation code.
  import { searchTrips, type SearchHit } from '../../domain/search';
  import { zonedAt } from '../../domain/time';
  import { dayCompact } from '../../domain/time-text';
  import { trips } from '../../state/app';
  import { ui } from '../../state/ui.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';

  let query = $state('');
  const everything = trips.bundles();
  let hits = $state.raw<SearchHit[]>([]);
  $effect(() => {
    const q = query;
    const timer = setTimeout(() => void everything.then((all) => (hits = searchTrips(all, q))), 120);
    return () => clearTimeout(timer);
  });

  async function go(hit: SearchHit) {
    switch (hit.kind) {
      case 'TRAVELER': {
        const traveler = (await everything).flatMap((b) => b.travelers).find((t) => t.id === hit.itemId);
        if (traveler) ui.open({ name: 'traveler', traveler });
        return;
      }
      case 'IDEA':
      case 'EXPENSE':
        ui.close();
        ui.go({ name: 'trip', tripId: hit.tripId, tab: hit.kind === 'IDEA' ? 'IDEAS' : 'COSTS' });
        return;
      default:
        ui.close();
        ui.go({ name: 'trip', tripId: hit.tripId, segmentId: hit.segmentId ?? undefined });
    }
  }

  const ICON = {
    TRIP: 'compass',
    BOOKING: 'ticket',
    IDEA: 'lightbulb',
    EXPENSE: 'wallet',
    TRAVELER: 'users'
  } as const;

  function where(hit: SearchHit): string {
    const at = zonedAt(hit.atMillis, hit.zoneId);
    const when = `${dayCompact(at.toPlainDate())} ${at.year}`;
    switch (hit.kind) {
      case 'TRIP':
        return `Trip · ${when}`;
      case 'TRAVELER':
        return ['Traveler', hit.about].filter((s) => s).join(' · ');
      case 'BOOKING':
        return `${hit.tripName} · ${when}`;
      default:
        return `${hit.tripName} · ${hit.about}`;
    }
  }
</script>

<ModalHead eyebrow="Every trip" title="Find" />
<div class="field">
  <label class="t-field-label" for="find-query">A place, a booking, an idea, a cost or a person</label>
  <!-- svelte-ignore a11y_autofocus -->
  <input
    id="find-query"
    class="input"
    type="search"
    inputmode="search"
    enterkeyhint="search"
    autocomplete="off"
    placeholder="A place, flight, reference or name"
    autofocus
    bind:value={query}
  />
</div>
{#if query.trim().length >= 2}
  {#if hits.length === 0}
    <p class="t-hint">Nothing on any trip matches that.</p>
  {:else}
    <ul class="menu-list" aria-label="Results">
      {#each hits as hit (hit.kind + hit.tripId + (hit.itemId ?? ''))}
        <li>
          <button type="button" class="menu-item" onclick={() => go(hit)}>
            <Icon name={ICON[hit.kind]} />
            <span class="menu-text">
              <span class="t-body-small">{hit.title}</span>
              <span class="t-hint">{where(hit)}</span>
            </span>
            <Icon name="chevronRight" />
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{/if}
