<script lang="ts">
  // Bookings read out of an email — shared into Waymark, or pasted while
  // adding a flight — to be added to a trip in one go. Only the ones with
  // every detail found can be ticked; the rest are shown, so it is clear what
  // to add by hand.
  import { liveQuery } from 'dexie';
  import { compareDates, daysBetween } from '../../domain/time';
  import {
    nights,
    segmentEnd,
    segmentStart,
    segmentTitle,
    tripEndDate,
    tripStartDate
  } from '../../domain/model';
  import { clock, dateRange, day } from '../../domain/time-text';
  import {
    foundBookings,
    foundDate,
    isBookingComplete,
    type FoundBooking
  } from '../../share/booking-reading';
  import type { BookingReading, FoundFlight } from '../../share/booking-text';
  import { addedText, addSharedBookings } from '../../state/actions';
  import { trips } from '../../state/app';
  import { arrangeShelf, plural } from '../../state/shelf';
  import { ui } from '../../state/ui.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';

  let { reading, tripId }: { reading: BookingReading; tripId?: string } = $props();

  const everything = liveQuery(() => trips.trips());
  const choices = $derived.by(() => {
    if (!$everything) return [];
    const shelf = arrangeShelf($everything);
    return [...shelf.active, ...shelf.upcoming, ...shelf.past];
  });
  const found = $derived(foundBookings(reading));
  const allFlights = $derived(found.every((b) => b.kind === 'FLIGHT'));
  const noun = $derived(allFlights ? 'flight' : 'booking');

  // Every complete one is ticked to begin with.
  let unticked = $state<number[]>([]);
  const chosen = $derived(found.filter((b, i) => isBookingComplete(b) && !unticked.includes(i)));
  const completeCount = $derived(found.filter(isBookingComplete).length);
  const fillable = $derived(found.some((b) => b.kind === 'FLIGHT' && !isBookingComplete(b)));
  const firstDate = $derived(
    found
      .filter(isBookingComplete)
      .map(foundDate)
      .find((d) => d !== null) ?? null
  );

  function toggle(i: number) {
    unticked = unticked.includes(i) ? unticked.filter((n) => n !== i) : [...unticked, i];
  }

  // The trip it was pasted into; else the one the first booking falls in; else the first on the shelf.
  let picked = $state<string | null>(null);
  const target = $derived(
    picked ??
      tripId ??
      choices.find(
        (t) =>
          firstDate !== null &&
          compareDates(tripStartDate(t), firstDate) <= 0 &&
          compareDates(firstDate, tripEndDate(t)) <= 0
      )?.id ??
      choices[0]?.id ??
      null
  );
  let busy = $state(false);

  async function add() {
    if (!target || busy || chosen.length === 0) return;
    busy = true;
    const result = await addSharedBookings(reading, chosen, target);
    ui.notify(addedText(result, noun), result.saved > 0 ? 'success' : 'info');
  }

  /** A flight with something missing, opened in Add flight on the chosen trip with what was found. */
  function fillIn(f: FoundFlight) {
    if (!target) return;
    ui.close();
    ui.go({
      name: 'trip',
      tripId: target,
      adding: 'flight',
      draft: {
        designator: f.designator,
        date: f.date,
        origin: f.origin,
        destination: f.destination,
        departs: f.departs,
        arrives: f.arrives,
        confirmationCode: reading.reference,
        cabin: f.cabin,
        seat: f.seat
      }
    });
  }

  function title(b: FoundBooking): string {
    switch (b.kind) {
      case 'FLIGHT':
        return `${b.found.designator}${b.found.origin && b.found.destination ? ` · ${b.found.origin} → ${b.found.destination}` : ''}`;
      case 'LODGING':
        return b.found.name ?? 'A stay';
      case 'GROUND':
        return `${b.found.service}${b.found.from && b.found.to ? ` · ${b.found.from} → ${b.found.to}` : ''}`;
      case 'READY':
        return segmentTitle(b.segment);
    }
  }

  function detail(b: FoundBooking): string {
    if (!isBookingComplete(b)) return 'Not everything was found; add this one by hand.';
    switch (b.kind) {
      case 'FLIGHT':
      case 'GROUND': {
        const extra =
          b.kind === 'FLIGHT'
            ? [b.found.cabin, b.found.seat ? `seat ${b.found.seat}` : null]
            : [b.found.place];
        return [`${day(b.found.date!)}, ${clock(b.found.departs!)} → ${clock(b.found.arrives!)}`, ...extra]
          .filter((s) => s)
          .join(' · ');
      }
      case 'LODGING':
        return `${dateRange(b.found.checkIn!, b.found.checkOut!)} · ${plural(daysBetween(b.found.checkIn!, b.found.checkOut!), 'night')}`;
      case 'READY': {
        const start = segmentStart(b.segment);
        const end = segmentEnd(b.segment);
        return b.segment.kind === 'LODGING'
          ? `${dateRange(start.toPlainDate(), end.toPlainDate())} · ${plural(nights(b.segment), 'night')}`
          : `${day(start.toPlainDate())}, ${clock(start)} → ${clock(end)}`;
      }
    }
  }
