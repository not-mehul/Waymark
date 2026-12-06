<script lang="ts">
  // A flight, typed in. Nothing fills itself in from a schedule; what the app
  // contributes is what an airport code already implies, coordinates and a
  // zone, which is enough to work out that a 22:20 departure lands the next
  // afternoon. Or it starts from a boarding pass: the barcode in a screenshot
  // or a photo carries everything but the clock times.
  import { findAirport, searchAirports, type Airport } from '../../catalog/airports';
  import { DAY_OFFSETS, legDayOffset, legMinutes } from '../../domain/leg-times';
  import { displayName, initials } from '../../domain/model';
  import { systemZone, todayIn } from '../../domain/time';
  import { dayOffsetSuffix, duration } from '../../domain/time-text';
  import { foundCount, readBookingText } from '../../share/booking-text';
  import { LoadingIndicator } from 'dusk-dawn';
  import { callNative } from '../../platform/native';
  import { looksLikePicture, readCode } from '../../share/read-code';
  import { readIncomingBytes } from '../../share/incoming-file';
  import { showFileReading } from '../../state/actions';
  import { keepFile } from '../../state/documents';
  import {
    canSave,
    defaultFlightDate,
    entryLeg,
    flightOf,
    fromBoardingPass,
    newFlightEntry,
    prefill,
    stationHint,
    timeProblem,
    type FlightDraft,
    type FlightEntry
  } from '../../state/add-flight';
  import { keepDraft, ui } from '../../state/ui.svelte';
  import DateField from '../ui/DateField.svelte';
  import Field from '../ui/Field.svelte';
  import Icon from '../ui/Icon.svelte';
  import NoticeBanner from '../ui/NoticeBanner.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import TimeField from '../ui/TimeField.svelte';
  import { useTrip } from '../trip/context';

  let { draft }: { draft?: FlightDraft } = $props();
  const { model } = useTrip();
  const party = model.party;
  const today = todayIn(systemZone());

  const started = newFlightEntry(
    model.dossier ? defaultFlightDate(model.dossier.trip, today) : today,
    party.map((t) => t.id)
  );
  // Left half-filled, the flight goes with Undo, which comes back to it (style.md §8.12).
  // Handed on to the list of bookings, or saved, it is not a draft.
  let handedOn = false;
  // svelte-ignore state_referenced_locally
  const blank = draft ? prefill(started, draft) : started;
  const back: typeof blank | undefined = keepDraft<typeof blank>(`addFlight:${model.tripId}`, blank, {
    read: (): typeof blank => entry,
    saved: () => handedOn,
    reopen: () => ui.go({ name: 'trip', tripId: model.tripId, adding: 'flight' })
  });
  let entry = $state.raw<FlightEntry>(back ?? blank);
  const set = (changes: Partial<FlightEntry>) => (entry = { ...entry, ...changes });

  let showDetail = $state(false);
  // svelte-ignore state_referenced_locally
  let notice = $state<string | null>(draft ? 'Filled in. Check it.' : null);
  // Three ways in: a pass, pasted text, or by hand. A reading lands on the form.
  type Way = 'pass' | 'paste' | 'manual';
  const WAYS: { way: Way; title: string; icon: 'scan' | 'paste' | 'edit' }[] = [
    { way: 'pass', title: 'Boarding pass', icon: 'scan' },
    { way: 'paste', title: 'Paste', icon: 'paste' },
    { way: 'manual', title: 'Manual', icon: 'edit' }
  ];
  // svelte-ignore state_referenced_locally
  let way = $state<Way>(draft || back ? 'manual' : 'pass');
  let pasted = $state('');
  let saving = $state(false);

  const leg = $derived(entryLeg(entry));
  const problem = $derived(timeProblem(entry));
  const ready = $derived(canSave(entry) && !saving);
  const onBoard = $derived(party.filter((t) => entry.selectedTravelers.includes(t.id)));

  // Station suggestions a beat after typing stops: the directory is nine
  // thousand rows. Once the code resolves exactly there is nothing to suggest.
  function suggestionsFor(text: string): Airport[] {
    const typed = text.trim();
    if (typed.length < 2 || (typed.length === 3 && findAirport(typed))) return [];
    return searchAirports(typed, 4);
  }
  let originSuggestions = $state.raw<Airport[]>([]);
  let destinationSuggestions = $state.raw<Airport[]>([]);
  $effect(() => {
    const text = entry.origin;
    const timer = setTimeout(() => (originSuggestions = suggestionsFor(text)), 150);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    const text = entry.destination;
    const timer = setTimeout(() => (destinationSuggestions = suggestionsFor(text)), 150);
    return () => clearTimeout(timer);
  });

  /** The clipboard, read by the shell: a WebView's own clipboard API never asks, it just fails. */
  async function fromClipboard() {
    way = 'paste';
    const text = await callNative<string | null>('readClipboard').catch(() => null);
    if (text && text.trim() !== '') {
      pasted = text;
      readPasted(text);
    }
  }

  function readPasted(text: string) {
    const reading = readBookingText(text);
    const found = reading.flights[0];
    // More than one flight, or a hotel or a train with it: the list to tick, for this trip.
    if (foundCount(reading) > 1 || (!found && foundCount(reading) > 0)) {
      handedOn = true;
      ui.back();
      ui.open({ name: 'sharedBookings', reading, tripId: model.tripId });
      return;
    }
    if (!found) {
      notice = 'No flight found.';
      return;
    }
    entry = prefill(entry, {
      designator: found.designator,
      date: found.date,
      origin: found.origin,
      destination: found.destination,
      departs: found.departs,
      arrives: found.arrives,
      confirmationCode: reading.reference,
      cabin: found.cabin,
      seat: found.seat
    });
    notice = 'Filled in. Check it.';
    way = 'manual';
  }

  // A picture, not the camera: no permission to ask for, and a screenshot of
  // a mobile pass is the common case.
  let picker = $state<HTMLInputElement | null>(null);
  let reading = $state(false);
  // The pass itself is kept with the flight when it is saved, to show at the gate.
  let pass = $state.raw<{ file: File; code: string } | null>(null);
  async function readPass(file: File | undefined) {
    if (!file) return;
    reading = true;
    try {
      // The picker's type can be empty: the bytes say whether it is a picture.
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      if (!file.type.startsWith('image/') && !looksLikePicture(head)) {
        await readPassFile(file);
        return;
      }
      await readPassPicture(file);
    } finally {
      reading = false;
    }
  }

  async function readPassPicture(file: File) {
    const code = await readCode(file);
    const read = code.kind === 'read' ? fromBoardingPass(entry, code.text, today) : null;
    if (!read) {
      notice = code.kind === 'read' ? 'A code, but not a boarding pass.' : 'No pass code found.';
      return;
    }
    entry = read.entry;
    notice = read.notice;
    pass = { file, code: code.kind === 'read' ? code.text : '' };
    way = 'manual';
  }

  /** A wallet pass or a calendar file: one flight fills the form, more go to the list to tick. */
  async function readPassFile(file: File) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const read = readIncomingBytes(bytes, model.dossier?.trip.homeZoneId ?? systemZone(), today);
    if (read.kind !== 'bookings') {
      notice =
        read.kind === 'problem'
          ? `${read.title}. ${read.detail}`
          : 'That is a trip, not a pass. Open it from the shelf’s menu.';
      return;
    }
    const only = read.reading.flights[0];
    if (foundCount(read.reading) === 1 && only) {
      entry = prefill(entry, { ...only, confirmationCode: read.reading.reference });
      notice = only.departs && only.arrives ? 'Filled in. Check it.' : 'Filled in. Add the times.';
      way = 'manual';
      return;
    }
    handedOn = true;
    ui.back();
    await showFileReading(read, model.tripId);
  }

  function toggle(id: string) {
    set({
      selectedTravelers: entry.selectedTravelers.includes(id)
        ? entry.selectedTravelers.filter((t) => t !== id)
        : [...entry.selectedTravelers, id]
    });
  }

  /** Tapping the inferred day again hands the choice back to the inference. */
  function setDayOffset(days: number) {
    set({ arrivalDayOffset: entry.arrivalDayOffset === days ? null : days });
  }

  async function save() {
    const flight = flightOf(
      entry,
      model.tripId,
      party.map((t) => t.id)
    );
    if (!flight || saving) return;
    saving = true;
    handedOn = true;
    await model.saveSegment(flight);
    if (pass) {
      await keepFile(pass.file, model.tripId, flight.id, pass.code || null).catch((err: unknown) =>
        console.warn('Keeping the boarding pass', err)
      );
    }
    ui.back();
    ui.spotlight(`.tl-card[data-segment="${CSS.escape(flight.id)}"]`);
  }
