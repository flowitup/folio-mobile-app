/**
 * Chi phí › "Biểu đồ" (Sprint 5, owner's choice B of 09/12/2026): the figures of the five blocks,
 * read from the invoice list the tab already holds. Nothing here is a second rule: the months and
 * types come from the home chart's builder (`buildTypeMonthlyBuckets`: wages in the month of
 * work, a return credited to its own month and to the type it refunds, `released_funds` never
 * spend), the two refund figures from the home's own counters, and the purses from the list
 * answer's `spent_by_purse_and_type` (the ledger's own purse loop for a server without it).
 *
 * A count is always "khoản chi": expenses only. A return lowers a sum and adds nothing to a
 * count, so the months add up to the site's spend to the cent and their counts to its expenses.
 */
import type { Invoice } from "@/features/invoices/invoice-types";
import {
  EXPENSE_TYPES,
  buildReturnCredits,
  buildTypeMonthlyBuckets,
  computeBankOutstanding,
  computePendingRefunds,
  monthKeyToDate,
  roundCents,
  type ExpenseType,
  type PendingRefunds,
} from "@/lib/dashboard/overview-metrics";
import { buildPursesSummary } from "@/lib/invoices/expense-purses";

export type ExpensePurseKey = "company" | "personal" | "unassigned";
export const EXPENSE_PURSE_KEYS: readonly ExpensePurseKey[] = [
  "company",
  "personal",
  "unassigned",
];

/** How many sellers "Chi nhiều nhất cho ai" lists. */
export const TOP_SUPPLIERS = 5;

export interface ExpenseChartMonth {
  /** "YYYY-MM". */
  key: string;
  /** Net spend of the month, to the cent. */
  total: number;
  /** Expenses of the month (returns left out). */
  count: number;
  byType: Record<ExpenseType, number>;
}

export interface ExpenseChartType {
  type: ExpenseType;
  total: number;
  count: number;
}

export interface ExpenseChartPurse {
  key: ExpensePurseKey;
  total: number;
  count: number;
  /** Only the types the purse paid for (a type with no expense and no amount is left out). */
  types: ExpenseChartType[];
}

export interface ExpenseChartSupplier {
  name: string;
  total: number;
  count: number;
}

/**
 * What "Chi theo tháng" and the three cards under it cover (owner, 09/12/2026): `"all"`, every
 * month from the site's first expense to now, or one calendar year ("2026"), January to
 * December with the empty months at 0.
 */
export type ExpenseChartPeriod = string;
export const EXPENSE_PERIOD_ALL = "all";

export interface ExpenseCharts {
  /** No expense and no return on the whole site: the empty state, never empty axes. */
  empty: boolean;
  /** The period shown: `"all"` or a year of `years` (an unknown year falls back to `"all"`). */
  period: ExpenseChartPeriod;
  /** The years that hold an expense or a return, newest first: one chip each. */
  years: string[];
  /** The newest month the ledger can open (the current month, or a later one with rows). */
  lastMonthKey: string;
  /** The period's net spend and its expenses: the sum and the count of `months`. */
  total: number;
  count: number;
  /**
   * Oldest first. `"all"`: every month from the first expense to the current one (or the
   * newest). A year: its twelve months.
   */
  months: ExpenseChartMonth[];
  byType: ExpenseChartType[];
  purses: ExpenseChartPurse[];
  suppliers: ExpenseChartSupplier[];
  /** Two separate figures: an expense can wait in both queues, so they are never added up. */
  companyRefund: PendingRefunds;
  bankRefund: PendingRefunds;
  /**
   * Company cash handed out in the period: listed under "Khác" in the ledger, not an expense
   * here.
   */
  cashAdvanceCount: number;
}

function spendMonthKey(inv: Invoice): string {
  return (inv.service_month ?? inv.issue_date).slice(0, 7);
}