</script>

<ModalHead
  eyebrow={tripId ? 'From the clipboard' : 'Shared with Waymark'}
  title={plural(found.length, noun)}
/>
<ul class="check-list" aria-label="Found">
  {#each found as booking, i (i)}
    {@const complete = isBookingComplete(booking)}
    <li class="check-row">
      {#if complete}
        <button
          type="button"
          class="check-box"
          role="checkbox"
          aria-checked={!unticked.includes(i)}
          aria-label="Add {title(booking)}"
          onclick={() => toggle(i)}
        >
          {#if !unticked.includes(i)}<Icon name="check" />{/if}
        </button>
      {:else}
        <span class="found-icon" aria-hidden="true"><Icon name="alert" /></span>
      {/if}
      <span class="check-text found-text">
        <span class="t-data">{title(booking)}</span>
        <span class="t-hint">{detail(booking)}</span>
      </span>
      {#if !complete && booking.kind === 'FLIGHT' && target}
        <button type="button" class="btn btn-muted" onclick={() => fillIn(booking.found)}>Fill in</button>
      {/if}
    </li>
  {/each}
</ul>

{#if choices.length > 0 && (completeCount > 0 || fillable) && (!tripId || choices.length > 1)}
  <div class="field">
    <span class="t-field-label">Add to</span>
    <div class="chip-row wrap" role="group" aria-label="Add to">
      {#each choices as trip (trip.id)}
        <button
          type="button"
          class="chip"
          aria-pressed={target === trip.id}
          onclick={() => (picked = trip.id)}
        >
          {trip.name}
          <span class="t-hint">· {dateRange(tripStartDate(trip), tripEndDate(trip))}</span>
        </button>
      {/each}
    </div>
  </div>
{/if}
{#if completeCount > 0 && choices.length > 0}
  <div class="btn-row">
    <button type="button" class="btn btn-muted" onclick={() => ui.close()}>Cancel</button>
    <button
      type="button"
      class="btn btn-primary"
      disabled={!target || busy || chosen.length === 0}
      onclick={add}
    >
      <Icon name="plus" />
      Add {plural(chosen.length, noun)}
    </button>
  </div>
{:else}
  <p class="t-hint">
    {completeCount === 0
      ? `${found.length === 1 ? 'This does not have' : 'None of these has'} every detail Waymark needs. ${choices.length > 0 && fillable ? 'Fill in a flight to finish it, or add' : 'Add'} ${found.length === 1 ? 'it' : 'them'} by hand from a trip.`
      : 'Make a trip first, then share the email again.'}
  </p>
  <button type="button" class="btn btn-muted btn-block" onclick={() => ui.close()}>Close</button>
{/if}

<style>
  /* The dates beside a trip's name read in the chip's own colour, pressed or not. */
  .chip .t-hint {
    color: inherit;
  }
  .found-text {
    display: grid;
    gap: 2px;
    padding: var(--space-2) 0;
  }
  .found-icon {
    display: grid;
    width: 44px;
    height: 44px;
    flex: none;
    place-items: center;
    color: var(--text-dim);
  }
</style>
