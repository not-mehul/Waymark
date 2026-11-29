<script lang="ts">
  // Days along the bottom, hours up the side. Two shades of one hue, moving
  // and booked, both named in the legend beneath: never colour alone.
  interface DayColumn {
    key: string;
    label: string;
    moving: number;
    booked: number;
    today: boolean;
  }
  let { days }: { days: DayColumn[] } = $props();
  const peak = $derived(Math.max(4, ...days.map((d) => d.moving + d.booked)));
</script>

{#if days.length > 0}
  <div class="day-load">
    <div class="day-columns" aria-hidden="true">
      {#each days as day (day.key)}
        <span class="day-column" class:today={day.today}>
          <span class="chart-part half" style:height="{(day.booked / peak) * 100}%"></span>
          <span class="chart-part full" style:height="{(day.moving / peak) * 100}%"></span>
        </span>
      {/each}
    </div>
    <div class="bar-head">
      <span class="t-field-label dim">{days[0]!.label}</span>
      <span class="t-field-label dim">{days.at(-1)!.label}</span>
    </div>
    <div class="legend">
      <span class="legend-item"><span class="swatch full"></span>Moving</span>
      <span class="legend-item"><span class="swatch half"></span>Booked</span>
    </div>
  </div>
{/if}

<style>
  .day-columns {
    display: flex;
    align-items: stretch;
    gap: 3px;
    height: 128px;
    border-bottom: 1px solid var(--border-soft);
    background: linear-gradient(var(--border-faint), var(--border-faint)) 0 50% / 100% 1px no-repeat;
  }
  .day-column {
    flex: 1;
    min-width: 2px;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 0;
    position: relative;
  }
  .day-column .chart-part {
    border-radius: var(--corner-xs);
  }
  .day-column.today::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--accent-bright);
  }
</style>
