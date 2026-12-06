<script lang="ts">
  // The editing half of a booking: every field, held in one form and written
  // back once, on Save. Cancel discards. Changing an airport or a place moves
  // the booking into that place's zone, with the clock times kept as typed.
  import {
    GROUND_MODES,
    groundModeLabel,
    displayName,
    initials,
    segmentEnd,
    segmentStart,
    type Segment,
    type Traveler
  } from '../../domain/model';
  import { durationBetween, zoneLabel } from '../../domain/time-text';
  import { MODE_ICON } from '../../util/segment-icon';
  import { applyForm, describeProblem, formOf } from '../../state/segment-form';
  import DateField from '../ui/DateField.svelte';
  import Field from '../ui/Field.svelte';
  import Icon from '../ui/Icon.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import TimeField from '../ui/TimeField.svelte';
  import { useTrip } from '../trip/context';
  import { keepDraft, ui } from '../../state/ui.svelte';

  interface Props {
    original: Segment;
    party: Traveler[];
    oncancel: () => void;
    onsaved: () => void;
    /** Opens the form again, for Undo after it was left with changes. */
    onreopen: () => void;
  }
  let { original, party, oncancel, onsaved, onreopen }: Props = $props();
  const { model } = useTrip();

  // Left with changes unsaved, they go with Undo, which comes back to the form on them (style.md §8.12).
  let saved = false;
  // svelte-ignore state_referenced_locally
  const blank = formOf(original, party);
  // svelte-ignore state_referenced_locally
  const where = { tripId: model.tripId, segmentId: original.id };
  const back: typeof blank | undefined = keepDraft<typeof blank>(`editSegment:${where.segmentId}`, blank, {
    // A copy, its lists copied too; the dates are Temporal values, which a snapshot would turn to text.
    read: (): typeof blank =>
      Object.fromEntries(
        Object.entries(form).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value])
      ) as typeof blank,
    saved: () => saved,
    reopen: () => {
      // Still on the booking: its screen opens the form again. Moved on: it is asked to, as it opens.
      if (ui.screen.name === 'trip' && ui.screen.segmentId === where.segmentId) onreopen();
      else {
        ui.reopenEdit = where.segmentId;
        ui.go({ name: 'trip', ...where });
      }
    }
  });
  let form = $state(back ?? blank);
  const outcome = $derived(applyForm(form, original, party));
  const edited = $derived('saved' in outcome ? outcome.saved : null);
  const problem = $derived('refused' in outcome ? describeProblem(outcome.refused) : null);
  const shown = $derived(edited ?? original);
  const onBoard = $derived(party.filter((t) => form.travelerIds.includes(t.id)));

  const KIND_HEADING = { FLIGHT: 'Flight', LODGING: 'Stay', GROUND: 'Getting there', EXPERIENCE: 'Booking' };
  const isStay = $derived(original.kind === 'LODGING');

  function toggle(travelerId: string) {
    form.travelerIds = form.travelerIds.includes(travelerId)
      ? form.travelerIds.filter((id) => id !== travelerId)
      : [...form.travelerIds, travelerId];
  }

  async function save() {
    if (!edited) return;
    saved = true;
    await model.saveSegment(edited);
    onsaved();
  }
</script>

