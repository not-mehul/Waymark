<script lang="ts">
  // A date: a field shaped like a text input that opens a month calendar in a
  // picker modal. Monday first, today ringed, the chosen day lit. Nothing
  // changes until Choose.
  import { dayCompact } from '../../domain/time-text';
  import { compareDates, systemZone, todayIn, type LocalDate } from '../../domain/time';
  import Icon from './Icon.svelte';
  import PickerModal from './PickerModal.svelte';

  interface Props {
    label: string;
    id: string;
    /** Null shows the field empty; the calendar then opens on today. */
    value: LocalDate | null;
    /** Days before this are shown but cannot be chosen. */
    min?: LocalDate;
    onchange?: (date: LocalDate) => void;
    /** Offers "Clear date" in the picker while there is a date, for optional fields. */
    onclear?: () => void;
  }

  let { label, id, value, min, onchange, onclear }: Props = $props();

  const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ];
  const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

  const today = todayIn(systemZone());
  let open = $state(false);
  // svelte-ignore state_referenced_locally
  let draft = $state(value ?? today);
  // The month on show: the draft's, until the arrows move it.
  // svelte-ignore state_referenced_locally
  let shown = $state((value ?? today).toPlainYearMonth());

  const cells = $derived.by(() => {
    const first = shown.toPlainDate({ day: 1 });
    const lead = first.dayOfWeek - 1;
    const days: (LocalDate | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= shown.daysInMonth; d++) days.push(shown.toPlainDate({ day: d }));
    return days;
  });

  const tooEarly = (date: LocalDate) => min !== undefined && compareDates(date, min) < 0;

  function start() {
    draft = value ?? today;
    shown = draft.toPlainYearMonth();
    open = true;
  }

  function clear() {
    open = false;
    onclear?.();
  }

  function choose() {
    open = false;
    if (!value || !draft.equals(value)) onchange?.(draft);
  }
</script>

<div class="field">
  <span class="t-field-label" id="{id}-label">{label}</span>
  <button
    type="button"
    class="picker-field"
    {id}
    aria-labelledby="{id}-label {id}-value"
    aria-haspopup="dialog"
    aria-expanded={open}
    onclick={start}
  >
    <Icon name="calendar" />
    {#if value}
      <span class="t-data" id="{id}-value">{dayCompact(value)}</span>
      <span class="t-data-small">{value.year}</span>
    {:else}
      <span class="picker-placeholder" id="{id}-value">Choose a date</span>
    {/if}
  </button>
</div>

{#if open}
  <PickerModal
    {id}
    eyebrow={label}
    title={dayCompact(draft)}
    canChoose={!tooEarly(draft)}
    oncancel={() => (open = false)}
    onchoose={choose}
  >
    <div class="calendar">
      <div class="calendar-head">
        <button
          type="button"
          class="btn-icon"
          aria-label="Previous month"
          onclick={() => (shown = shown.subtract({ months: 1 }))}><Icon name="chevronLeft" /></button
        >
        <span class="t-data" aria-live="polite">{MONTHS[shown.month - 1]} {shown.year}</span>
        <button
          type="button"
          class="btn-icon"
          aria-label="Next month"
          onclick={() => (shown = shown.add({ months: 1 }))}><Icon name="chevronRight" /></button
        >
      </div>
      <div class="calendar-grid">
        {#each WEEKDAYS as weekday (weekday)}
          <span class="t-field-label" aria-hidden="true">{weekday}</span>
        {/each}
        {#each cells as date, i (date?.toString() ?? `blank-${i}`)}
          {#if date}
            <button
              type="button"
              class="day-cell"
              class:today={date.equals(today)}
              aria-pressed={date.equals(draft)}
              aria-label={dayCompact(date)}
              disabled={tooEarly(date)}
              onclick={() => (draft = date)}>{date.day}</button
            >
          {:else}
            <span></span>
          {/if}
        {/each}
      </div>
    </div>
    {#if onclear && value}
      <button type="button" class="link-button picker-clear" id="{id}-clear" onclick={clear}
        >Clear date</button
      >
    {/if}
  </PickerModal>
{/if}

<style>
  /* Waymark's pickers carry an icon and a trailing year. */
  .picker-field {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .picker-placeholder {
    flex: 1;
    font-family: var(--font-serif);
    font-style: italic;
    color: var(--text-faint);
  }
  .picker-field > :global(svg) {
    color: var(--text-dim);
    flex-shrink: 0;
  }
  .picker-field .t-data {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .picker-field .t-data-small {
    color: var(--text-dim);
  }
  /* Two date fields side by side on a phone leave no room for the year: drop
   it rather than wrap the day onto two lines (the calendar still shows it). */
  .picker-field {
    container-type: inline-size;
  }
  .calendar-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .calendar-head .t-data {
    color: var(--accent-amber);
  }
  .calendar-grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
  }
  .calendar-grid .t-field-label {
    text-align: center;
    margin: 0;
  }
  /* An optional date can be emptied again from its picker. */
  .picker-clear {
    align-self: flex-start;
    min-height: 44px;
  }
  .day-cell {
    aspect-ratio: 1;
    border-radius: var(--radius);
    background: var(--panel-bg-faint);
    font-family: var(--font-mono);
    font-size: 0.75rem;
    color: var(--text-body);
  }
  .day-cell:hover:not(:disabled) {
    background: var(--hover-bg);
  }
  .day-cell.today {
    border: 1px solid rgba(var(--accent-amber-rgb), 0.55);
  }
  .day-cell[aria-pressed='true'],
  .day-cell[aria-pressed='true']:hover:not(:disabled) {
    background: var(--accent-bright);
    color: var(--on-accent);
    border: 0;
  }
  .day-cell:disabled {
    color: var(--text-faint);
    cursor: default;
  }
</style>
