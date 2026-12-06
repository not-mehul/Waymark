<script lang="ts">
  // Adding a hotel, a train or a booked table in four short steps: what sort
  // of thing, what it is called and where, when, and the reference numbers.
  // Only the first two are needed. The first step is also the timeline's add
  // menu: a flight has its own screen, so choosing one goes there.
  import { displayName, initials, type GroundMode, type SegmentKind } from '../../domain/model';
  import { systemZone, todayIn, type LocalDate } from '../../domain/time';
  import {
    defaultPlanDay,
    draftPlace,
    newPlanDraft,
    planContext,
    planSegment,
    stayDraft,
    suggestedStay,
    withKind,
    type StayNights
  } from '../../state/plan';
  import type { IconName } from '../../util/icons';
  import { MODE_ICON } from '../../util/segment-icon';
  import DateField from '../ui/DateField.svelte';
  import Field from '../ui/Field.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import StepFooter from '../ui/StepFooter.svelte';
  import StepRail from '../ui/StepRail.svelte';
  import TimeField from '../ui/TimeField.svelte';
  import { keepDraft, ui } from '../../state/ui.svelte';
  import { useTrip } from './context';
  import PlaceReading from './PlaceReading.svelte';

  // A stay offered from a run of unbooked nights arrives with its city and nights.
  let { stay }: { stay?: StayNights } = $props();

  const { model, close, open } = useTrip();
  const party = model.party;
  const STEPS = ['Kind', 'What', 'When', 'More'];
  // Nothing is chosen until the traveler chooses: the first step is a menu.
  const KINDS: { kind: SegmentKind | 'FLIGHT'; title: string; icon: IconName }[] = [
    { kind: 'FLIGHT', title: 'Flight', icon: 'plane' },
    { kind: 'LODGING', title: 'Stay', icon: 'bed' },
    { kind: 'GROUND', title: 'Transport', icon: 'train' },
    { kind: 'EXPERIENCE', title: 'Booking', icon: 'ticket' }
  ];
  const MODES: { mode: GroundMode; title: string }[] = [
    { mode: 'TRAIN', title: 'Train' },
    { mode: 'TRANSIT', title: 'Transit' },
    { mode: 'BUS', title: 'Bus' },
    { mode: 'FERRY', title: 'Ferry' },
    { mode: 'TAXI', title: 'Taxi' },
    { mode: 'RENTAL_CAR', title: 'Car' },
    { mode: 'WALK', title: 'Walk' },
    { mode: 'OTHER', title: 'Other' }
  ];

  // svelte-ignore state_referenced_locally
  const given = stay;
  // Closed half-filled, the draft goes with Undo, which reopens it on the step it was on (style.md §8.12).
  let added = false;
  const blank = {
    draft: given
      ? stayDraft(
          given,
          party.map((t) => t.id)
        )
      : newPlanDraft(
          defaultPlanDay(model.dossier, todayIn(systemZone())),
          party.map((t) => t.id)
        ),
    step: given ? 1 : 0,
    nightsChosen: given !== undefined
  };
  const back: typeof blank | undefined = keepDraft<typeof blank>(given ? 'addPlan:stay' : 'addPlan', blank, {
    read: (): typeof blank => ({ draft, step, nightsChosen }),
    saved: () => added,
    reopen: () => open({ name: 'addPlan', stay: given }),
    typed: (kept) => kept.draft
  });
  let step = $state(back?.step ?? blank.step);
  let draft = $state.raw(back?.draft ?? blank.draft);
  // Until the nights are chosen by hand, a stay's are read from where it is:
  // the nights the trip spends in that city with nowhere booked.
  let nightsChosen = $state(back?.nightsChosen ?? blank.nightsChosen);
  function toWhen() {
    if (draft.kind === 'LODGING' && !nightsChosen) {
      const nights = suggestedStay(model.dossier, draftPlace(draft, model.dossier));
      if (nights) set({ startDate: nights.from, endDate: nights.to });
    }
    step = 2;
  }
  const set = (changes: Partial<typeof draft>) => (draft = { ...draft, ...changes });

  const context = $derived(planContext(model.dossier, draft.startDate));
  const named = $derived(draft.title.trim() !== '');
  const segment = $derived(step === 3 ? planSegment(draft, model.tripId, model.dossier) : null);

  function toggle(id: string) {
    set({
      travelerIds: draft.travelerIds.includes(id)
        ? draft.travelerIds.filter((t) => t !== id)
        : [...draft.travelerIds, id]
    });
  }

  async function add() {
    if (!segment) return;
    added = true;
    close();
    await model.saveSegment(segment);
    ui.spotlight(`.tl-card[data-segment="${CSS.escape(segment.id)}"]`);
  }

  function moveCheckIn(day: LocalDate) {
    nightsChosen = true;
    set({ startDate: day, endDate: draft.endDate.until(day).sign > 0 ? day : draft.endDate });
  }
</script>

<ModalHead eyebrow={STEPS[step]} title="Add" />
<StepRail steps={STEPS} index={step} onstep={(s) => (step = s)} />

