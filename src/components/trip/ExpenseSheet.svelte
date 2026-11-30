<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    categoryOfBooking,
    displayName,
    EXPENSE_CATEGORY_LABEL,
    moneyAmountText,
    formatMoney,
    parseMoney,
    segmentStart,
    segmentTitle,
    SPENDING_CATEGORIES,
    type Expense,
    type ExpenseCategory,
    type ExpenseSplit,
    type Segment
  } from '../../domain/model';
  import { newId } from '../../db/trips';
  import Documents from '../docs/Documents.svelte';
  import { compareDates, systemZone, todayIn } from '../../domain/time';
  import { tripDays } from '../../state/idea-plan';
  import { currencyOn, isCurrency } from '../../state/costs-logic';
  import DateField from '../ui/DateField.svelte';
  import Field from '../ui/Field.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import { useTrip } from './context';

  let { existing, fromBooking }: { existing: Expense | null; fromBooking?: Segment } = $props();
  const { model, close } = useTrip();
  const costs = model.costs;
  const party = costs.party;
  // A new expense starts on today when the trip is under way, else on the
  // trip's nearest day: one logged before leaving is usually a deposit for it.
  const today = (() => {
    const now = todayIn(systemZone());
    const days = tripDays(model.dossier);
    const first = days[0];
    const last = days[days.length - 1];
    if (!first || !last) return now;
    if (compareDates(now, first) < 0) return first;
    if (compareDates(now, last) > 0) return last;
    return now;
  })();

  // svelte-ignore state_referenced_locally
  const start = existing;
  // svelte-ignore state_referenced_locally
  const booking = fromBooking ?? null;
  // A new expense has its id from the start, so a receipt can be kept before Save.
  const expenseId = start?.id ?? newId('exp');
  let saved = false;
  let description = $state(start?.description ?? (booking ? segmentTitle(booking) : ''));
  let day = $state(start?.spentOn ?? (booking ? segmentStart(booking).toPlainDate() : today));
  let currency = $state(
    start?.amount.currency ?? booking?.price?.currency ?? currencyOn(model.dossier, today, costs.settle)
  );
  let amount = $state(
    start ? moneyAmountText(start.amount) : booking?.price ? moneyAmountText(booking.price) : ''
  );
  let paidBy = $state(start?.paidBy ?? party[0]?.id ?? '');
  let among = $state.raw<string[]>(
    start && start.splitAmong.length > 0
      ? [...start.splitAmong]
      : start?.split
        ? Object.keys(start.split.parts)
        : booking && booking.travelerIds.length > 0
          ? [...booking.travelerIds]
          : party.map((t) => t.id)
  );
  let category = $state<ExpenseCategory>(
    start?.category ?? (booking ? categoryOfBooking(booking.kind) : 'FOOD')
  );

  // Evenly, by shares, or by exact amounts; each part as typed.
  type SplitBy = 'EVEN' | ExpenseSplit['by'];
  let splitBy = $state<SplitBy>(start?.split?.by ?? 'EVEN');
  let partText = $state<Record<string, string>>(
    start?.split
      ? Object.fromEntries(
          Object.entries(start.split.parts).map(([id, n]) => [
            id,
            start.split!.by === 'AMOUNTS'
              ? moneyAmountText({ minor: n, currency: start.amount.currency })
              : String(n)
          ])
        )
      : {}
  );
  const SPLIT_LABEL: Record<SplitBy, string> = { EVEN: 'Evenly', SHARES: 'By shares', AMOUNTS: 'By amounts' };
  /** The split as stored, or the reason it is not one yet. */
  const split = $derived.by((): { split: ExpenseSplit | null } | { problem: string } => {
    if (splitBy === 'EVEN' || among.length < 2) return { split: null };
    const parts: Record<string, number> = {};
    for (const id of among) {
      const text = (partText[id] ?? (splitBy === 'SHARES' ? '1' : '')).trim();
      const n = splitBy === 'SHARES' ? Number(text) : parseMoney(text || '0', currency)?.minor;
      if (n === undefined || !Number.isSafeInteger(n) || n < 0) {
        return {
          problem:
            splitBy === 'SHARES'
              ? 'A share is a whole number: 1, 2, 3.'
              : `Each part is an amount of ${currency}.`
        };
      }
      if (n > 0) parts[id] = n;
    }
    if (Object.keys(parts).length === 0) return { problem: 'Somebody has to have a part of it.' };
    if (splitBy === 'AMOUNTS' && money) {
      const sum = Object.values(parts).reduce((a, b) => a + b, 0);
      if (sum !== money.minor) {
        const gap = formatMoney({ minor: Math.abs(money.minor - sum), currency });
        return { problem: sum < money.minor ? `${gap} still to share out.` : `${gap} more than it cost.` };
      }
    }
    return { split: { by: splitBy, parts } };
  });
  const splitProblem = $derived('problem' in split ? split.problem : null);

  // A receipt kept for an expense that was then not saved goes with it.
  onDestroy(() => {
    if (!saved && !start) void costs.dropReceipts(expenseId);
  });
  let otherCurrency = $state(false);
  let typed = $state('');

  const money = $derived(parseMoney(amount, currency));
  const valid = $derived(
    description.trim() !== '' && money !== null && paidBy !== '' && among.length > 0 && splitProblem === null
  );
  const offered = $derived([
    ...new Set([currencyOn(model.dossier, day, costs.settle), costs.settle, currency])
  ]);

  async function save() {
    if (!valid || !money || !('split' in split)) return;
    saved = true;
    close();
    await costs.save(
      {
        description,
        amount: money,
        paidBy,
        among,
        spentOn: day,
        category,
        split: split.split,
        segmentId: start?.segmentId ?? booking?.id ?? null
      },
      existing,
      expenseId
    );
  }

  async function remove() {
    if (!existing) return;
    close();
    await costs.delete(existing.id);
  }
