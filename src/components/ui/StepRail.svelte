<script lang="ts">
  // The package's step rail (style.md §8.7): one 4px pill per step, amber up
  // to and including where you are, tappable back. Forward is earned, not
  // offered.
  interface Props {
    steps: readonly string[];
    index: number;
    onstep: (step: number) => void;
  }

  let { steps, index, onstep }: Props = $props();
</script>

<div class="step-rail" aria-label="Steps">
  {#each steps as label, step (label)}
    <button
      type="button"
      class="step-seg"
      class:is-done={step <= index}
      disabled={step > index}
      aria-current={step === index ? 'step' : undefined}
      aria-label={label}
      onclick={() => onstep(step)}
    ></button>
  {/each}
</div>
