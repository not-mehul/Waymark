<script lang="ts">
  import { fitSegments } from 'dusk-dawn';
  // The unscheduled half of the trip: places to see, food to try, walks to
  // take. Nothing here has a time on it, which is the point. Anything on the
  // list can be promoted onto the timeline, where it becomes an ordinary
  // booking and stops asking for attention.
  import { estimatedMinutes, outstanding, pickIdea } from '../../domain/ideas';
  import { IDEA_KIND_TEXT } from '../../domain/model';
  import { dayCompact, duration } from '../../domain/time-text';
  import Icon from '../ui/Icon.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import { useTrip } from './context';
  import IdeaCard from './IdeaCard.svelte';

  type Grouping = 'KIND' | 'PLACE' | 'DAY';
  const GROUPINGS: { value: Grouping; label: string }[] = [
    { value: 'KIND', label: 'Kind' },
    { value: 'PLACE', label: 'Place' },
    { value: 'DAY', label: 'Day' }
  ];
  /** A day with more than this pencilled in is a day nobody will keep. */
  const FULL_DAY_MINUTES = 480;

  const { model } = useTrip();
  let grouping = $state<Grouping>('KIND');

  // For the evening nobody can decide: one open idea, brought into view and opened.
  let picked = $state<string | null>(null);
  // The one card open; picking one opens it and closes the rest.
  let openId = $state<string | null>(null);
  const canPick = $derived(model.ideas.filter((i) => i.status === 'SAVED').length > 1);
  function pickOne() {
    const choice = pickIdea(model.ideas, picked);
    if (!choice) return;
    picked = choice.id;
    openId = choice.id;
    requestAnimationFrame(() => {
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      document
        .getElementById(`idea-${choice.id}`)
        ?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    });
  }
</script>

<div class="tab-body">
  <div class="stats centered">
    <div>
      <span class="t-stat">{model.ideaTally.saved}</span><span class="t-field-label">On the list</span>
    </div>
    <div>
      <span class="t-stat accent">{model.ideaTally.scheduled}</span><span class="t-field-label"
        >Scheduled</span
      >
    </div>
    <div><span class="t-stat">{model.ideaTally.done}</span><span class="t-field-label">Done</span></div>
  </div>

  {#if canPick}
    <button type="button" class="link-button accent with-icon pick" onclick={pickOne}>
      <Icon name="shuffle" />
      {picked ? 'Another' : 'Pick one'}
    </button>
  {/if}

  <!-- The same list, read three ways: by what it is, by where it is, and by the day it is pencilled in for. -->
  <div class="segmented full" role="radiogroup" aria-label="Group ideas" use:fitSegments>
    {#each GROUPINGS as option (option.value)}
      <button
        type="button"
        role="radio"
        aria-checked={grouping === option.value}
        onclick={() => (grouping = option.value)}>{option.label}</button
      >
    {/each}
  </div>

  {#if grouping === 'KIND'}
    {#each model.ideaSections as section (section.kind)}
      <SectionHeader label={IDEA_KIND_TEXT[section.kind].heading} />
      {#each section.ideas as idea (idea.id)}<IdeaCard
          {idea}
          picked={picked === idea.id}
          expanded={openId === idea.id}
          ontoggle={() => (openId = openId === idea.id ? null : idea.id)}
        />{/each}
    {/each}
  {:else if grouping === 'PLACE'}
    {#each model.ideasByCity as group (group.city)}
      <SectionHeader label={group.city} trailing="{outstanding(group)} open" />
      {#each group.ideas as idea (idea.id)}<IdeaCard
          {idea}
          picked={picked === idea.id}
          expanded={openId === idea.id}
          ontoggle={() => (openId = openId === idea.id ? null : idea.id)}
        />{/each}
    {/each}
  {:else}
    {#each model.dayPlan.days as day (day.date.toString())}
      {@const minutes = estimatedMinutes(day)}
      <SectionHeader
        label={dayCompact(day.date)}
        trailing={duration(minutes)}
        critical={minutes > FULL_DAY_MINUTES}
      />
      {#each day.ideas as idea (idea.id)}<IdeaCard
          {idea}
          picked={picked === idea.id}
          expanded={openId === idea.id}
          ontoggle={() => (openId = openId === idea.id ? null : idea.id)}
        />{/each}
    {/each}
    {#if model.dayPlan.undated.length > 0}
      <SectionHeader label="No day yet" />
      {#each model.dayPlan.undated as idea (idea.id)}<IdeaCard
          {idea}
          picked={picked === idea.id}
          expanded={openId === idea.id}
          ontoggle={() => (openId = openId === idea.id ? null : idea.id)}
        />{/each}
    {/if}
  {/if}

  {#if model.ideaTally.dismissed > 0}
    <button type="button" class="link-button" onclick={() => (model.showDismissed = !model.showDismissed)}>
      {model.showDismissed ? 'Hide set aside' : `Set aside (${model.ideaTally.dismissed})`}
    </button>
  {/if}

  {#if model.ideaSections.length === 0}
    <div class="empty-state">
      <Icon name="lightbulb" />
      <p class="empty-title">No ideas yet</p>
    </div>
  {/if}
</div>

<style>
  /* Three equal columns, so each number sits over the middle of its label. */
  .stats.centered {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
    padding: var(--space-3) 0;
    border-block: 1px solid var(--border-faint);
    text-align: center;
  }
  .stats.centered > div {
    align-items: center;
    gap: var(--space-1);
  }
  .pick {
    align-self: center;
  }
</style>