</script>

{#snippet station(
  label: string,
  id: string,
  placeholder: string,
  value: string,
  onset: (code: string) => void
)}
  {@const resolved = findAirport(value)}
  <Field
    {label}
    {id}
    {placeholder}
    mono
    hint={resolved ? stationHint(resolved) : undefined}
    bind:value={() => value, (v) => onset(v.toUpperCase())}
  />
{/snippet}

<!-- Under the pair, full width: suggestions are wider than half a phone. -->
{#snippet stationHelp(label: string, value: string, suggestions: Airport[], onset: (code: string) => void)}
  {#if suggestions.length > 0}
    <div class="chip-row" role="group" aria-label="{label}: stations">
      {#each suggestions as airport (airport.code)}
        <button type="button" class="chip" aria-pressed="false" onclick={() => onset(airport.code)}>
          {airport.code} · {airport.city}
        </button>
      {/each}
    </div>
  {:else if value.trim().length >= 3 && !findAirport(value)}
    <p class="t-hint">No station called “{value}” in the bundled list.</p>
  {/if}
{/snippet}

<section class="screen" aria-labelledby="add-flight-title">
  <header class="screen-head">
    <button type="button" class="btn-icon" aria-label="Back" onclick={() => ui.back()}>
      <Icon name="chevronLeft" />
    </button>
    <h1 class="t-card-title" id="add-flight-title">Add flight</h1>
  </header>

  <div class="way-tabs" role="tablist" aria-label="Add by">
    {#each WAYS as option (option.way)}
      <button
        type="button"
        role="tab"
        class="way-tab"
        aria-selected={way === option.way}
        onclick={() => (option.way === 'paste' ? void fromClipboard() : (way = option.way))}
      >
        <Icon name={option.icon} />
        <span>{option.title}</span>
      </button>
    {/each}
  </div>
  <input
    bind:this={picker}
    type="file"
    accept="image/*,.pkpass,application/vnd.apple.pkpass,.ics,text/calendar"
    hidden
    onchange={(ev) => {
      const input = ev.currentTarget;
      void readPass(input.files?.[0]);
      input.value = '';
    }}
  />
  {#if notice}
    <NoticeBanner headline={notice} ondismiss={() => (notice = null)} />
  {/if}

  {#if way === 'pass'}
    <button
      type="button"
      class="pass-drop"
      disabled={reading}
      aria-busy={reading}
      onclick={() => picker?.click()}
    >
      {#if reading}
        <LoadingIndicator label="Scanning" />
        <span>Scanning…</span>
      {:else}
        <Icon name="scan" />
        <span>Choose a picture</span>
        <span class="t-hint">QR, Aztec, PDF417</span>
      {/if}
    </button>
  {:else if way === 'paste'}
    <Field
      label="Text"
      id="flight-paste"
      placeholder="Booking email or flight details"
      rows={6}
      bind:value={pasted}
    />
    <button
      type="button"
      class="btn btn-primary btn-block"
      disabled={pasted.trim() === ''}
      onclick={() => readPasted(pasted)}
    >
      <Icon name="check" /> Read
    </button>
  {:else}
    <form
      class="modal-form"
      onsubmit={(ev) => {
        ev.preventDefault();
        void save();
      }}
    >
      <div class="field-row">
        <Field
          label="Flight"
          id="flight-designator"
          placeholder="Number, e.g. BA286"
          mono
          bind:value={() => entry.designator, (v) => set({ designator: v.toUpperCase() })}
        />
        <DateField label="Date" id="flight-date" value={entry.date} onchange={(d) => set({ date: d })} />
      </div>
      <div class="station-pair">
        {@render station('From', 'flight-from', 'e.g. SFO', entry.origin, (v) => set({ origin: v }))}
        <button
          type="button"
          class="btn-icon station-swap"
          aria-label="Swap From and To"
          disabled={!entry.origin && !entry.destination}
          onclick={() => set({ origin: entry.destination, destination: entry.origin })}
        >
          <Icon name="swap" />
        </button>
        {@render station('To', 'flight-to', 'e.g. LHR', entry.destination, (v) => set({ destination: v }))}
      </div>
      {@render stationHelp('From', entry.origin, originSuggestions, (v) => set({ origin: v }))}
      {@render stationHelp('To', entry.destination, destinationSuggestions, (v) => set({ destination: v }))}
      <div class="field-row">
        <TimeField
          label="Departs"
          id="flight-departs"
          value={entry.departTime}
          onchange={(t) => set({ departTime: t })}
        />
        <TimeField
          label="Arrives"
          id="flight-arrives"
          value={entry.arriveTime}
          onchange={(t) => set({ arriveTime: t })}
        />
      </div>
      {#if leg}
        {@const lands = dayOffsetSuffix(leg.departure, leg.arrival)}
        <p class="t-data block-time">
          {duration(legMinutes(leg))} in the air{lands ? `, lands ${lands}` : ''}
        </p>
      {/if}
      {#if problem}<p class="t-hint form-problem">{problem}</p>{/if}

      <!-- The arrival day is worked out from the two clocks, and can be said outright. -->
      {#if entry.departTime && entry.arriveTime}
        {@const shown = entry.arrivalDayOffset ?? (leg ? legDayOffset(leg) : null)}
        <div class="field">
          <span class="t-field-label">Lands</span>
          <div class="chip-row" role="group" aria-label="Lands">
            {#each DAY_OFFSETS as offset (offset)}
              <button
                type="button"
                class="chip"
                aria-pressed={shown === offset}
                onclick={() => setDayOffset(offset)}
              >
                {offset === 0 ? 'Same day' : offset > 0 ? `+${offset}` : `−${-offset}`}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      <!-- Everything past this point is optional, and folded away until wanted. -->
      <div class="section-toggle">
        <SectionHeader label="Detail" />
        <button type="button" class="link-button" onclick={() => (showDetail = !showDetail)}>
          {showDetail ? 'Hide' : 'Show'}
        </button>
      </div>
      {#if showDetail}
        <div class="field-row">
          <Field
            label="Terminal out"
            id="flight-terminal-out"
            placeholder="e.g. I"
            mono
            bind:value={() => entry.departureTerminal, (v) => set({ departureTerminal: v })}
          />
          <Field
            label="Terminal in"
            id="flight-terminal-in"
            placeholder="e.g. 5"
            mono
            bind:value={() => entry.arrivalTerminal, (v) => set({ arrivalTerminal: v })}
          />
        </div>
        <div class="field-row">
          <Field
            label="Aircraft"
            id="flight-aircraft"
            placeholder="e.g. Boeing 777"
            bind:value={() => entry.aircraft, (v) => set({ aircraft: v })}
          />
          <Field
            label="Cabin"
            id="flight-cabin"
            placeholder="e.g. Economy"
            bind:value={() => entry.cabin, (v) => set({ cabin: v })}
          />
        </div>
        <Field
          label="Operated by"
          id="flight-operated"
          placeholder="Only if another airline flies it"
          bind:value={() => entry.operatedBy, (v) => set({ operatedBy: v })}
        />
        <Field
          label="Record locator"
          id="flight-locator"
          placeholder="e.g. K7QH2P"
          mono
          bind:value={() => entry.confirmationCode, (v) => set({ confirmationCode: v })}
        />
        {#each onBoard as traveler (traveler.id)}
          <div class="field-row per-person">
            <Field
              label="{displayName(traveler)} · e-ticket"
              id="flight-ticket-{traveler.id}"
              placeholder="13 digits"
              mono
              bind:value={
                () => entry.eTickets[traveler.id] ?? '',
                (v) => set({ eTickets: { ...entry.eTickets, [traveler.id]: v } })
              }
            />
            <Field
              label="Seat"
              id="flight-seat-{traveler.id}"
              placeholder="e.g. 21A"
              mono
              bind:value={
                () => entry.seats[traveler.id] ?? '',
                (v) => set({ seats: { ...entry.seats, [traveler.id]: v.toUpperCase() } })
              }
            />
          </div>
        {/each}
      {/if}

      {#if party.length > 1}
        <SectionHeader label="Who is on it" />
        <div class="chip-row wrap" role="group" aria-label="Who is on it">
          {#each party as traveler (traveler.id)}
            <button
              type="button"
              class="chip with-mark"
              aria-pressed={entry.selectedTravelers.includes(traveler.id)}
              onclick={() => toggle(traveler.id)}
            >
              <span class="party-mark tiny">{initials(traveler)}</span>{displayName(traveler)}
            </button>
          {/each}
        </div>
      {/if}

      <div class="form-foot">
        <button type="submit" class="btn btn-primary btn-block" disabled={!ready}>
          <Icon name="check" /> Add
        </button>
      </div>
    </form>
  {/if}
</section>

<style>
  .way-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-2);
  }
  .way-tab,
  .pass-drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    border: 1px solid var(--border-soft);
    border-radius: var(--corner-md);
    background: var(--chip-bg);
    color: var(--text-body);
    font: inherit;
    transition: background-color var(--spring-effects-fast-dur) var(--spring-effects-fast);
  }
  .way-tab {
    min-height: 76px;
    padding: var(--space-3) var(--space-1);
  }
  .way-tab[aria-selected='true'] {
    border-color: var(--accent-amber);
    color: var(--text-strong, var(--text-body));
    box-shadow: inset 0 0 0 1px var(--accent-amber);
  }
  .way-tab :global(svg),
  .pass-drop :global(svg) {
    width: 26px;
    height: 26px;
  }
  .pass-drop {
    width: 100%;
    min-height: 180px;
    border-style: dashed;
  }
  /* From and To side by side, with the swap between them. */
  .station-pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: start;
    gap: var(--space-2);
  }
  .station-swap {
    margin-top: 1.5rem;
  }
  .block-time {
    color: var(--accent-amber);
  }
  .section-toggle {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .section-toggle :global(.section-header) {
    flex: 1;
    margin: 0;
  }
  .section-toggle .link-button {
    margin: 0;
  }
</style>
