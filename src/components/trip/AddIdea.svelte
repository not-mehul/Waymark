<script lang="ts">
  import { keepDraft, ui } from '../../state/ui.svelte';
  // Add something somebody heard about in three short steps: what kind, its
  // name (and city, when the trip has more than one), and whatever else is
  // worth knowing. Only the first two are needed.
  import { Select } from 'dusk-dawn';
  import {
    IDEA_KIND_TEXT,
    IDEA_KINDS,
    PRICE_BAND_LABEL,
    priceBandOf,
    type IdeaKind
  } from '../../domain/model';
  import { settings } from '../../state/app';
  import { newIdeaDraft, priceOf, type IdeaDraft } from '../../state/idea-plan';
  import Field from '../ui/Field.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import StepFooter from '../ui/StepFooter.svelte';
  import StepRail from '../ui/StepRail.svelte';
  import { useTrip } from './context';
  import { IDEA_ICON } from './idea-icons';

  const { model, close, open } = useTrip();
  const cities = model.cities;
  const STEPS = ['Kind', 'What', 'Details'];

  // Closed half-filled, the draft goes with Undo, which reopens it on the step it was on (style.md §8.12).
  let added = false;
  const blank = { draft: newIdeaDraft(cities), step: 0 };
  const back: typeof blank | undefined = keepDraft<typeof blank>('addIdea', blank, {
    read: (): typeof blank => ({ draft, step }),
    saved: () => added,
    reopen: () => open({ name: 'addIdea' }),
    typed: (kept) => kept.draft
  });
  let step = $state(back?.step ?? 0);
  let draft = $state.raw<IdeaDraft>(back?.draft ?? blank.draft);
  const set = (changes: Partial<IdeaDraft>) => (draft = { ...draft, ...changes });
  const named = $derived(draft.title.trim() !== '');
  const currency = $derived(model.costs.settle);
  const cost = $derived(priceOf(draft.price, currency));
  const band = $derived(cost ? PRICE_BAND_LABEL[priceBandOf(cost, settings.prices)] : null);

  const PLACEHOLDER: Record<IdeaKind, string> = {
    SEE: "Sir John Soane's Museum",
    EAT: 'Cacio e pepe at Da Enzo',
    DO: 'Cooking class',
    SHOP: 'The paper shop'
  };

  async function add() {
    if (!named) return;
    added = true;
    close();
    const idea = await model.addIdea(draft);
    if (idea) ui.spotlight(`#idea-${CSS.escape(idea.id)}`);
  }
</script>

<ModalHead eyebrow={STEPS[step]} title="Add idea" />
<StepRail steps={STEPS} index={step} onstep={(s) => (step = s)} />

<div class="step-body">
  {#if step === 0}
    <div class="kind-grid">
      {#each IDEA_KINDS as kind (kind)}
        <button
          type="button"
          class="kind-tile"
          onclick={() => {
            set({ kind });
            step = 1;
          }}
        >
          <Icon name={IDEA_ICON[kind]} />
          <span>{IDEA_KIND_TEXT[kind].label}</span>
        </button>
      {/each}
    </div>
  {:else if step === 1}
    <Field
      label="Name"
      id="idea-title"
      autofocus
      placeholder="e.g. {PLACEHOLDER[draft.kind]}"
      bind:value={() => draft.title, (v) => set({ title: v })}
    />
    {#if cities.length > 1}
      <div class="field">
        <span class="t-field-label" id="idea-city-label">City</span>
        <Select
          labelledby="idea-city-label"
          value={draft.city}
          options={cities.map((city) => ({ value: city, label: city }))}
          onchange={(city) => set({ city })}
        />
      </div>
    {/if}
    <StepFooter onback={() => (step = 0)} label="Next" enabled={named} onforward={() => (step = 2)} />
  {:else}
    <Field
      label="Notes"
      id="idea-note"
      rows={3}
      placeholder="Anything worth knowing"
      bind:value={() => draft.note, (v) => set({ note: v })}
    />
    <Field
      label="Address"
      id="idea-address"
      placeholder="e.g. 13 Lincoln's Inn Fields"
      bind:value={() => draft.address, (v) => set({ address: v })}
    />
    <div class="field-row">
      <Field
        label="Price ({currency})"
        id="idea-price"
        mono
        inputmode="decimal"
        placeholder="0 if free"
        hint={band ?? undefined}
        bind:value={() => draft.price, (v) => set({ price: v })}
      />
      <Field
        label="Minutes"
        id="idea-minutes"
        mono
        inputmode="numeric"
        placeholder="e.g. 90"
        bind:value={() => draft.minutes, (v) => set({ minutes: v })}
      />
    </div>
    <Field
      label="Best time"
      id="idea-best"
      placeholder="e.g. Weekday mornings"
      bind:value={() => draft.bestTime, (v) => set({ bestTime: v })}
    />
    <StepFooter onback={() => (step = 1)} label="Add" enabled={named} finishing onforward={add} />
  {/if}
</div>
