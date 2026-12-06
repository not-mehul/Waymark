<script lang="ts">
  import { keepDraft } from '../../state/ui.svelte';
  import { displayName, initials } from '../../domain/model';
  import Field from '../ui/Field.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import { useTrip } from './context';

  const { model, close, open } = useTrip();
  // Closed half-filled, the draft goes with Undo, which reopens it (style.md §8.12).
  let added = false;
  const back = keepDraft<{ name: string; nickname: string }>(
    'addTraveler',
    { name: '', nickname: '' },
    {
      read: (): { name: string; nickname: string } => ({ name, nickname }),
      saved: () => added,
      reopen: () => open({ name: 'addTraveler' })
    }
  );
  let name = $state(back?.name ?? '');
  let nickname = $state(back?.nickname ?? '');

  async function add() {
    if (name.trim() === '') return;
    added = true;
    close();
    await model.addTraveler(name, nickname);
  }

  async function bring(travelerId: string) {
    added = true;
    close();
    await model.addExistingTraveler(travelerId);
  }
</script>

<ModalHead eyebrow="Party" title="Add traveler" />
<form
  class="modal-form"
  onsubmit={(ev) => {
    ev.preventDefault();
    void add();
  }}
>
  <!-- Somebody who has travelled with you before comes with their profile filled in. -->
  {#if model.otherTravelers.length > 0}
    <div class="field">
      <span class="t-field-label">Travelled with you before</span>
      <div class="chip-row">
        {#each model.otherTravelers as other (other.id)}
          <button type="button" class="chip with-mark" aria-pressed="false" onclick={() => bring(other.id)}>
            <span class="party-mark tiny">{initials(other)}</span>{displayName(other)}
          </button>
        {/each}
      </div>
    </div>
    <span class="t-field-label">Or someone new</span>
  {/if}
  <Field
    label="Full name"
    id="new-traveler-name"
    placeholder="As printed on the passport"
    bind:value={name}
  />
  <Field label="Known as" id="new-traveler-nickname" placeholder="Optional" bind:value={nickname} />
  <button type="submit" class="btn btn-primary btn-block" disabled={name.trim() === ''}>Add</button>
</form>