function monthsBetween(first: string, last: string): number {
  const a = monthKeyToDate(first);
  const b = monthKeyToDate(last);
  return (
    (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + 1
  );
}

function isExpense(inv: Invoice): boolean {
  return (EXPENSE_TYPES as readonly string[]).includes(inv.type);
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim()))
    return Number(value);
  return null;
}

function readCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

/**
 * The three purses of the list answer's `spent_by_purse_and_type`, each with its types. Null when
 * the field is absent (an older server) or one total or count cannot be read: the caller then
 * uses the ledger's own purse loop, never a table that is partly guessed.
 */
export function pursesByTypeFromAnswer(
  field: unknown,
): ExpenseChartPurse[] | null {
  if (!field || typeof field !== "object" || Array.isArray(field)) return null;
  const purses: ExpenseChartPurse[] = [];
  for (const key of EXPENSE_PURSE_KEYS) {
    const purse = (field as Record<string, unknown>)[key];
    if (!purse || typeof purse !== "object") return null;
    const { total, count, by_type } = purse as Record<string, unknown>;
    const purseTotal = readNumber(total);
    const purseCount = readCount(count);
    if (purseTotal === null || purseCount === null) return null;
    if (!by_type || typeof by_type !== "object") return null;
    const types: ExpenseChartType[] = [];
    for (const type of EXPENSE_TYPES) {
      const cell = (by_type as Record<string, unknown>)[type];
      if (!cell || typeof cell !== "object") return null;
      const cellTotal = readNumber((cell as Record<string, unknown>).total);
      const cellCount = readCount((cell as Record<string, unknown>).count);
      if (cellTotal === null || cellCount === null) return null;
      types.push({ type, total: roundCents(cellTotal), count: cellCount });
    }
    purses.push({
      key,
      total: roundCents(purseTotal),
      count: purseCount,
      types: types.filter((t) => t.count > 0 || t.total !== 0),
    });
  }
  return purses;
}

/**
 * The same table from the rows, with the ledger's purse rule (`buildPursesSummary`). `all` is
 * the whole list when `invoices` is one year of it: a return finds the type it refunds there.
 */
function pursesByTypeFromRows(
  invoices: Invoice[],
  all: Invoice[] = invoices,
): ExpenseChartPurse[] {
  const summary = buildPursesSummary(invoices, all);
  return EXPENSE_PURSE_KEYS.map((key) => {
    const purse = summary[key];
    return {
      key,
      total: roundCents(purse.spent),
      count: purse.count,
      types: EXPENSE_TYPES.map((type) => ({
        type,
        total: roundCents(purse.types[type].total),
        count: purse.types[type].count,
      })).filter((t) => t.count > 0 || t.total !== 0),
    };
  });
}

/**
 * "Chi nhiều nhất cho ai": materials and services by the seller's name as typed on the expense
 * (two spellings of one seller stay two lines), largest first. Returns are not netted here.
 */
