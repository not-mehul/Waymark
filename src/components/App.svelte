<script lang="ts">
  import { onMount } from 'svelte';
  import { loadCatalog } from '../catalog/load';
  import { callNative } from '../platform/native';
  import { runHandover } from '../share/handover';
  import { listenToShell, nativeHandover, startShellSync } from '../state/shell.svelte';
  import { startKeeping } from '../state/keeping.svelte';
  import { openTripFile } from '../state/actions';
  import { trips } from '../state/app';
  import { ui } from '../state/ui.svelte';
  import People from './people/People.svelte';
  import TravelerProfile from './people/TravelerProfile.svelte';
  import About from './shelf/About.svelte';
  import IdleCompass from './shelf/IdleCompass.svelte';
  import ImportPreview from './shelf/ImportPreview.svelte';
  import NewTrip from './shelf/NewTrip.svelte';
  import Problem from './shelf/Problem.svelte';
  import Shelf from './shelf/Shelf.svelte';
  import SharedBookings from './shelf/SharedBookings.svelte';
  import Lifetime from './shelf/Lifetime.svelte';
  import LockedBackup from './shelf/LockedBackup.svelte';
  import Unlock from './shelf/Unlock.svelte';
  import Search from './shelf/Search.svelte';
  import SyncSheet from './shelf/SyncSheet.svelte';
  import ShelfMenu from './shelf/ShelfMenu.svelte';
  import TripRoute from './trip/TripRoute.svelte';
  import IdleDock from './ui/IdleDock.svelte';
  import Modal from './ui/Modal.svelte';
  import { Toast } from 'dusk-dawn';

  // Any type: file managers and mail apps disagree about what a .json is.
  let filePicker: HTMLInputElement;

  onMount(() => {
    // The shelf is on screen: tell the shell, which reports the app fully drawn.
    requestAnimationFrame(() => void callNative('ready').catch(() => undefined));
    // Every station and city, for reading places typed into a booking. Fetched
    // once, beside the page; nothing on the shelf waits for it.
    loadCatalog().catch((err: unknown) => console.error('Catalog', err));
    void (async () => {
      await trips.repair();
      // The Kotlin app's last copy of every trip, on the first launch after it.
      const handover = await runHandover(nativeHandover, trips).catch((err: unknown) => ({
        outcome: 'failed' as const,
        reason: String(err)
      }));
      if (handover.outcome === 'imported') {
        ui.notify(
          handover.trips === 1 ? 'One trip moved across.' : `${handover.trips} trips moved across.`,
          'success'
        );
      } else if (handover.outcome === 'failed') {
        console.error('Handover failed', handover.reason);
        ui.notify(
          'Some trips could not be moved across yet. They are safe, and the next start tries again.',
          'error'
        );
      } else if (handover.outcome === 'stranded') {
        ui.open({
          name: 'problem',
          title: 'Your earlier trips are not here yet',
          detail:
            'This version of Waymark cannot read the earlier one’s storage directly. Open a backup from the menu: “Back up every trip” in the earlier version made one.'
        });
      }
      // After the handover, so a trip shared in at launch opens over the moved trips.
      listenToShell();
      startShellSync();
      startKeeping();
    })();
  });
</script>

{#if ui.screen.name === 'people'}
  <People />
{:else if ui.screen.name === 'trip'}
  {#key ui.screen.tripId}
    <TripRoute
      tripId={ui.screen.tripId}
      segmentId={ui.screen.segmentId}
      adding={ui.screen.adding}
      draft={ui.screen.draft}
      tab={ui.screen.tab}
      view={ui.screen.view}
    />
  {/key}
{:else}
  <Shelf />
{/if}

{#if ui.modal}
  {@const modal = ui.modal}
  <Modal contentKey={ui.modalKey} onclose={() => ui.close()}>
    {#key ui.modalKey}
      {#if modal.name === 'newTrip'}
        <NewTrip />
      {:else if modal.name === 'shelfMenu'}
        <ShelfMenu onpickfile={() => filePicker.click()} />
      {:else if modal.name === 'about'}
        <About />
      {:else if modal.name === 'import'}
        <ImportPreview
          bundles={modal.bundles}
          existing={modal.existing}
          backup={modal.backup}
          skipped={modal.skipped}
        />
      {:else if modal.name === 'problem'}
        <Problem title={modal.title} detail={modal.detail} />
      {:else if modal.name === 'traveler'}
        <TravelerProfile traveler={modal.traveler} />
      {:else if modal.name === 'sharedBookings'}
        <SharedBookings reading={modal.reading} tripId={modal.tripId} />
      {:else if modal.name === 'lifetime'}
        <Lifetime />
      {:else if modal.name === 'lockedBackup'}
        <LockedBackup />
      {:else if modal.name === 'unlock'}
        <Unlock text={modal.text} />
      {:else if modal.name === 'search'}
        <Search />
      {:else if modal.name === 'sync'}
        <SyncSheet />
      {/if}
    {/key}
  </Modal>
{/if}

<IdleDock label="A compass" disabled={ui.screen.name !== 'shelf' || !!ui.modal}><IdleCompass /></IdleDock>

<Toast
  toast={ui.toast}
  onpause={() => ui.pauseToast()}
  onresume={() => ui.resumeToast()}
  onaction={() => ui.actOnToast()}
/>

<input
  bind:this={filePicker}
  type="file"
  hidden
  onchange={(ev) => {
    const file = ev.currentTarget.files?.[0];
    ev.currentTarget.value = '';
    if (file) void openTripFile(file);
  }}
/>
