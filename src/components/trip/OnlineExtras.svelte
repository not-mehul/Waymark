<script lang="ts">
  // The one place Waymark goes online: the weather (Open-Meteo, sent a place
  // to about a kilometre and the dates) and the day's rates (the ECB, through
  // Frankfurter). Off, it makes no network request at all.
  import { Switch } from 'dusk-dawn';
  import { settings } from '../../state/app';
  import ModalHead from '../ui/ModalHead.svelte';
  import { useTrip } from './context';

  const { close } = useTrip();
</script>

<ModalHead title="Online" />
<div class="switch-group">
  <Switch
    checked={settings.onlineExtras}
    label="Weather and rates"
    hint="Open-Meteo · ECB. Only places and dates are sent."
    onchange={(on) => settings.setOnlineExtras(on)}
  />
</div>
<p class="t-hint">Off: Waymark goes online for nothing.</p>
<button type="button" class="btn btn-muted btn-block" onclick={close}>Done</button>

<style>
  .switch-group {
    margin: var(--space-3) 0;
    border-top: 1px solid var(--border-faint);
    border-bottom: 1px solid var(--border-faint);
  }
</style>
