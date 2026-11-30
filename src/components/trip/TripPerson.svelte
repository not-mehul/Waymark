<script lang="ts">
  // One person, as this trip sees them: what they are booked on, anything
  // about their papers that runs out too soon, and a note for this trip only.
  // The standing profile (seat, numbers, passports) lives under Settings → People.
  import { documentWarnings, warningText } from '../../domain/before-you-go';
  import { displayName, initials, segmentStart, segmentTitle, type Traveler } from '../../domain/model';
  import { coverage } from '../../domain/party-split';
  import { clock, dayCompact } from '../../domain/time-text';
  import Field from '../ui/Field.svelte';
  import Icon from '../ui/Icon.svelte';
  import NoticeBanner from '../ui/NoticeBanner.svelte';
  import { useTrip } from './context';

  let { traveler }: { traveler: Traveler } = $props();
  const { model, open, close } = useTrip();

  const person = $derived(model.party.find((t) => t.id === traveler.id) ?? traveler);
  const entry = $derived(
    model.dossier ? coverage(model.dossier).find((e) => e.traveler.id === traveler.id) : undefined
  );
  const warnings = $derived(
    model.dossier
      ? documentWarnings(model.dossier)
          .filter((w) => w.traveler.id === traveler.id)
          .map(warningText)
      : []
  );
  // svelte-ignore state_referenced_locally
  let note = $state(model.dossier?.trip.partyNotes?.[traveler.id] ?? '');
  const saveNote = () => model.setPartyNote(traveler.id, note);

  const stats = $derived([
    { value: entry?.flightCount ?? 0, label: 'Flights' },
    { value: entry?.segmentCount ?? 0, label: 'Plans' },
    { value: entry?.hasLodging ? '✓' : '—', label: 'Stay' }
  ]);
</script>

<div class="person">
  <span class="party-mark hero-mark">{initials(person)}</span>
  <h2 class="modal-title person-name" id="modal-title" tabindex="-1">{person.fullName}</h2>
  {#if person.nickname}<p class="t-hint">{person.nickname}</p>{/if}

  <div class="stats person-stats">
    {#each stats as stat (stat.label)}
      <div><span class="t-stat">{stat.value}</span><span class="t-field-label">{stat.label}</span></div>
    {/each}
  </div>
</div>

<div class="modal-form">
  {#each warnings as warning (warning)}
    <NoticeBanner headline={warning} />
  {/each}

  {#if entry && entry.missingFromSegments.length > 0}
    <div class="field">
      <span class="t-field-label">Not on</span>
      <ul class="not-on">
        {#each entry.missingFromSegments as s (s.id)}
          {@const at = segmentStart(s)}
          <li class="t-body-small">
            {segmentTitle(s)}
            <span class="t-data-small muted">{dayCompact(at.toPlainDate())} {clock(at)}</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  <Field
    label="Notes for this trip"
    id="person-note"
    rows={3}
    placeholder="e.g. Arrives a day late"
    bind:value={() => note, (v) => (note = v)}
  />
  {#if note.trim() !== (model.dossier?.trip.partyNotes?.[traveler.id] ?? '')}
    <button type="button" class="btn btn-primary btn-block" onclick={saveNote}>
      <Icon name="check" /> Save
    </button>
  {/if}

  <div class="person-actions">
    <button
      type="button"
      class="person-action"
      onclick={() => {
        model.showOnly(person.id);
        model.tab = 'TIMELINE';
        close();
      }}
    >
      <Icon name="route" /><span>Their plans</span>
    </button>
    <button
      type="button"
      class="person-action"
      onclick={() => open({ name: 'editTraveler', traveler: person })}
    >
      <Icon name="edit" /><span>Profile</span>
    </button>
    <button
      type="button"
      class="person-action danger"
      aria-label="Remove {displayName(person)} from this trip"
      onclick={() => open({ name: 'removeTraveler', traveler: person })}
    >
      <Icon name="trash" /><span>Remove</span>
    </button>
  </div>
</div>

<style>
  .person {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    padding-top: var(--space-2);
    text-align: center;
  }
  .hero-mark {
    width: 72px;
    height: 72px;
    font-size: 1.6rem;
  }
  .person-name {
    margin: var(--space-2) 0 0;
    font-size: 1.75rem;
  }
  .person-stats {
    justify-content: space-around;
    width: 100%;
    margin-top: var(--space-3);
  }
  .person-stats > div {
    align-items: center;
  }
  .not-on {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .person-actions {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-2);
  }
  .person-action {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
    min-height: 72px;
    padding: var(--space-3) 2px;
    border: 1px solid var(--border-soft);
    border-radius: var(--corner-md);
    background: var(--chip-bg);
    color: var(--text-body);
    font: inherit;
  }
  .person-action.danger {
    color: var(--danger);
  }
</style>
