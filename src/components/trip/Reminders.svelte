<script lang="ts">
  // One row per kind of reminder: a switch, and while it is on, how long
  // before. Switching one on brings back its usual lead.
  import {
    isOn,
    LEAD_OFF,
    REMINDER_CATEGORIES,
    REMINDER_CATEGORY,
    type ReminderCategory
  } from '../../domain/reminders';
  import { duration } from '../../domain/time-text';
  import { settings } from '../../state/app';
  import type { IconName } from '../../util/icons';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';

  const ICON: Record<ReminderCategory, IconName> = {
    FLIGHTS: 'plane',
    LEAVE: 'clock',
    CHECK_IN: 'qr',
    GROUND: 'train',
    BOOKINGS: 'ticket',
    STAYS: 'bed',
    CANCELLATION: 'calendar'
  };

  function toggle(category: ReminderCategory) {
    const info = REMINDER_CATEGORY[category];
    if (isOn(settings.reminders.get(category))) settings.setLead(category, LEAD_OFF);
    else
      settings.setLead(category, isOn(info.default) ? info.default : (info.choices.find(isOn) ?? LEAD_OFF));
  }
</script>

<ModalHead title="Reminders" />
<ul class="reminder-list">
  {#each REMINDER_CATEGORIES as category (category)}
    {@const info = REMINDER_CATEGORY[category]}
    {@const lead = settings.reminders.get(category)}
    {@const on = isOn(lead)}
    <li class="reminder-row" class:off={!on}>
      <Icon name={ICON[category]} />
      <span class="reminder-label">{info.label}</span>
      {#if on}
        <span class="select-wrap">
          <select
            class="lead"
            aria-label="{info.label}: how long before"
            value={lead}
            onchange={(ev) => settings.setLead(category, Number(ev.currentTarget.value))}
          >
            {#each info.choices.filter(isOn) as choice (choice)}
              <option value={choice}>{duration(choice)}</option>
            {/each}
          </select>
          <Icon name="chevronDown" />
        </span>
      {/if}
      <button
        type="button"
        class="switch-row reminder-switch"
        role="switch"
        aria-checked={on}
        aria-label={info.label}
        onclick={() => toggle(category)}
      >
        <span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>
      </button>
    </li>
  {/each}
</ul>

<style>
  .reminder-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .reminder-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 56px;
    border-bottom: 1px solid var(--border-faint);
    color: var(--text-heading);
  }
  .reminder-row:last-child {
    border-bottom: 0;
  }
  .reminder-row.off {
    color: var(--text-dim);
  }
  .reminder-label {
    flex: 1;
    min-width: 0;
  }
  .select-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
  .lead {
    min-height: 36px;
    padding: 0 var(--space-6) 0 var(--space-3);
    border: 1px solid var(--border-soft);
    border-radius: var(--radius-round);
    background: var(--chip-bg);
    color: var(--text-heading);
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    appearance: none;
  }
  .select-wrap :global(svg) {
    position: absolute;
    right: var(--space-2);
    width: 14px;
    height: 14px;
    pointer-events: none;
  }
  .reminder-switch {
    width: auto;
    min-height: 44px;
    padding: 0;
    border: 0;
    flex: none;
  }
</style>
