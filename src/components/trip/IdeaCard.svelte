<script lang="ts">
  import { Select } from 'dusk-dawn';
  import {
    displayName,
    formatMoney,
    ideaBand,
    initials,
    PRICE_BAND_LABEL,
    type Idea
  } from '../../domain/model';
  import { dayCompact, duration } from '../../domain/time-text';
  import { settings } from '../../state/app';
  import Icon from '../ui/Icon.svelte';
  import { useTrip } from './context';
  import { IDEA_ICON } from './idea-icons';

  // One card open at a time: the list says which, and hears when one is tapped.
  let {
    idea,
    picked = false,
    expanded = false,
    ontoggle
  }: { idea: Idea; picked?: boolean; expanded?: boolean; ontoggle: () => void } = $props();
  const { model, open } = useTrip();

  const done = $derived(idea.status === 'DONE');
  const scheduled = $derived(idea.status === 'SCHEDULED');
  const setAside = $derived(idea.status === 'DISMISSED');
  const band = $derived(ideaBand(idea, settings.prices));
  const facts = $derived(
    [
      idea.city.trim() || null,
      idea.place?.address ?? null,
      idea.cost && idea.cost.minor > 0 ? formatMoney(idea.cost) : null,
      band ? PRICE_BAND_LABEL[band] : null,
      idea.typicalMinutes ? duration(idea.typicalMinutes) : null
    ]
      .filter((f) => f !== null)
      .join('  ·  ')
  );
  const dayOptions = $derived([
    { value: '', label: 'No day' },
    ...model.days.map((day) => ({ value: day.toString(), label: dayCompact(day) }))
  ]);
</script>

<div class="panel idea-card" id="idea-{idea.id}" class:done class:set-aside={setAside} class:picked>
  <button type="button" class="idea-head" aria-expanded={expanded} onclick={ontoggle}>
    <span class="idea-icon" class:sage={scheduled} class:faint={done}
      ><Icon name={IDEA_ICON[idea.kind]} /></span
    >
    <span class="menu-text">
      <span class="t-card-title idea-title">{idea.title}</span>
      {#if facts}<span class="t-data-small muted">{facts}</span>{/if}
    </span>
    {#if done}
      <span class="idea-state dim" aria-label="Done"><Icon name="check" /></span>
    {:else if scheduled}
      <span class="idea-state sage" aria-label="On the timeline"><Icon name="calendar" /></span>
    {:else if idea.plannedDate}
      <span class="t-field-label accent">{dayCompact(idea.plannedDate)}</span>
    {/if}
  </button>

  {#if idea.note}<p class="t-hint idea-note">{idea.note}</p>{/if}

  {#if expanded}
    {#if idea.bestTime}
      <p class="t-hint with-icon"><Icon name="clock" /> {idea.bestTime}</p>
    {/if}

    {#if model.days.length > 0 && !scheduled && !done && !setAside}
      <Select
        label="Day for {idea.title}"
        value={idea.plannedDate?.toString() ?? ''}
        options={dayOptions}
        onchange={(v) => model.pencilIdeaFor(idea.id, model.days.find((d) => d.toString() === v) ?? null)}
      />
    {/if}

    {#if model.party.length > 1}
      <div class="chip-row wrap" role="group" aria-label="Who wants this">
        {#each model.party as traveler (traveler.id)}
          {@const keen = idea.interestedTravelerIds.includes(traveler.id)}
          <button
            type="button"
            class="chip with-mark"
            aria-pressed={keen}
            onclick={() => model.toggleInterest(idea.id, traveler.id)}
          >
            <span class="party-mark tiny">{initials(traveler)}</span>{displayName(traveler)}
          </button>
        {/each}
      </div>
    {/if}

    <div class="idea-actions">
      {#if setAside}
        <button
          type="button"
          class="idea-action"
          aria-label="Bring back {idea.title}"
          onclick={() => model.setIdeaStatus(idea.id, 'SAVED')}><Icon name="plus" /></button
        >
      {:else if scheduled}
        <button
          type="button"
          class="idea-action"
          aria-label="Unschedule {idea.title}"
          onclick={() => model.unscheduleIdea(idea)}><Icon name="calendarMinus" /></button
        >
      {:else if !done}
        <button
          type="button"
          class="idea-action"
          aria-label="Schedule {idea.title}"
          onclick={() => open({ name: 'scheduleIdea', idea })}><Icon name="calendarPlus" /></button
        >
      {/if}
      <!-- Removed at once, with Undo in the toast. -->
      <button
        type="button"
        class="idea-action danger"
        aria-label="Delete {idea.title}"
        onclick={() => model.deleteIdea(idea.id)}><Icon name="trash" /></button
      >
    </div>
  {/if}
</div>

<style>
  .idea-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
  }
  .idea-head {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    text-align: left;
    width: 100%;
    border-radius: var(--radius);
  }
  .idea-head:focus-visible {
    outline: 2px solid var(--focus-ring);
  }
  .idea-icon {
    color: var(--accent-amber);
    padding-top: 2px;
  }
  .idea-card {
    transition:
      border-color var(--dur-settle) var(--ease-settle),
      background var(--dur-settle) var(--ease-settle);
  }
  .idea-card.picked {
    border-color: var(--accent-amber);
    background: rgba(var(--accent-amber-rgb), 0.08);
  }
  .idea-card.done .idea-title {
    text-decoration: line-through;
  }
  /* Done or set aside reads quieter, never fainter than --text-dim: it is
   still what the traveler wrote, and the line-through says it is done. */
  .idea-card.done .idea-title,
  .idea-card.set-aside .idea-title {
    color: var(--text-dim);
  }
  .idea-note {
    color: var(--text-muted);
  }
  .idea-card.done .idea-note {
    color: var(--text-dim);
  }
  .idea-actions {
    display: flex;
    gap: var(--space-2);
  }
  .idea-action {
    display: inline-flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    border: 1px solid var(--border-soft);
    border-radius: var(--corner-md);
    background: var(--chip-bg);
    color: var(--text-body);
    transition: background-color var(--spring-effects-fast-dur) var(--spring-effects-fast);
  }
  .idea-action:hover {
    background: var(--chip-bg-hover);
  }
  .idea-action.danger {
    color: var(--danger);
  }
  .idea-state {
    display: inline-flex;
    padding-top: 2px;
  }
</style>
