<script lang="ts">
  // A wait with nothing to count (style.md §8.20). The indicator only shows
  // after 300 ms: most reads finish first, and a flash of loader is worse
  // than none.
  import { LoadingIndicator } from 'dusk-dawn';

  let { label }: { label: string } = $props();

  let shown = $state(false);
  $effect(() => {
    const timer = setTimeout(() => (shown = true), 300);
    return () => clearTimeout(timer);
  });
</script>

<div class="waiting" aria-busy="true">
  {#if shown}
    <LoadingIndicator {label} size={40} />
    <p class="t-hint">{label}…</p>
  {/if}
</div>

<style>
  .waiting {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    min-height: 6rem;
    padding: var(--space-5) 0;
  }
</style>
