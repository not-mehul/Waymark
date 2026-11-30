<script lang="ts">
  // The one "add" of a screen (style.md §8.1): a 56px square at the bottom
  // right, above the safe area, that stays where the thumb is however far the
  // list scrolls. Its name says what it adds, for TalkBack and a long press.
  // [wide] spells it out across the screen, for an add that starts something big.
  import type { IconName } from '../../util/icons';
  import Icon from './Icon.svelte';

  let {
    label,
    icon = 'plus',
    wide = false,
    onclick
  }: { label: string; icon?: IconName; wide?: boolean; onclick: () => void } = $props();
</script>

{#if wide}
  <button type="button" class="fab fab-wide" {onclick}>
    <Icon name={icon} /><span>{label}</span>
  </button>
{:else}
  <button type="button" class="fab" aria-label={label} title={label} {onclick}>
    <Icon name={icon} />
  </button>
{/if}

<style>
  .fab-wide {
    left: calc(var(--space-5) + var(--inset-left, 0px));
    right: calc(var(--space-5) + var(--inset-right, 0px));
    width: auto;
    max-width: 560px;
    margin-inline: auto;
    gap: var(--space-2);
    border-radius: var(--corner-full);
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .fab-wide:hover {
    border-radius: var(--corner-full);
  }
  .fab-wide:active {
    transform: scale(0.97);
  }
  .fab-wide:hover :global(svg) {
    transform: none;
  }
</style>
