<script lang="ts">
  // The one "add" of a screen (style.md §8.1): a 56px square at the bottom
  // right, above the safe area, that stays where the thumb is however far the
  // list scrolls. Its name says what it adds, for TalkBack and a long press.
  import type { IconName } from '../../util/icons';
  import Icon from './Icon.svelte';

  let { label, icon = 'plus', onclick }: { label: string; icon?: IconName; onclick: () => void } = $props();
</script>

<button type="button" class="fab" aria-label={label} title={label} {onclick}>
  <Icon name={icon} />
</button>
