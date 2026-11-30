<script lang="ts">
  // Where an idea's price stops being Cheap and starts being a Splurge: one
  // bar, two handles. In whole units of whatever the price is in.
  import { PRICE_BAND_LABEL } from '../../domain/model';
  import { settings } from '../../state/app';

  const MAX = 300;
  const STEP = 5;
  let cheap = $state(settings.prices.cheap);
  let splurge = $state(settings.prices.splurge);
  const at = (n: number) => `${(Math.min(n, MAX) / MAX) * 100}%`;

  function save() {
    settings.setPrices(cheap, splurge);
    cheap = settings.prices.cheap;
    splurge = settings.prices.splurge;
  }
</script>

<div class="price-meter">
  <div class="meter" style:--cheap={at(cheap)} style:--splurge={at(splurge)}>
    <span class="band low"></span>
    <span class="band mid"></span>
    <span class="band high"></span>
    <input
      type="range"
      min="0"
      max={MAX}
      step={STEP}
      aria-label="{PRICE_BAND_LABEL.LOW} under"
      aria-valuetext="{PRICE_BAND_LABEL.LOW} under {cheap}"
      bind:value={() => cheap, (v) => (cheap = Math.min(Number(v), splurge - STEP))}
      onchange={save}
    />
    <input
      type="range"
      min="0"
      max={MAX}
      step={STEP}
      aria-label="{PRICE_BAND_LABEL.HIGH} from"
      aria-valuetext="{PRICE_BAND_LABEL.HIGH} from {splurge}"
      bind:value={() => splurge, (v) => (splurge = Math.max(Number(v), cheap + STEP))}
      onchange={save}
    />
  </div>
  <div class="legend t-data-small">
    <span>{PRICE_BAND_LABEL.LOW} &lt; {cheap}</span>
    <span>{PRICE_BAND_LABEL.MEDIUM}</span>
    <span>{PRICE_BAND_LABEL.HIGH} ≥ {splurge}</span>
  </div>
</div>

<style>
  .price-meter {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
  }
  .meter {
    position: relative;
    height: 36px;
  }
  .band {
    position: absolute;
    top: 14px;
    height: 8px;
  }
  .band.low {
    left: 0;
    width: var(--cheap);
    border-radius: 4px 0 0 4px;
    background: var(--accent-sage);
  }
  .band.mid {
    left: var(--cheap);
    width: calc(var(--splurge) - var(--cheap));
    background: var(--accent-amber);
  }
  .band.high {
    left: var(--splurge);
    right: 0;
    border-radius: 0 4px 4px 0;
    background: var(--accent-bright);
  }
  input[type='range'] {
    position: absolute;
    inset: 0;
    width: 100%;
    margin: 0;
    background: none;
    pointer-events: none;
    appearance: none;
  }
  input[type='range']::-webkit-slider-runnable-track {
    height: 36px;
    background: none;
  }
  input[type='range']::-moz-range-track {
    background: none;
  }
  input[type='range']::-webkit-slider-thumb {
    width: 24px;
    height: 24px;
    margin-top: 6px;
    border: 2px solid var(--text-heading);
    border-radius: 50%;
    background: var(--bg-grad-mid);
    pointer-events: auto;
    appearance: none;
    cursor: grab;
  }
  input[type='range']::-moz-range-thumb {
    width: 20px;
    height: 20px;
    border: 2px solid var(--text-heading);
    border-radius: 50%;
    background: var(--chip-bg);
    pointer-events: auto;
    cursor: grab;
  }
  input[type='range']:focus-visible::-webkit-slider-thumb {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .legend {
    display: flex;
    justify-content: space-between;
    color: var(--text-muted);
  }
</style>
