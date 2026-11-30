<script lang="ts">
  // A typed place stays as typed, on the clock of wherever the trip is that
  // day, unless one of the places it could be is picked from the list under it.
  // A place left as typed can have its clock set by hand.
  import { Select } from 'dusk-dawn';
  import { distinctLabels, placeCandidates, type ResolvedPlace } from '../../catalog/places';
  import { place, samePlace, type Place } from '../../domain/model';
  import { zoneTitle } from '../../domain/time-text';
  import type { PlanContext } from '../../state/plan';
  import Icon from '../ui/Icon.svelte';

  interface Props {
    text: string;
    context: PlanContext;
    chosen: Place | null;
    onchoose: (place: Place | null) => void;
    /** What the field is, for the list's accessible name: "From", "Where". */
    label: string;
  }

  let { text, context, chosen, onchoose, label }: Props = $props();

  // A beat after typing stops: the gazetteer is a third of a million places.
  let found = $state.raw<ResolvedPlace[]>([]);
  $effect(() => {
    const typed = text.trim();
    const { near, zoneId } = context;
    if (typed === '') {
      found = [];
      return;
    }
    const timer = setTimeout(
      () => (found = placeCandidates(typed, near, zoneId).filter((r) => r.match !== 'TYPED')),
      250
    );
    return () => clearTimeout(timer);
  });

  // Two readings that would read the same ("Kyoto, Japan" the city and the
  // prefecture) say which is which.
  const labels = $derived(distinctLabels(found));
  const picked = $derived(chosen ? found.findIndex((r) => samePlace(r.place, chosen)) : -1);
  const value = $derived(picked >= 0 ? String(picked) : 'typed');
  const zone = $derived(chosen?.timeZoneId ?? context.zoneId);
  let pickingZone = $state(false);

  const zones = (() => {
    try {
      return Intl.supportedValuesOf('timeZone').filter((z) => z.includes('/') && !z.startsWith('Etc/'));
    } catch {
      return [];
    }
  })();
</script>

{#if text.trim() !== '' && (found.length > 0 || zones.length > 0)}
  <div class="place-reading">
    {#if found.length > 0}
      <Select
        label="{label}: place"
        {value}
        options={[
          { value: 'typed', label: 'As typed' },
          ...found.map((_, i) => ({ value: String(i), label: labels[i] ?? '' }))
        ]}
        onchange={(v) => onchoose(v === 'typed' ? null : (found[Number(v)]?.place ?? null))}
      />
    {/if}
    {#if value === 'typed'}
      {#if pickingZone && zones.length > 0}
        <Select
          label="{label}: clock"
          value={zone}
          options={zones.map((z) => ({ value: z, label: zoneTitle(z) }))}
          onchange={(timeZoneId) => {
            onchoose(place({ name: text.trim(), timeZoneId }));
            pickingZone = false;
          }}
        />
      {:else}
        <button
          type="button"
          class="link-button clock"
          aria-label="{label}: set its clock"
          onclick={() => (pickingZone = true)}
        >
          <Icon name="clock" />
          <span class="t-hint">{zoneTitle(zone)}</span>
        </button>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .place-reading {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-top: calc(-1 * var(--space-2));
  }
  .clock {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    align-self: flex-start;
    margin-left: calc(-1 * var(--space-3));
  }
</style>
