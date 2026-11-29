<script lang="ts">
  // A second clock on bookings away from home: set once, from wherever the
  // phone is, so a hotel's check-in in Tokyo also reads as the time it is at
  // home. Off by default.
  import { systemZone } from '../../domain/time';
  import { zoneTitle } from '../../domain/time-text';
  import { settings } from '../../state/app';

  const here = systemZone();
</script>

<div class="menu-item static home-setting">
  <span class="menu-text">
    <span class="t-body-small" id="home-setting-label">Home time</span>
    <span class="t-hint">
      {settings.homeZone
        ? `Bookings elsewhere also show the time in ${zoneTitle(settings.homeZone)}.`
        : 'A second clock on bookings away from home.'}
    </span>
  </span>
  <div class="segmented" role="radiogroup" aria-labelledby="home-setting-label">
    <button
      type="button"
      role="radio"
      aria-checked={settings.homeZone === null}
      onclick={() => settings.setHomeZone(null)}>Off</button
    >
    <button
      type="button"
      role="radio"
      aria-checked={settings.homeZone !== null}
      onclick={() => settings.setHomeZone(settings.homeZone ?? here)}>On</button
    >
  </div>
  {#if settings.homeZone !== null && settings.homeZone !== here}
    <button type="button" class="link-button" onclick={() => settings.setHomeZone(here)}>
      Home is here now ({zoneTitle(here)})
    </button>
  {/if}
</div>

<style>
  .home-setting {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-3);
  }
  .home-setting .segmented,
  .home-setting .link-button {
    align-self: flex-start;
  }
</style>
