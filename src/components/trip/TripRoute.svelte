<script lang="ts">
  // One trip, held open while its timeline and its bookings are read: they
  // share one model, as the Kotlin screens shared one view model.
  import { onDestroy } from 'svelte';
  import { TripModel, type TripTab } from '../../state/trip.svelte';
  import { ui, type TripView } from '../../state/ui.svelte';
  import type { FlightDraft } from '../../state/add-flight';
  import { layout } from '../../state/layout.svelte';
  import Icon from '../ui/Icon.svelte';
  import MapScreen from '../map/MapScreen.svelte';
  import TripCode from '../share/TripCode.svelte';
  import { shareTripFile } from '../../state/exports';
  import NumbersScreen from '../numbers/NumbersScreen.svelte';
  import NotesScreen from '../notes/NotesScreen.svelte';
  import AddFlight from '../segment/AddFlight.svelte';
  import SegmentScreen from '../segment/SegmentScreen.svelte';
  import ReferenceCard from '../segment/ReferenceCard.svelte';
  import DocumentViewer from '../docs/DocumentViewer.svelte';
  import ChecklistScreen from '../checklist/ChecklistScreen.svelte';
  import AfterTrip from './AfterTrip.svelte';
  import Modal from '../ui/Modal.svelte';
  import { provideTrip, type TripSheet } from './context';
  import TravelerProfile from '../people/TravelerProfile.svelte';
  import AddPlan from './AddPlan.svelte';
  import AddIdea from './AddIdea.svelte';
  import CurrencySheet from './CurrencySheet.svelte';
  import BudgetSheet from './BudgetSheet.svelte';
  import ExpenseSheet from './ExpenseSheet.svelte';
  import RateSheet from './RateSheet.svelte';
  import AddTraveler from './AddTraveler.svelte';
  import ScheduleIdea from './ScheduleIdea.svelte';
  import RemoveTraveler from './RemoveTraveler.svelte';
  import DeleteTrip from './DeleteTrip.svelte';
  import EditTrip from './EditTrip.svelte';
  import CopyTrip from './CopyTrip.svelte';
  import OnlineExtras from './OnlineExtras.svelte';
  import Reminders from './Reminders.svelte';
  import TripMenu from './TripMenu.svelte';
  import TripScreen from './TripScreen.svelte';

  let {
    tripId,
    segmentId,
    adding,
    view,
    draft,
    tab
  }: {
    tripId: string;
    segmentId?: string;
    adding?: 'flight';
    draft?: FlightDraft;
    view?: TripView;
    tab?: TripTab;
  } = $props();

  // svelte-ignore state_referenced_locally
  const model = new TripModel(tripId);
  // Something found in the trip's Ideas or Costs opens on that tab.
  $effect(() => {
    if (tab) model.tab = tab;
  });
  onDestroy(() => model.destroy());

  let sheet = $state.raw<TripSheet | null>(null);
  // What the dialog shows. It outlives [sheet] by the length of the closing
  // animation, so the content never reads a sheet that has gone.
  let shown = $state.raw<TripSheet>({ name: 'menu' });
  let sheetKey = $state(0);
  const close = () => (sheet = null);
  const open = (next: TripSheet) => {
    sheet = next;
    shown = next;
    sheetKey++;
  };
  provideTrip({ model, open, close });

  // A new booking beside the timeline starts at its top, whatever the last one scrolled to.
  let detail = $state<HTMLDivElement | null>(null);
  $effect(() => {
    void segmentId;
    detail?.scrollTo({ top: 0 });
  });

  // A trip deleted elsewhere (or never there) has nothing to show.
  $effect(() => {
    if (model.dossier === null) ui.go({ name: 'shelf' });
  });
</script>

