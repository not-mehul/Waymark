<script lang="ts">
  // One segment per step, filled up to where you are, tappable back: a
  // position rather than "2 of 4". Forward is earned, not offered.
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
      class:done={step < index}
      class:current={step === index}
      disabled={step > index}
      aria-current={step === index ? 'step' : undefined}
      aria-label={label}
      onclick={() => onstep(step)}
    ></button>
  {/each}
</div>

<style>
  .step-rail {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 4px;
  }
  .step-rail button {
    height: 20px;
    border-radius: var(--radius);
    background: linear-gradient(var(--border-faint), var(--border-faint)) center / 100% 2px no-repeat;
  }
  .step-rail button.done {
    background-image: linear-gradient(
      rgba(var(--accent-amber-rgb), 0.55),
      rgba(var(--accent-amber-rgb), 0.55)
    );
  }
  .step-rail button.current {
    background-image: linear-gradient(var(--accent-amber), var(--accent-amber));
  }
  .step-rail button:disabled {
    cursor: default;
  }
</style>