<section class="screen" aria-labelledby="edit-title">
  <header class="screen-head">
    <button type="button" class="btn-icon" aria-label="Cancel" onclick={oncancel}
      ><Icon name="chevronLeft" /></button
    >
    <h1 class="t-card-title" id="edit-title">Edit booking</h1>
  </header>

  <form
    class="modal-form"
    onsubmit={(ev) => {
      ev.preventDefault();
      void save();
    }}
  >
    <SectionHeader label={KIND_HEADING[original.kind]} />
    {#if original.kind === 'FLIGHT'}
      <Field label="Number" id="edit-name" placeholder="e.g. BA286" mono bind:value={form.name} />
      <div class="field-row">
        <Field label="From" id="edit-from" placeholder="e.g. SFO" mono bind:value={form.where} />
        <Field label="To" id="edit-to" placeholder="e.g. LHR" mono bind:value={form.destination} />
      </div>
    {:else if original.kind === 'GROUND'}
      <Field label="Operator" id="edit-name" placeholder="e.g. Eurostar" bind:value={form.name} />
      <Field label="From" id="edit-from" placeholder="e.g. St Pancras, London" bind:value={form.where} />
      <Field label="To" id="edit-to" placeholder="e.g. Gare du Nord, Paris" bind:value={form.destination} />
    {:else}
      <Field
        label="Name"
        id="edit-name"
        placeholder={isStay ? 'e.g. The Hoxton' : 'e.g. Louvre, timed entry'}
        bind:value={form.name}
      />
      <Field
        label="Where"
        id="edit-where"
        placeholder="e.g. Paris"
        hint="A city, or a place in one — “Holborn, London”"
        bind:value={form.where}
      />
      <Field
        label="Address"
        id="edit-address"
        placeholder="e.g. 199-206 High Holborn"
        rows={2}
        bind:value={form.address}
      />
    {/if}

    <SectionHeader label={isStay ? 'Check in' : 'Starts'} />
    <div class="field-row">
      <DateField
        label="Date"
        id="edit-start-date"
        value={form.startDate}
        onchange={(d) => (form.startDate = d)}
      />
      <TimeField
        label={zoneLabel(segmentStart(shown))}
        id="edit-start-time"
        value={form.startTime}
        onchange={(t) => (form.startTime = t)}
      />
    </div>

    <SectionHeader label={isStay ? 'Check out' : 'Ends'} />
    <div class="field-row">
      <DateField label="Date" id="edit-end-date" value={form.endDate} onchange={(d) => (form.endDate = d)} />
      <TimeField
        label={zoneLabel(segmentEnd(shown))}
        id="edit-end-time"
        value={form.endTime}
        onchange={(t) => (form.endTime = t)}
      />
    </div>
    {#if edited}
      <p class="t-hint">
        {durationBetween(edited.startEpochMillis, edited.endEpochMillis)}{segmentEnd(edited)
          .toPlainDate()
          .equals(form.endDate)
          ? ''
          : ', ending the next day'}
      </p>
    {/if}

    {#if party.length > 1}
      <SectionHeader label="Who is on it" />
      <div class="chip-row wrap">
        {#each party as traveler (traveler.id)}
          <button
            type="button"
            class="chip with-mark"
            aria-pressed={form.travelerIds.includes(traveler.id)}
            onclick={() => toggle(traveler.id)}
          >
            <span class="party-mark tiny">{initials(traveler)}</span>{displayName(traveler)}
          </button>
        {/each}
      </div>
    {/if}

    {#if original.kind === 'FLIGHT'}
      <SectionHeader label="Detail" />
      <div class="field-row">
        <Field
          label="Terminal out"
          id="edit-dep-terminal"
          placeholder="e.g. I"
          mono
          bind:value={form.departureTerminal}
        />
        <Field label="Gate" id="edit-dep-gate" placeholder="e.g. A6" mono bind:value={form.departureGate} />
      </div>
      <div class="field-row">
        <Field
          label="Terminal in"
          id="edit-arr-terminal"
          placeholder="e.g. 5"
          mono
          bind:value={form.arrivalTerminal}
        />
        <Field label="Gate" id="edit-arr-gate" placeholder="e.g. B32" mono bind:value={form.arrivalGate} />
      </div>
      <div class="field-row">
        <Field label="Aircraft" id="edit-aircraft" placeholder="e.g. Boeing 777" bind:value={form.aircraft} />
        <Field label="Cabin" id="edit-cabin" placeholder="e.g. Economy" bind:value={form.cabin} />
      </div>
      <Field
        label="Operated by"
        id="edit-operated"
        placeholder="Only when another airline flies it"
        bind:value={form.operatedBy}
      />
    {:else if original.kind === 'LODGING'}
      <SectionHeader label="Detail" />
      <Field label="Room" id="edit-room" placeholder="e.g. Double, courtyard side" bind:value={form.room} />
      <Field
        label="Check-in"
        id="edit-checkin"
        placeholder="Key code in the confirmation email"
        rows={2}
        bind:value={form.checkInNote}
      />
    {:else if original.kind === 'GROUND'}
      <SectionHeader label="How" />
      <div class="mode-grid" role="group" aria-label="How">
        {#each GROUND_MODES as mode (mode)}
          <button
            type="button"
            class="chip with-mark"
            aria-pressed={form.mode === mode}
            onclick={() => (form.mode = mode)}
          >
            <Icon name={MODE_ICON[mode]} />
            {groundModeLabel(mode)}
          </button>
        {/each}
      </div>
      {#if form.mode === 'OTHER'}
        <Field label="Method" id="edit-method" placeholder="e.g. Tuk-tuk" bind:value={form.modeName} />
      {/if}
      <Field
        label="Pick-up"
        id="edit-pickup"
        placeholder="Driver waits at arrivals with a sign"
        rows={2}
        bind:value={form.pickup}
      />
    {:else}
      <SectionHeader label="Detail" />
      <Field
        label="Kind"
        id="edit-category"
        placeholder="e.g. Museum, dinner, tour"
        bind:value={form.category}
      />
      <Field
        label="Tips"
        id="edit-tips"
        placeholder="Go in by the Carrousel entrance"
        rows={2}
        bind:value={form.tips}
      />
    {/if}

    <SectionHeader label="Reference" />
    <div class="field-row">
      <Field
        label="Booked with"
        id="edit-booked-with"
        placeholder="e.g. Direct booking"
        bind:value={form.bookedWith}
      />
      <Field
        label={original.kind === 'FLIGHT' ? 'Record locator' : 'Confirmation'}
        id="edit-reference"
        placeholder="e.g. K7QH2P"
        mono
        bind:value={form.confirmationCode}
      />
    </div>

    <!-- Seat and ticket number are per person, and only for the people on it. -->
    {#if original.kind === 'FLIGHT'}
      {#each onBoard as traveler (traveler.id)}
        <div class="field-row per-person">
          <Field
            label="{displayName(traveler)} · e-ticket"
            id="edit-ticket-{traveler.id}"
            placeholder="13 digits"
            mono
            bind:value={() => form.tickets[traveler.id] ?? '', (v) => (form.tickets[traveler.id] = v)}
          />
          <Field
            label="Seat"
            id="edit-seat-{traveler.id}"
            placeholder="e.g. 21A"
            mono
            bind:value={
              () => form.seats[traveler.id] ?? '', (v) => (form.seats[traveler.id] = v.toUpperCase())
            }
          />
        </div>
      {/each}
    {/if}

    <SectionHeader label="Contact" />
    <div class="field-row">
      <Field
        label="Phone"
        id="edit-phone"
        placeholder="e.g. +44 20 7946 0000"
        inputmode="tel"
        bind:value={form.phone}
      />
      <Field
        label="Website"
        id="edit-website"
        placeholder="Where it is managed"
        inputmode="url"
        bind:value={form.website}
      />
    </div>

    <SectionHeader label="Price" />
    <div class="field-row price-row">
      <Field
        label="What it cost"
        id="edit-price"
        placeholder="As booked"
        mono
        inputmode="decimal"
        bind:value={form.price}
      />
      <Field
        label="Currency"
        id="edit-price-currency"
        placeholder="e.g. EUR"
        mono
        bind:value={() => form.priceCurrency, (v) => (form.priceCurrency = v.toUpperCase().slice(0, 3))}
      />
    </div>
    {#if form.cancelDate}
      <div class="field-row">
        <DateField
          label="Free cancellation until"
          id="edit-cancel-date"
          value={form.cancelDate}
          onchange={(d) => (form.cancelDate = d)}
        />
        <TimeField
          label={zoneLabel(segmentStart(shown))}
          id="edit-cancel-time"
          value={form.cancelTime}
          onchange={(t) => (form.cancelTime = t)}
        />
      </div>
      <button type="button" class="link-button accent cancel-off" onclick={() => (form.cancelDate = null)}
        >It can't be cancelled for free</button
      >
    {:else}
      <button
        type="button"
        class="link-button accent cancel-off"
        onclick={() => (form.cancelDate = form.startDate.subtract({ days: 1 }))}
        ><Icon name="plus" /> Free cancellation until a date</button
      >
    {/if}

    <Field
      label="Note"
      id="edit-note"
      placeholder="Anything worth remembering about this booking"
      rows={3}
      bind:value={form.note}
    />

    {#if problem}<p class="t-hint form-problem" role="alert">{problem}</p>{/if}

    <!-- Paired, Cancel first (style.md §8.1), and held at the bottom of the screen however long the form. -->
    <div class="btn-row form-foot">
      <button type="button" class="btn btn-muted" onclick={oncancel}>Cancel</button>
      <button type="submit" class="btn btn-primary" disabled={!edited}><Icon name="check" /> Save</button>
    </div>
  </form>
</section>

<style>
  /* The amount takes the room; a currency code is three letters. */
  .price-row > :global(:first-child) {
    flex: 2;
  }
  .cancel-off {
    align-self: flex-start;
    margin-left: calc(-1 * var(--space-3));
  }
</style>