</script>

<ModalHead eyebrow="Costs" title={existing ? 'Edit the expense' : 'Add an expense'} />
<form
  class="modal-form"
  onsubmit={(ev) => {
    ev.preventDefault();
    void save();
  }}
>
  <Field
    label="What it was"
    id="expense-what"
    placeholder="e.g. Dinner, the taxi from the station"
    bind:value={description}
  />
  <Field
    label="How much, in {currency}"
    id="expense-amount"
    placeholder="0.00"
    mono
    inputmode="decimal"
    hint={amount.trim() === ''
      ? undefined
      : money === null
        ? `That is not an amount of ${currency}.`
        : /[.,]/.test(amount)
          ? `Reads as ${formatMoney(money)}.`
          : undefined}
    bind:value={amount}
  />
  <div class="chip-row" role="group" aria-label="Currency">
    {#each offered as code (code)}
      <button
        type="button"
        class="chip"
        aria-pressed={code === currency && !otherCurrency}
        onclick={() => {
          currency = code;
          otherCurrency = false;
        }}>{code}</button
      >
    {/each}
    <button type="button" class="chip" aria-pressed={otherCurrency} onclick={() => (otherCurrency = true)}
      >Other</button
    >
  </div>
  {#if otherCurrency}
    <Field
      label="Currency code"
      id="expense-currency"
      placeholder="e.g. CHF, JPY, THB…"
      mono
      hint={typed.length === 3 && !isCurrency(typed) ? 'Not a currency code.' : undefined}
      bind:value={
        () => typed,
        (v) => {
          typed = v.toUpperCase().slice(0, 3);
          if (isCurrency(typed)) currency = typed;
        }
      }
    />
  {/if}

  <DateField label="Day" id="expense-day" value={day} onchange={(d) => (day = d)} />

  <div class="field">
    <span class="t-field-label">Paid by</span>
    <div class="chip-row wrap">
      {#each party as traveler (traveler.id)}
        <button
          type="button"
          class="chip"
          aria-pressed={traveler.id === paidBy}
          onclick={() => (paidBy = traveler.id)}>{displayName(traveler)}</button
        >
      {/each}
    </div>
  </div>

  <div class="field">
    <span class="t-field-label">For</span>
    <div class="chip-row wrap">
      {#each party as traveler (traveler.id)}
        {@const selected = among.includes(traveler.id)}
        <button
          type="button"
          class="chip"
          aria-pressed={selected}
          onclick={() =>
            (among = selected ? among.filter((id) => id !== traveler.id) : [...among, traveler.id])}
          >{displayName(traveler)}</button
        >
      {/each}
    </div>
    {#if among.length === 0}<p class="t-hint critical">Somebody has to share it.</p>{/if}
    {#if among.length > 1}
      <div class="segmented full split-by" role="radiogroup" aria-label="How it is shared">
        {#each ['EVEN', 'SHARES', 'AMOUNTS'] as const as by (by)}
          <button type="button" role="radio" aria-checked={splitBy === by} onclick={() => (splitBy = by)}
            >{SPLIT_LABEL[by]}</button
          >
        {/each}
      </div>
      {#if splitBy !== 'EVEN'}
        <div class="split-parts">
          {#each party.filter((t) => among.includes(t.id)) as traveler (traveler.id)}
            <Field
              label={displayName(traveler)}
              id="expense-part-{traveler.id}"
              placeholder={splitBy === 'SHARES' ? '1' : '0.00'}
              mono
              inputmode={splitBy === 'SHARES' ? 'numeric' : 'decimal'}
              bind:value={
                () => partText[traveler.id] ?? '', (v) => (partText = { ...partText, [traveler.id]: v })
              }
            />
          {/each}
        </div>
        {#if splitProblem}<p class="t-hint critical">{splitProblem}</p>{/if}
      {/if}
    {/if}
  </div>

  <div class="field">
    <span class="t-field-label">Kind</span>
    <div class="chip-row wrap">
      {#each SPENDING_CATEGORIES as kind (kind)}
        <button type="button" class="chip" aria-pressed={kind === category} onclick={() => (category = kind)}
          >{EXPENSE_CATEGORY_LABEL[kind]}</button
        >
      {/each}
    </div>
  </div>

  <Documents
    segmentId={null}
    {expenseId}
    label="Receipt"
    hint="A photo of the receipt or the PDF, kept with this expense."
    action="Add a receipt"
  />

  <button type="submit" class="btn btn-primary btn-block" disabled={!valid}>Save</button>
  {#if existing}
    <button type="button" class="btn btn-danger btn-block" onclick={remove}>Remove</button>
  {/if}
</form>

<style>
  .split-by {
    margin-top: var(--space-2);
  }
  .split-parts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 8rem), 1fr));
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
</style>
