<script lang="ts">
  // A locked backup, opened: its passphrase first, then the same preview as
  // any backup, before anything on the phone changes.
  import { systemZone } from '../../domain/time';
  import { readIncomingText } from '../../share/incoming-file';
  import { unlockText } from '../../share/locked';
  import { showFileReading } from '../../state/actions';
  import { ui } from '../../state/ui.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';

  let { text }: { text: string } = $props();
  let passphrase = $state('');
  let busy = $state(false);
  let wrong = $state(false);

  async function open() {
    if (busy || passphrase === '') return;
    busy = true;
    const result = await unlockText(text, passphrase);
    busy = false;
    if (result.kind === 'wrong') {
      wrong = true;
      return;
    }
    if (result.kind === 'damaged') {
      ui.open({
        name: 'problem',
        title: 'That locked backup is damaged',
        detail: 'Part of it is missing or changed, so it cannot be opened with any passphrase.'
      });
      return;
    }
    await showFileReading(readIncomingText(result.text, systemZone()));
  }
</script>

<ModalHead eyebrow="Open in Waymark" title="A locked backup" />
<form
  class="modal-form"
  onsubmit={(ev) => {
    ev.preventDefault();
    void open();
  }}
>
  <div class="field">
    <label class="t-field-label" for="unlock-passphrase">Its passphrase</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input
      id="unlock-passphrase"
      class="input"
      type="password"
      autocomplete="current-password"
      enterkeyhint="done"
      autofocus
      bind:value={passphrase}
      oninput={() => (wrong = false)}
      aria-invalid={wrong}
    />
    {#if wrong}<span class="t-hint critical" role="alert">That passphrase does not open it.</span>{/if}
  </div>
  <div class="btn-row">
    <button type="button" class="btn btn-muted" onclick={() => ui.close()}>Cancel</button>
    <button type="submit" class="btn btn-primary" disabled={busy || passphrase === ''}>
      <Icon name="download" />
      {busy ? 'Opening…' : 'Open'}
    </button>
  </div>
</form>
