<script lang="ts">
  // The theme: System follows the device, Dusk and Dawn stay put. It sits on
  // the right of Settings' theme row (style.md §8.17).
  import { settings } from '../../state/app';
  import type { ThemeChoice } from '../../state/settings.svelte';

  const CHOICES: readonly { value: ThemeChoice; label: string }[] = [
    { value: 'SYSTEM', label: 'System' },
    { value: 'DUSK', label: 'Dusk' },
    { value: 'DAWN', label: 'Dawn' }
  ];
</script>

<div class="segmented" role="radiogroup" aria-label="Theme">
  {#each CHOICES as choice (choice.value)}
    <button
      type="button"
      role="radio"
      aria-checked={settings.theme === choice.value}
      onclick={() => settings.setTheme(choice.value)}>{choice.label}</button
    >
  {/each}
</div>
