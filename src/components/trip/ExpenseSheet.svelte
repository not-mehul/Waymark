<script lang="ts">
  import { keepDraft, ui } from '../../state/ui.svelte';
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
  import { fitSegments, Select } from 'dusk-dawn';
  import DateField from '../ui/DateField.svelte';
  import Field from '../ui/Field.svelte';
  import Icon from '../ui/Icon.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import { useTrip } from './context';

  let { existing, fromBooking }: { existing: Expense | null; fromBooking?: Segment } = $props();
  const { model, close, open } = useTrip();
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
  // Evenly, by shares, or by exact amounts; each part as typed.
  type SplitBy = 'EVEN' | ExpenseSplit['by'];
  const blank = {
    // A new expense has its id from the start, so a receipt can be kept before Save.
    expenseId: start?.id ?? newId('exp'),
    description: start?.description ?? (booking ? segmentTitle(booking) : ''),
    day: start?.spentOn ?? (booking ? segmentStart(booking).toPlainDate() : today),
    currency:
      start?.amount.currency ?? booking?.price?.currency ?? currencyOn(model.dossier, today, costs.settle),
    amount: start ? moneyAmountText(start.amount) : booking?.price ? moneyAmountText(booking.price) : '',
    paidBy: start?.paidBy ?? party[0]?.id ?? '',
    among:
      start && start.splitAmong.length > 0
        ? [...start.splitAmong]
        : start?.split
          ? Object.keys(start.split.parts)
          : booking && booking.travelerIds.length > 0
            ? [...booking.travelerIds]
            : party.map((t) => t.id),
    category: (start?.category ?? (booking ? categoryOfBooking(booking.kind) : 'FOOD')) as ExpenseCategory,
    splitBy: (start?.split?.by ?? 'EVEN') as SplitBy,
    partText: (start?.split
      ? Object.fromEntries(
          Object.entries(start.split.parts).map(([id, n]) => [
            id,
            start.split!.by === 'AMOUNTS'
              ? moneyAmountText({ minor: n, currency: start.amount.currency })
              : String(n)
          ])
        )
      : {}) as Record<string, string>
  };
  // Closed half-filled, the draft goes with Undo, which reopens it (style.md §8.12). A receipt
  // kept for an expense that is then not saved goes with it, once the Undo has gone.
  let saved = false;
  const back: typeof blank | undefined = keepDraft<typeof blank>(
    `expense:${start?.id ?? 'new'}:${booking?.id ?? ''}`,
    blank,
    {
      read: (): typeof blank => ({
        expenseId,
        description,
        day,
        currency,
        amount,
        paidBy,
        among,
        category,
        splitBy,
        partText: $state.snapshot(partText)
      }),
      saved: () => saved,
      reopen: () => open({ name: 'expense', expense: start, fromBooking: booking ?? undefined }),
      typed: ({ expenseId: _id, ...answers }) => answers,
      gone: () => {
        if (!start) void costs.dropReceipts(expenseId);
      }
    }
  );
  const from = back ?? blank;
  const expenseId = from.expenseId;
  let description = $state(from.description);
  let day = $state(from.day);
  let currency = $state(from.currency);
  let amount = $state(from.amount);
  let paidBy = $state(from.paidBy);
  let among = $state.raw<string[]>(from.among);
  let category = $state<ExpenseCategory>(from.category);
  let splitBy = $state<SplitBy>(from.splitBy);
  let partText = $state<Record<string, string>>(from.partText);
  const SPLIT_LABEL: Record<SplitBy, string> = { EVEN: 'Even', SHARES: 'Shares', AMOUNTS: 'Amounts' };
  const OTHER = 'OTHER';
  /** The split as stored, or the reason it is not one yet. */
  const split = $derived.by((): { split: ExpenseSplit | null } | { problem: string } => {
    if (splitBy === 'EVEN' || among.length < 2) return { split: null };
    const parts: Record<string, number> = {};
    for (const id of among) {
      const text = (partText[id] ?? (splitBy === 'SHARES' ? '1' : '')).trim();
      const n = splitBy === 'SHARES' ? Number(text) : parseMoney(text || '0', currency)?.minor;
      if (n === undefined || !Number.isSafeInteger(n) || n < 0) {
        return {
          problem: splitBy === 'SHARES' ? 'Whole numbers: 1, 2, 3.' : `Amounts of ${currency}.`
        };
      }
      if (n > 0) parts[id] = n;
    }
    if (Object.keys(parts).length === 0) return { problem: 'Give someone a part.' };
    if (splitBy === 'AMOUNTS' && money) {
      const sum = Object.values(parts).reduce((a, b) => a + b, 0);
      if (sum !== money.minor) {
        const gap = formatMoney({ minor: Math.abs(money.minor - sum), currency });
        return { problem: sum < money.minor ? `${gap} left.` : `${gap} over.` };
      }
    }
    return { split: { by: splitBy, parts } };
  });
  const splitProblem = $derived('problem' in split ? split.problem : null);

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
    if (!existing) ui.spotlight(`.expense-row[data-expense="${CSS.escape(expenseId)}"]`);
  }

  async function remove() {
    if (!existing) return;
    // Gone on purpose: nothing to offer back as a draft; the delete's own Undo does that.
    saved = true;
    close();
    await costs.remove(existing);
  }
