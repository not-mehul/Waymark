<script lang="ts">
  // Going again: a new trip from this one, on new dates. The party, the
  // packing list (nothing ticked) and the ideas come with it, each a choice;
  // the bookings and the costs stay with the trip that happened.
  import { liveQuery } from 'dexie';
  import { tripEndDate, tripStartDate } from '../../domain/model';
  import {
    daysBetween,
    localTime,
    startOfDay,
    systemZone,
    todayIn,
    zonedOf,
    type LocalDate
  } from '../../domain/time';
  import { checklist, trips } from '../../state/app';
  import { plural } from '../../state/shelf';
  import { ui } from '../../state/ui.svelte';
  import DateField from '../ui/DateField.svelte';
  import Field from '../ui/Field.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import { useTrip } from './context';

  const { model, close } = useTrip();
  const trip = model.dossier!.trip;
  const length = daysBetween(tripStartDate(trip), tripEndDate(trip));
  // The same dates a year on, or a fortnight from today if that has passed too.
  const today = todayIn(systemZone());
  const nextYear = tripStartDate(trip).add({ years: 1 });
  const first = daysBetween(today, nextYear) > 0 ? nextYear : today.add({ weeks: 2 });

  let name = $state(`${trip.name} again`);
  let start = $state(first);
  let end = $state(first.add({ days: length }));
  let party = $state(true);
  let list = $state(true);
  let ideas = $state(true);
  let busy = $state(false);

  const lines = liveQuery(() => checklist.forTrip(trip.id));
  const days = $derived(daysBetween(start, end) + 1);

  function moveStart(picked: LocalDate) {
    const span = Math.max(0, daysBetween(start, end));
    start = picked;
    if (daysBetween(picked, end) < 0) end = picked.add({ days: span });
  }

  async function copy() {
    if (busy || name.trim() === '') return;
    busy = true;
    const zone = trip.homeZoneId;
    const id = await trips.copyTrip(trip.id, {
      name: name.trim(),
      startEpochMillis: startOfDay(start, zone).epochMilliseconds,
      endEpochMillis: zonedOf(end, localTime(23, 59), zone).epochMilliseconds,
      party,
      checklist: list,
      ideas
    });
    close();
    if (id) {
      ui.go({ name: 'trip', tripId: id });
      ui.notify(`${name.trim()} is on the shelf.`, 'success');
    }
  }

  const choices = $derived([
    {
      label: 'The party',
      detail: plural(model.party.length, 'traveler'),
      on: party,
      set: (v: boolean) => (party = v),
      shown: model.party.length > 0
    },
    {
      label: 'The packing list, nothing ticked',
      detail: plural($lines?.length ?? 0, 'line'),
      on: list,
      set: (v: boolean) => (list = v),
      shown: ($lines?.length ?? 0) > 0
    },
    {
      label: 'The ideas, all saved again',
      detail: plural(model.ideas.length, 'idea'),
      on: ideas,
      set: (v: boolean) => (ideas = v),
      shown: model.ideas.length > 0
    }
  ]);
</script>

<ModalHead eyebrow={days === 1 ? 'One day' : `${days} days`} title="Go again" />
<form
  class="modal-form"
  onsubmit={(ev) => {
    ev.preventDefault();
    void copy();
  }}
>
  <Field label="Name" id="copy-trip-name" bind:value={name} />
  <div class="field-row">
    <DateField label="First day" id="copy-trip-start" value={start} onchange={moveStart} />
    <DateField label="Last day" id="copy-trip-end" value={end} min={start} onchange={(d) => (end = d)} />
  </div>
  {#if choices.some((c) => c.shown)}
    <div class="field">
      <span class="t-field-label">Bring along</span>
      <ul class="check-list">
        {#each choices.filter((c) => c.shown) as choice (choice.label)}
          <li class="check-row">
            <button
              type="button"
              class="check-box"
              role="checkbox"
              aria-checked={choice.on}
              aria-label={choice.label}
              onclick={() => choice.set(!choice.on)}
            >
              {#if choice.on}<Icon name="check" />{/if}
            </button>
            <span class="check-text">
              <span class="t-body-small">{choice.label}</span>
              <span class="t-hint">· {choice.detail}</span>
            </span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
  <p class="t-hint">The bookings and the costs stay with this trip.</p>
  <div class="btn-row">
    <button type="button" class="btn btn-muted" onclick={close}>Cancel</button>
    <button type="submit" class="btn btn-primary" disabled={busy || name.trim() === ''}>
      <Icon name="copy" /> Copy
    </button>
  </div>
</form>
