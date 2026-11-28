// Who paid, who owes, and the fewest payments that square it. Everything is
// worked in the smallest unit of the settling currency; the cents a split
// cannot share evenly go one each to the first people in the party.

import { decimalOf, multiply, setScale } from './decimal';
import {
  currencyDigits,
  EXPENSE_CATEGORIES,
  type ExchangeRate,
  type Expense,
  type ExpenseCategory,
  type Money
} from './model';

export interface Balance {
  travelerId: string;
  /** What they paid, converted. */
  paid: number;
  /** Their part of everything they share. */
  share: number;
}

/** Positive: they are owed. Negative: they owe. */
export function net(b: Balance): number {
  return b.paid - b.share;
}

/** One payment that settles part of the trip. */
export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

export interface CostSummary {
  currency: string;
  total: number;
  balances: Balance[];
  transfers: Transfer[];
  /** In category order; only categories with spending. */
  byCategory: Map<ExpenseCategory, number>;
  /** Expenses in a currency the trip has no rate for: listed, not counted. */
  unconverted: Expense[];
}

export function isSettled(s: CostSummary): boolean {
  return s.transfers.length === 0;
}

/** [amount] in [settle], or null when there is no rate for its currency. */
export function convert(
  amount: Money,
  settle: string,
  rates: ReadonlyMap<string, ExchangeRate>
): number | null {
  if (amount.currency === settle) return amount.minor;
  const rate = rates.get(amount.currency)?.perUnit;
  if (rate === undefined || !(rate > 0)) return null;
  const value = multiply(
    { unscaled: BigInt(amount.minor), scale: currencyDigits(amount.currency) },
    decimalOf(rate)
  );
  return Number(setScale(value, currencyDigits(settle), 'HALF_EVEN').unscaled);
}

/**
 * The trip's spending, settled in [settle]. [party] is the trip's party in
 * its own order, which decides who carries an odd cent; anyone who paid or
 * shares an expense but has since left is still counted.
 */
export function summarizeCosts(
  expenses: readonly Expense[],
  party: readonly string[],
  settle: string,
  rates: readonly ExchangeRate[]
): CostSummary {
  const byCurrency = new Map(rates.map((r) => [r.currency, r]));
  const paid = new Map<string, number>();
  const share = new Map<string, number>();
  const byCategory = new Map<ExpenseCategory, number>();
  const unconverted: Expense[] = [];
  let total = 0;
  const add = <K>(map: Map<K, number>, key: K, n: number) => map.set(key, (map.get(key) ?? 0) + n);
  const rank = (id: string) => {
    const i = party.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };

  for (const expense of [...expenses].sort((a, b) => a.addedAtMillis - b.addedAtMillis)) {
    const amount = convert(expense.amount, settle, byCurrency);
    if (amount === null) {
      unconverted.push(expense);
      continue;
    }
    const among = [...new Set(expense.splitAmong.length > 0 ? expense.splitAmong : party)].sort(
      (a, b) => rank(a) - rank(b)
    );
    if (among.length === 0) {
      unconverted.push(expense);
      continue;
    }
    total += amount;
    add(paid, expense.paidBy, amount);
    add(byCategory, expense.category, amount);
    const each = Math.trunc(amount / among.length);
    const left = amount - each * among.length;
    among.forEach((id, index) => add(share, id, each + (index < left ? 1 : 0)));
  }

  const everyone = [...new Set([...party, ...paid.keys(), ...share.keys()])];
  const balances = everyone.map((id) => ({
    travelerId: id,
    paid: paid.get(id) ?? 0,
    share: share.get(id) ?? 0
  }));
  const ordered = new Map(
    EXPENSE_CATEGORIES.filter((c) => byCategory.has(c)).map((c) => [c, byCategory.get(c)!] as const)
  );
  return {
    currency: settle,
    total,
    balances,
    transfers: settleBalances(balances),
    byCategory: ordered,
    unconverted
  };
}

/** Past this many people with something owed or owing, the exact search gives way to the greedy one. */
const EXACT_UP_TO = 12;

/**
 * The fewest payments that bring every balance to zero. The party is split
 * into as many groups as possible whose balances sum to nothing — each group
 * of k settles in k − 1 payments, and no plan does better — then, within each
 * group, the largest debt is paid to the largest credit, repeatedly. Nobody
 * both pays and is paid. A party too large to search exactly (more than
 * twelve with something to settle) is settled by the greedy rule alone,
 * which never takes more than one payment fewer than there are people.
 */
export function settleBalances(balances: readonly Balance[]): Transfer[] {
  const open = balances.filter((b) => net(b) !== 0);
  if (open.length > EXACT_UP_TO) return greedy(open);
  return zeroSumGroups(open.map(net)).flatMap((group) => greedy(group.map((i) => open[i]!)));
}

/**
 * The indices of [nets], split into the most groups that each sum to zero,
 * in the order their first member comes. Exact, over every subset: a few
 * hundred thousand steps at twelve people.
 */
function zeroSumGroups(nets: readonly number[]): number[][] {
  const n = nets.length;
  const full = (1 << n) - 1;
  const sum = new Array<number>(1 << n).fill(0);
  for (let mask = 1; mask <= full; mask++) {
    const low = mask & -mask;
    sum[mask] = sum[mask ^ low]! + nets[31 - Math.clz32(low)]!;
  }
  // most[mask]: the most zero-sum groups the people in [mask] split into.
  const most = new Array<number>(1 << n).fill(0);
  for (let mask = 1; mask <= full; mask++) {
    let best = 0;
    for (let rest = mask; rest > 0; rest &= rest - 1) best = Math.max(best, most[mask ^ (rest & -rest)]!);
    most[mask] = best + (sum[mask] === 0 ? 1 : 0);
  }
  // Peel off one zero-sum group at a time, smallest first, keeping the count.
  const groups: number[][] = [];
  let left = full;
  while (left > 0) {
    let pick = left;
    for (let sub = (left - 1) & left; sub > 0; sub = (sub - 1) & left) {
      if (sum[sub] === 0 && most[left ^ sub] === most[left]! - 1 && popcount(sub) < popcount(pick))
        pick = sub;
    }
    const members: number[] = [];
    for (let i = 0; i < n; i++) if (pick & (1 << i)) members.push(i);
    groups.push(members);
    left ^= pick;
  }
  return groups.sort((a, b) => a[0]! - b[0]!);
}

function popcount(mask: number): number {
  let count = 0;
  for (let m = mask; m > 0; m &= m - 1) count++;
  return count;
}

/** The largest debt paid to the largest credit, repeatedly. */
function greedy(balances: readonly Balance[]): Transfer[] {
  const owing: [string, number][] = balances.filter((b) => net(b) < 0).map((b) => [b.travelerId, -net(b)]);
  const owed: [string, number][] = balances.filter((b) => net(b) > 0).map((b) => [b.travelerId, net(b)]);
  const transfers: Transfer[] = [];
  while (owing.length > 0 && owed.length > 0) {
    owing.sort((a, b) => b[1] - a[1]);
    owed.sort((a, b) => b[1] - a[1]);
    const [debtor, debt] = owing[0]!;
    const [creditor, credit] = owed[0]!;
    const amount = Math.min(debt, credit);
    transfers.push({ from: debtor, to: creditor, amount });
    if (debt === amount) owing.shift();
    else owing[0] = [debtor, debt - amount];
    if (credit === amount) owed.shift();
    else owed[0] = [creditor, credit - amount];
  }
  return transfers;
}
