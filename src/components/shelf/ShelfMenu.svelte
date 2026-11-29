<script lang="ts">
  import { backUpEveryTrip } from '../../state/actions';
  import { relative } from '../../domain/time-text';
  import { settings } from '../../state/app';
  import { ui } from '../../state/ui.svelte';
  import type { IconName } from '../../util/icons';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import ThemeSetting from '../ui/ThemeSetting.svelte';
  import HomeTimeSetting from '../ui/HomeTimeSetting.svelte';

  /** The file picker lives in App, so it outlasts this dialog. */
  let { onpickfile }: { onpickfile: () => void } = $props();

  const items: { icon: IconName; label: string; act: () => void }[] = [
    {
      icon: 'users',
      label: 'People',
      act: () => {
        ui.close();
        ui.go({ name: 'people' });
      }
    },
    {
      icon: 'chart',
      label: 'Every trip, counted',
      act: () => ui.open({ name: 'lifetime' })
    },
    {
      icon: 'save',
      label: 'Back up every trip',
      act: () => {
        ui.close();
        void backUpEveryTrip();
      }
    },
    {
      icon: 'lock',
      label: 'Back up, locked with a passphrase',
      act: () => ui.open({ name: 'lockedBackup' })
    },
    {
      icon: 'refresh',
      label: 'Backups and sync',
      act: () => ui.open({ name: 'sync' })
    },
    {
      icon: 'upload',
      label: 'Open a backup, a trip, a calendar file or a pass',
      act: () => {
        ui.close();
        onpickfile();
      }
    }
  ];
</script>

<ModalHead eyebrow="Every trip" title="Waymark" />
<ul class="menu-list">
  {#each items as item (item.label)}
    <li>
      <button type="button" class="menu-item" onclick={item.act}>
        <Icon name={item.icon} />
        <span>{item.label}</span>
      </button>
    </li>
  {/each}
</ul>
<hr class="hairline" />
<ThemeSetting />
<HomeTimeSetting />
<hr class="hairline" />
<p class="t-hint">
  A backup is one file with every trip in it. Keep it wherever you keep things; open it on a new phone to
  bring everything across.
  {#if settings.lastBackupAt}Last backed up {relative(settings.lastBackupAt)}.{/if}
</p>
