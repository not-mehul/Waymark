<script lang="ts">
  // Settings, laid out as Ledger's: the theme, the people and numbers across
  // every trip, backup (where, how often, now, and restoring), permissions,
  // and the version.
  import { onMount } from 'svelte';
  import { relative } from '../../domain/time-text';
  import { callNative } from '../../platform/native';
  import { settings } from '../../state/app';
  import { backupToDocuments, folderSync, type SyncResult } from '../../state/keeping.svelte';
  import { BACKUP_EVERY, type BackupEvery } from '../../state/settings.svelte';
  import { APP_VERSION } from '../../state/app';
  import { ui } from '../../state/ui.svelte';
  import type { IconName } from '../../util/icons';
  import Icon from '../ui/Icon.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import PriceMeter from './PriceMeter.svelte';
  import ThemeSetting from '../ui/ThemeSetting.svelte';

  /** The file picker lives in App, so it outlasts this screen's dialogs. */
  let { onpickfile }: { onpickfile: () => void } = $props();

  const EVERY_LABEL: Record<BackupEvery, string> = {
    DAILY: 'Daily',
    WEEKLY: 'Weekly',
    MONTHLY: 'Monthly',
    OFF: 'Off'
  };

  let working = $state(false);
  let failed = $state(false);
  const last = $derived(settings.syncFolder ? settings.lastSyncAt : settings.lastBackupAt);
  const status = $derived(
    working ? 'Backing up…' : failed ? 'Last backup failed' : last ? `Last ${relative(last)}` : 'Not yet'
  );

  function report(result: SyncResult) {
    failed = result === 'failed';
    if (result === 'conflicts') ui.notify('Synced. Both phones changed a trip: both copies kept.', 'info');
  }

  async function backUpNow() {
    working = true;
    try {
      if (folderSync.on) report(await folderSync.now());
      else {
        await backupToDocuments();
        failed = false;
      }
    } catch (err) {
      console.error('Backup', err);
      failed = true;
    } finally {
      working = false;
    }
  }

  async function chooseFolder() {
    working = true;
    try {
      report(await folderSync.choose());
    } finally {
      working = false;
    }
  }

  // Notifications: the one permission Waymark asks for.
  let allowed = $state<boolean | null>(null);
  async function readPermission() {
    allowed = await callNative<boolean>('notificationsAllowed').catch(() => null);
  }
  async function allowAll() {
    const granted = await callNative<boolean>('requestNotifications').catch(() => false);
    // Turned down before: the system no longer asks, so its settings page is the way back.
    if (!granted) await callNative('openNotificationSettings').catch(() => undefined);
    await readPermission();
  }
  onMount(() => {
    void readPermission();
    const again = () => document.visibilityState === 'visible' && void readPermission();
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  });

  const rows: { icon: IconName; label: string; act: () => void }[] = [
    { icon: 'users', label: 'People', act: () => ui.go({ name: 'people' }) },
    { icon: 'chart', label: 'Stats', act: () => ui.open({ name: 'lifetime' }) },
    { icon: 'upload', label: 'Import', act: () => onpickfile() }
  ];
</script>

<section class="screen settings" aria-labelledby="settings-title">
  <header class="screen-head">
    <button type="button" class="btn-icon" aria-label="Back" onclick={() => ui.go({ name: 'shelf' })}>
      <Icon name="arrowLeft" />
    </button>
    <h1 class="t-card-title" id="settings-title">Settings</h1>
  </header>

  <SectionHeader label="Theme" />
  <ThemeSetting />

  <SectionHeader label="Trips" />
  <div class="panel settings-group">
    {#each rows as row (row.label)}
      <button type="button" class="settings-row" onclick={row.act}>
        <Icon name={row.icon} />
        <span class="settings-row-title">{row.label}</span>
        <Icon name="chevronRight" />
      </button>
    {/each}
  </div>

  <SectionHeader label="Prices" />
  <div class="panel settings-group"><PriceMeter /></div>

  <SectionHeader label="Backup" />
  <div class="panel settings-group">
    <div class="settings-row">
      <Icon name="folder" />
      <span class="settings-row-text">
        <span class="settings-row-title">Folder</span>
        <span class="t-hint" id="backup-folder">{settings.syncFolder?.name || 'Documents/Waymark'}</span>
      </span>
      {#if settings.syncFolder}
        <button
          type="button"
          class="btn-icon"
          aria-label="Back to Documents/Waymark"
          onclick={() => folderSync.stop()}
        >
          <Icon name="x" />
        </button>
      {/if}
      <button type="button" class="btn btn-muted" disabled={working} onclick={chooseFolder}>
        {settings.syncFolder ? 'Change' : 'Choose'}
      </button>
    </div>
  </div>
  <div class="segmented full every" role="radiogroup" aria-label="Back up">
    {#each BACKUP_EVERY as every (every)}
      <button
        type="button"
        role="radio"
        aria-checked={settings.backupEvery === every}
        onclick={() => settings.setBackupEvery(every)}>{EVERY_LABEL[every]}</button
      >
    {/each}
  </div>
  <p class="t-hint backup-status" class:critical={failed} role="status" aria-live="polite">{status}</p>
  <div class="backup-actions">
    <button type="button" class="btn btn-muted" onclick={onpickfile}>
      <Icon name="upload" /> Restore
    </button>
    <button type="button" class="btn btn-primary" disabled={working} onclick={backUpNow}>
      <Icon name="refresh" />
      {settings.syncFolder ? 'Sync now' : 'Back up now'}
    </button>
  </div>

  <SectionHeader label="Permissions" />
  <div class="panel settings-group">
    <div class="settings-row">
      <Icon name="bell" />
      <span class="settings-row-text">
        <span class="settings-row-title">Notifications</span>
        <span class="t-hint">{allowed === null ? '…' : allowed ? 'Allowed' : 'Off'}</span>
      </span>
      {#if allowed !== true}
        <button type="button" class="btn btn-secondary" onclick={allowAll}>
          <Icon name="shield" /> Allow all
        </button>
      {/if}
    </div>
  </div>

  <SectionHeader label="About" />
  <div class="panel settings-group">
    <button type="button" class="settings-row" onclick={() => ui.open({ name: 'about' })}>
      <Icon name="info" />
      <span class="settings-row-title">Waymark {APP_VERSION}</span>
      <Icon name="chevronRight" />
    </button>
  </div>
</section>

<style>
  .settings-group {
    display: flex;
    flex-direction: column;
    padding: 0;
  }
  .settings-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 56px;
    padding: var(--space-2) var(--space-4);
    color: var(--text-heading);
    text-align: left;
    background: none;
    border: 0;
  }
  .settings-row + .settings-row {
    border-top: 1px solid var(--border-subtle);
  }
  button.settings-row {
    cursor: pointer;
  }
  .settings-row-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .settings-row-title {
    flex: 1;
  }
  .every {
    margin-top: var(--space-3);
  }
  .backup-status {
    margin: var(--space-2) 0 0;
  }
  .backup-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .backup-actions .btn {
    justify-content: center;
    min-width: 0;
  }
</style>