export function topSuppliers(
  invoices: Invoice[],
  limit = TOP_SUPPLIERS,
): ExpenseChartSupplier[] {
  const byName = new Map<string, ExpenseChartSupplier>();
  for (const inv of invoices) {
    if (inv.type !== "materials_services") continue;
    const name = (inv.recipient_name ?? "").trim();
    if (!name) continue;
    const row = byName.get(name) ?? { name, total: 0, count: 0 };
    row.total += inv.total_amount;
    row.count += 1;
    byName.set(name, row);
  }
  return [...byName.values()]
    .map((row) => ({ ...row, total: roundCents(row.total) }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/**
 * `referenceDate` is the tab's own business day. `pursesField` is the list answer's
 * `spent_by_purse_and_type`, passed as received. `period` is `"all"` or a year.
 *
 * A year is the same builder on the twelve months of that year: a row belongs to the year of
 * its spend month (wages: the month of work; a return: its own month), as its column does. The
 * purses of a year come from the rows, since the server's table covers the whole site; the two
 * refund figures are what waits today, whatever the period.
 */
export function buildExpenseCharts(
  invoices: Invoice[],
  referenceDate: Date,
  pursesField?: unknown,
  period: ExpenseChartPeriod = EXPENSE_PERIOD_ALL,
): ExpenseCharts {
  const credits = buildReturnCredits(invoices);
  const keys = [
    ...invoices.filter(isExpense).map(spendMonthKey),
    ...credits.map((c) => c.monthKey),
  ].sort();
  const currentKey = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, "0")}`;
  const empty = keys.length === 0;
  const lastKey = empty
    ? currentKey
    : keys[keys.length - 1] > currentKey
      ? keys[keys.length - 1]
      : currentKey;
  const years = [...new Set(keys.map((key) => key.slice(0, 4)))].reverse();
  const year = years.includes(period) ? period : null;
  const span = empty ? 1 : monthsBetween(keys[0], lastKey);
  const buckets = year
    ? buildTypeMonthlyBuckets(invoices, 12, new Date(Number(year), 11, 1))
    : buildTypeMonthlyBuckets(invoices, span, monthKeyToDate(lastKey));
  const scoped = year
    ? invoices.filter((inv) => spendMonthKey(inv).slice(0, 4) === year)
    : invoices;
  const months: ExpenseChartMonth[] = buckets[0].monthly.map((point, i) => ({
    key: point.key,
    total: roundCents(buckets.reduce((s, b) => s + b.monthly[i].total, 0)),
    count: buckets.reduce((n, b) => n + b.monthly[i].count, 0),
    byType: Object.fromEntries(
      buckets.map((b) => [b.type, roundCents(b.monthly[i].total)]),
    ) as Record<ExpenseType, number>,
  }));
  return {
    empty,
    period: year ?? EXPENSE_PERIOD_ALL,
    years,
    lastMonthKey: lastKey,
    total: roundCents(buckets.reduce((s, b) => s + b.total, 0)),
    count: buckets.reduce((n, b) => n + b.count, 0),
    months,
    byType: buckets.map((b) => ({
      type: b.type,
      total: roundCents(b.total),
      count: b.count,
    })),
    purses: year
      ? pursesByTypeFromRows(scoped, invoices)
      : (pursesByTypeFromAnswer(pursesField) ?? pursesByTypeFromRows(invoices)),
    suppliers: topSuppliers(scoped),
    companyRefund: computePendingRefunds(invoices),
    bankRefund: computeBankOutstanding(invoices),
    cashAdvanceCount: scoped.filter(
      (inv) => inv.type === "released_funds" && inv.is_cash_advance,
    ).length,
  };
}

/**
 * A part of a whole for a chart line: a whole percent, `"below-one"` for a part that is there but
 * under 1 % (192,60 € of 94 724,30 € is "< 1 %", never a false "0 %"), null with nothing to
 * divide by.
 */
export function shareOfTotal(
  part: number,
  total: number,
): number | "below-one" | null {
  if (!(total > 0)) return null;
  const pct = (part / total) * 100;
  if (pct > 0 && pct < 1) return "below-one";
  return Math.round(pct);
}

/** Width of a bar against the largest line, in percent (0 to 100). */
export function barShare(value: number, max: number): number {
  if (!(max > 0) || !(value > 0)) return 0;
  return Math.min(100, (value / max) * 100);
}

/** Segment heights of one month column, bottom to top; a part that is there is never under 2. */
export function columnSegments(
  month: ExpenseChartMonth,
  max: number,
  barMax: number,
): { type: ExpenseType; height: number }[] {
  if (!(max > 0)) return [];
  return EXPENSE_TYPES.map((type) => {
    const value = Math.max(0, month.byType[type]);
    return {
      type,
      height: value > 0 ? Math.max(2, Math.round((value / max) * barMax)) : 0,
    };
  }).filter((segment) => segment.height > 0);
}