</script>

<ModalHead eyebrow="Expense" title={existing ? 'Edit expense' : 'Add expense'} />
<form
  class="modal-form"
  onsubmit={(ev) => {
    ev.preventDefault();
    void save();
  }}
>
  <div class="amount-row">
    <input
      id="expense-amount"
      class="input amount-input"
      aria-label="Amount ({currency})"
      placeholder="0.00"
      inputmode="decimal"
      enterkeyhint="next"
      autocomplete="off"
      bind:value={amount}
    />
    <div class="amount-currency">
      <Select
        label="Currency"
        value={otherCurrency ? OTHER : currency}
        options={[...offered.map((code) => ({ value: code, label: code })), { value: OTHER, label: 'Other' }]}
        onchange={(v) => {
          if (v === OTHER) otherCurrency = true;
          else {
            currency = v;
            otherCurrency = false;
          }
        }}
      />
    </div>
  </div>
  {#if amount.trim() !== '' && money === null}
    <p class="t-hint critical amount-hint">Not an amount of {currency}.</p>
  {/if}
  {#if otherCurrency}
    <Field
      label="Currency code"
      id="expense-currency"
      placeholder="e.g. CHF"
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

  <Field label="What" id="expense-what" placeholder="e.g. Dinner" bind:value={description} />

  <div class="field-row">
    <DateField label="Day" id="expense-day" value={day} onchange={(d) => (day = d)} />
    <div class="field">
      <span class="t-field-label" id="expense-kind-label">Kind</span>
      <Select
        labelledby="expense-kind-label"
        value={category}
        options={SPENDING_CATEGORIES.map((kind) => ({ value: kind, label: EXPENSE_CATEGORY_LABEL[kind] }))}
        onchange={(kind) => (category = kind)}
      />
    </div>
  </div>

  {#if party.length > 1}
    <div class="field">
      <span class="t-field-label" id="expense-paid-label">Paid by</span>
      <Select
        labelledby="expense-paid-label"
        value={paidBy}
        options={party.map((t) => ({ value: t.id, label: displayName(t) }))}
        onchange={(id) => (paidBy = id)}
      />
    </div>

    <div class="field">
      <span class="t-field-label">For</span>
      <div class="chip-row wrap" role="group" aria-label="For">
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
      {#if among.length === 0}<p class="t-hint critical">Pick someone.</p>{/if}
      {#if among.length > 1}
        <div class="segmented full split-by" role="radiogroup" aria-label="Split" use:fitSegments>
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
  {/if}

  <Documents segmentId={null} {expenseId} label="Receipt" hint="" action="Receipt" />

  <div class="expense-foot">
    {#if existing}
      <button type="button" class="btn-icon danger" aria-label="Delete expense" onclick={remove}
        ><Icon name="trash" /></button
      >
    {/if}
    <button type="submit" class="btn btn-primary expense-save" disabled={!valid}
      ><Icon name="check" /> Save</button
    >
  </div>
</form>

<style>
  .amount-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 7rem;
    gap: var(--space-2);
    align-items: center;
  }
  .amount-input {
    min-height: 64px;
    font-family: var(--font-serif);
    font-size: 2rem;
    font-variant-numeric: tabular-nums;
  }
  .amount-hint {
    margin-top: calc(-1 * var(--space-2));
  }
  .split-by {
    margin-top: var(--space-2);
  }
  .split-parts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 8rem), 1fr));
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .expense-foot {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }
  .expense-save {
    flex: 1;
    justify-content: center;
  }
  .danger {
    color: var(--danger);
  }
</style>
