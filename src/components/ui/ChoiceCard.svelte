<script lang="ts">
  import type { IconName } from '../../util/icons';
  import Icon from './Icon.svelte';

  interface Props {
    title: string;
    detail: string;
    icon: IconName;
    selected: boolean;
    onclick: () => void;
  }

  let { title, detail, icon, selected, onclick }: Props = $props();
</script>

<button type="button" class="choice-card" aria-pressed={selected} {onclick}>
  <Icon name={icon} />
  <span class="menu-text">
    <span class="t-body-small">{title}</span>
    <span class="t-hint">{detail}</span>
  </span>
  <Icon name="chevronRight" />
</button>

<style>
  .choice-card {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    padding: var(--space-3);
    text-align: left;
    border: 1px solid var(--border-soft);
    border-radius: var(--radius);
    background: var(--panel-bg);
    transition: border-color var(--dur-hover);
  }
  .choice-card:hover {
    border-color: var(--border);
  }
  .choice-card[aria-pressed='true'] {
    border-color: rgba(var(--accent-amber-rgb), 0.6);
  }
  .choice-card > :global(svg):first-child {
    color: var(--accent-amber);
  }
  .choice-card > :global(svg):last-child {
    color: var(--text-faint);
  }
</style>
