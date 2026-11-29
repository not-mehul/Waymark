<script lang="ts">
  import { displayName, initials, PRICE_BAND_LABEL, type Idea } from '../../domain/model';
  import { dayCompact, duration } from '../../domain/time-text';
  import Icon from '../ui/Icon.svelte';
  import { useTrip } from './context';
  import { IDEA_ICON } from './idea-icons';

  let { idea, picked = false }: { idea: Idea; picked?: boolean } = $props();
  const { model, open } = useTrip();
  let expanded = $state(false);
  // Chosen by "Pick one for me": opened, so what to do with it is one tap away.
  $effect(() => {
    if (picked) expanded = true;
  });

  const done = $derived(idea.status === 'DONE');
  const scheduled = $derived(idea.status === 'SCHEDULED');
  const setAside = $derived(idea.status === 'DISMISSED');
  const facts = $derived(
    [
      idea.city.trim() || null,
      idea.place?.address ?? null,
      idea.priceBand ? PRICE_BAND_LABEL[idea.priceBand] : null,
      idea.typicalMinutes ? duration(idea.typicalMinutes) : null
    ]
      .filter((f) => f !== null)
      .join('  ·  ')
  );
</script>

<div class="panel idea-card" id="idea-{idea.id}" class:done class:set-aside={setAside} class:picked>
  <button type="button" class="idea-head" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
    <span class="idea-icon" class:sage={scheduled} class:faint={done}
      ><Icon name={IDEA_ICON[idea.kind]} /></span
    >
    <span class="menu-text">
      <span class="t-card-title idea-title">{idea.title}</span>
      {#if facts}<span class="t-data-small muted">{facts}</span>{/if}
    </span>
    {#if setAside}
      <span class="t-field-label dim">Not this trip</span>
    {:else if scheduled}
      <span class="t-field-label sage">On the timeline</span>
    {:else if idea.plannedDate}
      <span class="t-field-label accent">{dayCompact(idea.plannedDate)}</span>
    {/if}
  </button>

  {#if idea.note}<p class="t-hint idea-note">{idea.note}</p>{/if}

  {#if expanded}
    {#if idea.bestTime}
      <p class="t-hint with-icon"><Icon name="clock" /> {idea.bestTime}</p>
    {/if}

    {#if model.days.length > 0 && !scheduled}
      <div class="field">
        <span class="t-field-label">Pencil it in for</span>
        <div class="chip-row">
          {#each model.days as day (day.toString())}
            {@const chosen = idea.plannedDate?.equals(day) ?? false}
            <!-- Tapping the day it already holds rubs it out. -->
            <button
              type="button"
              class="chip"
              aria-pressed={chosen}
              onclick={() => model.pencilIdeaFor(idea.id, chosen ? null : day)}>{dayCompact(day)}</button
            >
          {/each}
        </div>
      </div>
    {/if}

    {#if model.party.length > 1}
      <div class="field">
        <span class="t-field-label">Who wants this</span>
        <div class="chip-row wrap">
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
      </div>
    {/if}

    <div class="chip-row idea-actions">
      {#if setAside}
        <button type="button" class="btn btn-muted" onclick={() => model.setIdeaStatus(idea.id, 'SAVED')}>
          <Icon name="plus" /> Bring it back
        </button>
      {:else}
        {#if !scheduled}
          <button type="button" class="btn btn-muted" onclick={() => open({ name: 'scheduleIdea', idea })}>
            <Icon name="clock" /> Schedule
          </button>
        {/if}
        <button
          type="button"
          class="btn btn-muted"
          onclick={() => model.setIdeaStatus(idea.id, done ? 'SAVED' : 'DONE')}
        >
          <Icon name="check" />
          {done ? 'Not yet' : 'Done'}
        </button>
        {#if !scheduled && !done}
          <button
            type="button"
            class="btn btn-muted"
            onclick={() => model.setIdeaStatus(idea.id, 'DISMISSED')}
          >
            <Icon name="archive" /> Not this trip
          </button>
        {/if}
      {/if}
      <!-- Removed at once, with Undo in the toast. -->
      <button
        type="button"
        class="btn-icon"
        aria-label="Remove {idea.title}"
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
    align-items: center;
  }
</style>
