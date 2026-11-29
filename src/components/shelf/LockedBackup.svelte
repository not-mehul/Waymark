<script lang="ts">
  // A backup for somewhere other people's computers can see it: a cloud
  // folder, an email to oneself. Sealed with a passphrase that only the
  // traveler knows, and that Waymark cannot recover.
  import { MIN_PASSPHRASE } from '../../share/locked';
  import { backUpEveryTrip } from '../../state/actions';
  import { ui } from '../../state/ui.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';

  let passphrase = $state('');
  let again = $state('');
  let busy = $state(false);
  const short = $derived(passphrase.length > 0 && passphrase.length < MIN_PASSPHRASE);
  const mismatch = $derived(again.length > 0 && again !== passphrase);
  const ready = $derived(passphrase.length >= MIN_PASSPHRASE && again === passphrase && !busy);

  async function lock() {
    if (!ready) return;
    busy = true;
    const chosen = passphrase;
    passphrase = '';
    again = '';
    ui.close();
    await backUpEveryTrip(chosen);
  }
</script>

<ModalHead eyebrow="Every trip" title="A locked backup" />
<form
  class="modal-form"
  onsubmit={(ev) => {
    ev.preventDefault();
    void lock();
  }}
>
  <p class="t-hint">
    For a backup kept in a cloud folder or sent by email: without the passphrase it cannot be opened. Waymark
    cannot open it either, so a forgotten passphrase is a lost backup.
  </p>
  <div class="field">
    <label class="t-field-label" for="lock-passphrase">Passphrase</label>
    <input
      id="lock-passphrase"
      class="input"
      type="password"
      autocomplete="new-password"
      enterkeyhint="next"
      bind:value={passphrase}
      aria-describedby="lock-passphrase-hint"
    />
    <span class="t-hint" id="lock-passphrase-hint" class:critical={short}>
      At least {MIN_PASSPHRASE} characters. A few unrelated words is easier to remember than a jumble.
    </span>
  </div>
  <div class="field">
    <label class="t-field-label" for="lock-again">The same again</label>
    <input
      id="lock-again"
      class="input"
      type="password"
      autocomplete="new-password"
      enterkeyhint="done"
      bind:value={again}
      aria-invalid={mismatch}
    />
    {#if mismatch}<span class="t-hint critical">The two are not the same.</span>{/if}
  </div>
  <div class="btn-row">
    <button type="button" class="btn btn-muted" onclick={() => ui.close()}>Cancel</button>
    <button type="submit" class="btn btn-primary" disabled={!ready}><Icon name="save" /> Back up</button>
  </div>
</form>
