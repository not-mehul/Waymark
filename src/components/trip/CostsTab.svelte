<script lang="ts">
  import { countUp } from 'dusk-dawn';
  // Who paid for what, and the fewest payments that square it. Everything is
  // settled in one currency, converted once at the rates listed at the foot.
  import { liveQuery } from 'dexie';
  import type { Transfer } from '../../domain/costs';
  import { EXPENSE_CATEGORY_LABEL, formatMoney, hasBudget, type Expense } from '../../domain/model';
  import { systemZone, todayIn } from '../../domain/time';
  import { dayCompact } from '../../domain/time-text';
  import { documents } from '../../state/app';
  import { ui } from '../../state/ui.svelte';
  import { settings } from '../../state/app';
  import { rateFor, rateText } from '../../state/costs-logic';
  import Icon from '../ui/Icon.svelte';
  import NoticeBanner from '../ui/NoticeBanner.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';
  import { useTrip } from './context';

  const { model, open } = useTrip();
  const costs = model.costs;

  const money = (minor: number) => formatMoney({ minor, currency: costs.settle });
  const summary = $derived(costs.summary);
  const categories = $derived(
    [...summary.byCategory].sort((a, b) => b[1] - a[1]).map(([category, minor]) => ({ category, minor }))
  );
  const largest = $derived(categories[0]?.minor ?? 1);
  const unconvertedCurrencies = $derived([...new Set(summary.unconverted.map((e) => e.amount.currency))]);
  // Which expenses have a receipt kept with them, for the paperclip on their row.
  const receipts = liveQuery(() =>
    documents
      .forTrip(model.tripId)
      .then((all) => new Set(all.map((d) => d.expenseId).filter((id) => id !== null)))
  );

  async function markPaid(transfer: Transfer) {
    const payment = await costs.markPaid(transfer, todayIn(systemZone()));
    ui.notify(`Kept: ${payment.description}.`, 'success', {
      label: 'Undo',
      run: () => void costs.delete(payment.id)
    });
  }

  const byDay = $derived.by(() => {
    const days: { key: string; label: string; expenses: Expense[] }[] = [];
    for (const e of costs.spending) {
      const key = e.spentOn.toString();
      const last = days.at(-1);
      if (last?.key === key) last.expenses.push(e);
      else days.push({ key, label: dayCompact(e.spentOn), expenses: [e] });
    }
    return days;
  });

  function forWhom(e: Expense): string {
    if (e.splitAmong.length === 0 || e.splitAmong.length >= costs.party.length) return '';
    return ` · for ${e.splitAmong.map((id) => costs.nameOf(id)).join(', ')}`;
  }

  // Rates are looked at whenever the tab opens, a currency appears, or
  // online extras are turned on.
  $effect(() => {
    void settings.onlineExtras;
    void costs.foreign.join();
    void costs.refreshRates();
  });
</script>

