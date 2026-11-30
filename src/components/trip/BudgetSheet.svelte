<script lang="ts">
  // A limit for the whole trip, and for any kind of spending worth watching,
  // in the currency the trip settles in. The Costs tab reads each against
  // what has been spent and what is booked but not yet logged.
  import {
    EXPENSE_CATEGORY_LABEL,
    moneyAmountText,
    parseMoney,
    SPENDING_CATEGORIES,
    type ExpenseCategory,
    type TripBudget
  } from '../../domain/model';
  import Field from '../ui/Field.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import { useTrip } from './context';

  const { model, close } = useTrip();
  const costs = model.costs;
  const currency = costs.settle;
  const start = costs.data.budget;
  const text = (minor: number | null | undefined) =>
    minor === null || minor === undefined ? '' : moneyAmountText({ minor, currency });

  let total = $state(text(start.total));
  let byCategory = $state<Record<string, string>>(
    Object.fromEntries(SPENDING_CATEGORIES.map((c) => [c, text(start.byCategory[c])]))
  );

  /** Blank is no limit; anything else has to be an amount. */
  const read = (typed: string): number | null | 'bad' => {
    if (typed.trim() === '') return null;
    return parseMoney(typed, currency)?.minor ?? 'bad';
  };
  const budget = $derived.by((): TripBudget | null => {
    const whole = read(total);
    if (whole === 'bad') return null;
    const parts: Partial<Record<ExpenseCategory, number>> = {};
    for (const c of SPENDING_CATEGORIES) {
      const n = read(byCategory[c] ?? '');
      if (n === 'bad') return null;
      if (n !== null && n > 0) parts[c] = n;
    }
    return { total: whole !== null && whole > 0 ? whole : null, byCategory: parts };
  });

  async function save() {
    if (!budget) return;
    close();
    await costs.setBudget(budget);
  }
</script>

<ModalHead eyebrow="Expenses" title="Budget" />
<form
  class="modal-form"
  onsubmit={(ev) => {
    ev.preventDefault();
    void save();
  }}
>
  <p class="t-hint">In {currency}, the currency the trip settles in. Leave a line blank for no limit.</p>
  <Field
    label="The whole trip"
    id="budget-total"
    placeholder="No limit"
    mono
    inputmode="decimal"
    hint={read(total) === 'bad' ? `That is not an amount of ${currency}.` : undefined}
    bind:value={total}
  />
  <div class="budget-kinds">
    {#each SPENDING_CATEGORIES as category (category)}
      <Field
        label={EXPENSE_CATEGORY_LABEL[category]}
        id="budget-{category.toLowerCase()}"
        placeholder="No limit"
        mono
        inputmode="decimal"
        hint={read(byCategory[category] ?? '') === 'bad' ? 'Not an amount.' : undefined}
        bind:value={() => byCategory[category] ?? '', (v) => (byCategory = { ...byCategory, [category]: v })}
      />
    {/each}
  </div>
  <button type="submit" class="btn btn-primary btn-block" disabled={!budget}>Save</button>
</form>

<style>
  .budget-kinds {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 9rem), 1fr));
    gap: var(--space-2);
  }
</style>