{#if adding === 'flight'}
  <AddFlight {draft} />
{:else if view === 'map'}
  <MapScreen />
{:else if view === 'numbers'}
  <NumbersScreen />
{:else if view === 'notes'}
  <NotesScreen />
{:else if view === 'checklist'}
  <ChecklistScreen />
{:else if layout.wide}
  <!-- Two panes: the trip on the left, the open booking beside it. Each
       scrolls on its own, and Back closes the booking, not the trip. -->
  <div class="two-pane">
    <div class="pane pane-list">
      <div class="pane-scroll"><TripScreen /></div>
    </div>
    <div class="pane pane-detail">
      <div class="pane-scroll" bind:this={detail}>
        {#if segmentId}
          {#key segmentId}
            <SegmentScreen {segmentId} />
          {/key}
        {:else}
          <div class="pane-empty">
            <Icon name="ticket" />
            <p class="empty-title">Nothing open</p>
            <p class="empty-text">Choose a booking on the timeline and it opens here, beside it.</p>
          </div>
        {/if}
      </div>
    </div>
  </div>
{:else if segmentId}
  {#key segmentId}
    <SegmentScreen {segmentId} />
  {/key}
{:else}
  <TripScreen />
{/if}

{#if sheet}
  {@const current = shown}
  <Modal contentKey={sheetKey} onclose={close}>
    {#key sheetKey}
      {#if current.name === 'menu'}
        <TripMenu />
      {:else if current.name === 'edit'}
        <EditTrip />
      {:else if current.name === 'copy'}
        <CopyTrip />
      {:else if current.name === 'reminders'}
        <Reminders />
      {:else if current.name === 'online'}
        <OnlineExtras />
      {:else if current.name === 'delete'}
        <DeleteTrip />
      {:else if current.name === 'budget'}
        <BudgetSheet />
      {:else if current.name === 'expense'}
        <ExpenseSheet existing={current.expense} fromBooking={current.fromBooking} />
      {:else if current.name === 'rate'}
        <RateSheet currency={current.currency} />
      {:else if current.name === 'settleCurrency'}
        <CurrencySheet />
      {:else if current.name === 'tripCode'}
        <TripCode
          onsendfile={() => {
            close();
            void shareTripFile(model);
          }}
        />
      {:else if current.name === 'addIdea'}
        <AddIdea />
      {:else if current.name === 'scheduleIdea'}
        <ScheduleIdea idea={current.idea} />
      {:else if current.name === 'addTraveler'}
        <AddTraveler />
      {:else if current.name === 'editTraveler'}
        {@const traveler = current.traveler}
        <TravelerProfile
          {traveler}
          onclose={close}
          onremove={() => open({ name: 'removeTraveler', traveler })}
        />
      {:else if current.name === 'removeTraveler'}
        <RemoveTraveler traveler={current.traveler} />
      {:else if current.name === 'addPlan'}
        <AddPlan stay={current.stay} />
      {:else if current.name === 'reference'}
        <ReferenceCard label={current.label} code={current.code} onclose={close} />
      {:else if current.name === 'document'}
        <DocumentViewer documentId={current.documentId} onclose={close} />
      {:else if current.name === 'afterTrip'}
        <AfterTrip />
      {/if}
    {/key}
  </Modal>
{/if}

<style>
  /* A trip is two panes, each scrolling on its own: the timeline at about
   420px and the open booking beside it. The list pane is the FAB's
   containing block (contain: layout), so the add button sits at the foot of
   the timeline, not over the booking. Opening, changing or closing a
   booking moves only the right pane (data-nav="pane"). */
  .two-pane {
    position: fixed;
    inset: 0;
    display: grid;
    grid-template-columns: minmax(22rem, 27rem) minmax(0, 1fr);
  }
  .pane-scroll {
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: calc(var(--inset-top) + var(--space-6)) var(--space-5) calc(var(--inset-bottom) + var(--space-6));
  }
  .pane-list .pane-scroll {
    padding-left: calc(var(--inset-left) + var(--space-5));
  }
  .pane-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    height: 100%;
    text-align: center;
    color: var(--text-dim);
  }
  .pane-empty :global(svg) {
    width: 32px;
    height: 32px;
    color: var(--text-faint);
  }
</style>