<div class="step-body">
  {#if step === 0}
    <div class="kind-grid">
      {#each KINDS as option (option.kind)}
        <button
          type="button"
          class="kind-tile"
          onclick={() => {
            if (option.kind === 'FLIGHT') {
              close();
              ui.go({ name: 'trip', tripId: model.tripId, adding: 'flight' });
              return;
            }
            draft = withKind(draft, option.kind);
            step = 1;
          }}
        >
          <Icon name={option.icon} />
          <span>{option.title}</span>
        </button>
      {/each}
    </div>
  {:else if step === 1}
    <Field
      label="Name"
      id="plan-title"
      autofocus
      placeholder={draft.kind === 'LODGING'
        ? 'e.g. The Bloomsbury Rooms'
        : draft.kind === 'GROUND'
          ? 'e.g. Eurostar 9014'
          : "e.g. Musée de l'Orangerie"}
      bind:value={() => draft.title, (v) => set({ title: v })}
    />
    {#if draft.kind === 'GROUND'}
      <div class="mode-grid" role="group" aria-label="How">
        {#each MODES as option (option.mode)}
          <button
            type="button"
            class="chip with-mark"
            aria-pressed={draft.mode === option.mode}
            onclick={() => set({ mode: option.mode })}
          >
            <Icon name={MODE_ICON[option.mode]} />
            {option.title}
          </button>
        {/each}
      </div>
      {#if draft.mode === 'OTHER'}
        <Field
          label="Method"
          id="plan-method"
          placeholder="e.g. Tuk-tuk"
          bind:value={() => draft.modeName, (v) => set({ modeName: v })}
        />
      {/if}
      <Field
        label="From"
        id="plan-from"
        placeholder="e.g. London, or LHR"
        bind:value={() => draft.where, (v) => set({ where: v, wherePlace: null })}
      />
      <PlaceReading
        text={draft.where}
        {context}
        chosen={draft.wherePlace}
        onchoose={(p) => set({ wherePlace: p })}
        label="From"
      />
      <Field
        label="To"
        id="plan-to"
        placeholder="e.g. Paris"
        bind:value={() => draft.destination, (v) => set({ destination: v, destinationPlace: null })}
      />
      <PlaceReading
        text={draft.destination}
        {context}
        chosen={draft.destinationPlace}
        onchoose={(p) => set({ destinationPlace: p })}
        label="To"
      />
    {:else}
      <Field
        label="Where"
        id="plan-where"
        placeholder="Bloomsbury, London"
        bind:value={() => draft.where, (v) => set({ where: v, wherePlace: null })}
      />
      <PlaceReading
        text={draft.where.trim() || draft.title}
        {context}
        chosen={draft.wherePlace}
        onchoose={(p) => set({ wherePlace: p })}
        label="Where"
      />
    {/if}
    <StepFooter onback={() => (step = 0)} label="Next" enabled={named} onforward={toWhen} />
  {:else if step === 2}
    {#if draft.kind === 'LODGING'}
      <div class="field-row">
        <DateField label="Check in" id="plan-start" value={draft.startDate} onchange={moveCheckIn} />
        <DateField
          label="Check out"
          id="plan-end"
          value={draft.endDate}
          min={draft.startDate}
          onchange={(d) => {
            nightsChosen = true;
            set({ endDate: d });
          }}
        />
      </div>
    {:else}
      <DateField
        label="Date"
        id="plan-date"
        value={draft.startDate}
        onchange={(d) => set({ startDate: d, endDate: d })}
      />
    {/if}
    <div class="field-row">
      <TimeField
        label="From"
        id="plan-from-time"
        value={draft.startTime}
        onchange={(t) => set({ startTime: t })}
      />
      <TimeField
        label="Until"
        id="plan-until-time"
        value={draft.endTime}
        onchange={(t) => set({ endTime: t })}
      />
    </div>
    {#if party.length > 1}
      <div class="chip-row wrap" role="group" aria-label="Who is on it">
        {#each party as traveler (traveler.id)}
          <button
            type="button"
            class="chip with-mark"
            aria-pressed={draft.travelerIds.includes(traveler.id)}
            onclick={() => toggle(traveler.id)}
          >
            <span class="party-mark tiny">{initials(traveler)}</span>{displayName(traveler)}
          </button>
        {/each}
      </div>
    {/if}
    <StepFooter onback={() => (step = 1)} label="Next" enabled onforward={() => (step = 3)} />
  {:else}
    <Field
      label="Booked with"
      id="plan-vendor"
      placeholder="e.g. Direct booking"
      bind:value={() => draft.vendor, (v) => set({ vendor: v })}
    />
    <Field
      label="Confirmation code"
      id="plan-code"
      placeholder="e.g. BLM-4471-QE"
      mono
      bind:value={() => draft.confirmationCode, (v) => set({ confirmationCode: v })}
    />
    <Field
      label="Note"
      id="plan-note"
      placeholder="Reception staffed from 07:00"
      rows={2}
      bind:value={() => draft.note, (v) => set({ note: v })}
    />
    {#if !segment}
      <p class="t-hint form-problem">Ends before it starts.</p>
    {/if}
    <StepFooter onback={() => (step = 2)} label="Add" enabled={segment !== null} finishing onforward={add} />
  {/if}
</div>