<div class="tab-body">
  {#if costs.budgetLines.length > 0}
    <SectionHeader label="Budget" />
    <button type="button" class="panel budget" onclick={() => open({ name: 'budget' })}>
      {#each costs.budgetLines as line (line.category ?? 'all')}
        {@const over = line.spent + line.booked - line.limit}
        <span class="budget-line">
          <span class="budget-head">
            <span class="t-body-small"
              >{line.category ? EXPENSE_CATEGORY_LABEL[line.category] : 'The whole trip'}</span
            >
            <span class="t-data-small" class:danger={over > 0}
              >{over > 0 ? `${money(over)} over` : `${money(-over)} left`}</span
            >
          </span>
          <span class="budget-track" aria-hidden="true">
            <span class="budget-spent" style:width="{Math.min(100, (line.spent / line.limit) * 100)}%"></span>
            <span
              class="budget-booked"
              style:width="{Math.max(
                0,
                Math.min(100 - (line.spent / line.limit) * 100, (line.booked / line.limit) * 100)
              )}%"
            ></span>
          </span>
          <span class="t-hint"
            >{money(line.spent)} spent{line.booked > 0
              ? ` · ${money(line.booked)} booked, not yet logged`
              : ''} · of {money(line.limit)}</span
          >
        </span>
      {/each}
    </button>
  {/if}

  {#if summary.total > 0}
    <div class="panel">
      <div class="stats">
        <div>
          <span
            class="t-stat accent"
            use:countUp={{ value: summary.total, format: (n) => money(Math.round(n)) }}
            >{money(summary.total)}</span
          ><span class="t-field-label">spent together</span>
        </div>
        {#if costs.party.length > 0}
          <div>
            <span
              class="t-stat"
              use:countUp={{
                value: Math.trunc(summary.total / costs.party.length),
                format: (n) => money(Math.round(n))
              }}>{money(Math.trunc(summary.total / costs.party.length))}</span
            >
            <span class="t-field-label">a head</span>
          </div>
        {/if}
      </div>
      {#if categories.length > 1}
        <hr class="hairline" />
        <div class="bars">
          {#each categories as row, index (row.category)}
            <span class="t-data-small muted">{EXPENSE_CATEGORY_LABEL[row.category]}</span>
            <span class="bar-track"
              ><span class="bar" class:lead={index === 0} style:width="{(row.minor / largest) * 100}%"
              ></span></span
            >
            <span class="t-data-small">{money(row.minor)}</span>
          {/each}
        </div>
      {/if}
    </div>

    <SectionHeader label="Settle up" />
    <div class="panel settle">
      {#if summary.transfers.length === 0}
        <p>Everyone has paid their share.</p>
      {/if}
      {#each summary.transfers as transfer (transfer.from + transfer.to)}
        <div class="settle-row">
          <span class="settle-who">{costs.nameOf(transfer.from)} pays {costs.nameOf(transfer.to)}</span>
          <span class="t-data accent">{money(transfer.amount)}</span>
        </div>
        <button
          type="button"
          class="link-button accent settle-paid"
          aria-label="Mark as paid: {costs.nameOf(transfer.from)} paid {costs.nameOf(transfer.to)} {money(
            transfer.amount
          )}"
          onclick={() => markPaid(transfer)}><Icon name="check" /> Mark as paid</button
        >
      {/each}
      <div class="settle-balances">
        {#each summary.balances.filter((b) => b.paid !== 0 || b.share !== 0 || b.repaid !== 0) as balance (balance.travelerId)}
          <div class="settle-row">
            <span class="t-body-small">{costs.nameOf(balance.travelerId)}</span>
            <span class="t-data-small muted"
              >paid {money(balance.paid)} · share {money(balance.share)}{balance.repaid > 0
                ? ` · paid back ${money(balance.repaid)}`
                : balance.repaid < 0
                  ? ` · was paid back ${money(-balance.repaid)}`
                  : ''}</span
            >
          </div>
        {/each}
      </div>
    </div>
  {/if}

  {#if summary.unconverted.length > 0}
    <NoticeBanner
      headline="Not counted yet: {summary.unconverted.length} in {unconvertedCurrencies.join(', ')}"
      detail="There is no rate to {costs.settle} for {unconvertedCurrencies.length === 1
        ? 'it'
        : 'them'}. Tap to type one in."
      onclick={() => open({ name: 'rate', currency: unconvertedCurrencies[0]! })}
    />
  {/if}

  <SectionHeader label="Expenses" />
  {#if costs.expenses.length === 0}
    <div class="empty-state">
      <Icon name="wallet" />
      <p class="empty-title">Nothing spent yet</p>
      <p class="empty-text">
        Add what was paid, by whom and for whom, and the fewest payments that square it follow.
      </p>
    </div>
  {/if}
  {#each byDay as day (day.key)}
    <span class="t-field-label">{day.label}</span>
    {#each day.expenses as expense (expense.id)}
      <button
        type="button"
        class="panel expense-row"
        data-expense={expense.id}
        onclick={() => open({ name: 'expense', expense })}
      >
        <span class="menu-text">
          <span class="t-card-title">{expense.description}</span>
          <span class="t-data-small muted">
            {costs.nameOf(expense.paidBy)} paid · {EXPENSE_CATEGORY_LABEL[expense.category]}{forWhom(expense)}
          </span>
        </span>
        {#if $receipts?.has(expense.id)}<span class="receipt-mark" aria-label="Has a receipt"
            ><Icon name="paperclip" /></span
          >{/if}
        <span class="t-data">{formatMoney(expense.amount)}</span>
      </button>
    {/each}
  {/each}

  {#if costs.repayments.length > 0}
    <SectionHeader label="Paid back" />
    {#each costs.repayments as payment (payment.id)}
      <div class="panel expense-row">
        <span class="menu-text">
          <span class="t-body-small">{payment.description}</span>
          <span class="t-data-small muted">{dayCompact(payment.spentOn)}</span>
        </span>
        <span class="t-data">{formatMoney(payment.amount)}</span>
        <button
          type="button"
          class="btn-icon"
          aria-label="Remove: {payment.description}"
          onclick={() => costs.delete(payment.id)}><Icon name="undo" /></button
        >
      </div>
    {/each}
  {/if}

  {#if costs.loaded && costs.party.length > 0 && !hasBudget(costs.data.budget)}
    <button type="button" class="btn btn-secondary btn-block" onclick={() => open({ name: 'budget' })}
      ><Icon name="wallet" /> Set a budget</button
    >
  {/if}

  {#if costs.party.length === 0 && costs.loaded}
    <p class="t-hint">Add somebody to the party first: an expense is paid by someone.</p>
  {/if}

  <SectionHeader label="Currency" />
  <button type="button" class="panel expense-row row-opens" onclick={() => open({ name: 'settleCurrency' })}>
    <span class="menu-text">
      <span class="t-field-label">Settled in</span>
      <span class="t-data heading">{costs.settle}</span>
      <span class="t-hint"
        >Every expense is converted to this, once{costs.foreign.length > 0
          ? ', at the rate below'
          : ', at the rate for its currency'}.</span
      >
    </span>
    <Icon name="chevronRight" />
  </button>
  {#each costs.foreign as currency (currency)}
    {@const rate = rateFor(costs.data, currency)}
    <button
      type="button"
      class="panel expense-row row-opens"
      onclick={() => open({ name: 'rate', currency })}
    >
      <span class="t-data" class:accent={!rate} class:heading={!!rate}>
        1 {currency} = {rate ? `${rateText(rate.perUnit)} ${costs.settle}` : '?'}
      </span>
      <span class="t-data-small muted">
        {!rate ? 'tap to set' : rate.manual ? 'yours' : `live · ${dayCompact(rate.asOf)}`}
      </span>
      <Icon name="chevronRight" />
    </button>
  {/each}
  {#if costs.note}<p class="t-hint">{costs.note}</p>{/if}
  {#if costs.foreign.length > 0}
    {#if settings.onlineExtras}
      <button
        type="button"
        class="btn btn-secondary btn-block"
        disabled={costs.updating}
        onclick={() => costs.refreshRates(true)}
      >
        {costs.updating ? 'Updating…' : 'Update the rates'}
      </button>
    {:else}
      <button type="button" class="btn btn-secondary btn-block" onclick={() => open({ name: 'online' })}>
        Use live rates
      </button>
    {/if}
  {/if}
</div>

<style>
  .bars {
    display: grid;
    grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .bar-track {
    height: 6px;
    border-radius: 3px;
    background: var(--panel-bg-faint);
    overflow: hidden;
  }
  .bar {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: var(--text-faint);
  }
  .bar.lead {
    background: var(--accent-amber);
  }
  .settle-paid {
    align-self: flex-end;
    margin: calc(-1 * var(--space-2)) calc(-1 * var(--space-3)) 0 0;
  }
  .receipt-mark {
    display: inline-flex;
    color: var(--text-dim);
  }
  .receipt-mark :global(svg) {
    width: 16px;
    height: 16px;
  }
  .budget {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    width: 100%;
    text-align: left;
  }
  .budget-line {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .budget-head {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .budget-head .danger {
    color: var(--danger);
  }
  /* Spent in amber, booked but not logged beside it in a quieter amber. */
  .budget-track {
    display: flex;
    height: 8px;
    border-radius: 4px;
    background: var(--panel-bg-faint);
    overflow: hidden;
  }
  .budget-spent {
    background: var(--accent-amber);
  }
  .budget-booked {
    background: rgba(var(--accent-amber-rgb), 0.4);
  }
  .settle {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .settle-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-3);
  }
  .settle-who {
    color: var(--text-heading);
  }
  .settle-balances {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-top: var(--space-2);
  }
</style>
