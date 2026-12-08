/**
 * S3-MOB-14, the home card "Chi 4 tháng" (po.md §17.9, TL C19): its figures, read from the one
 * month builder (`buildTypeMonthlyBuckets`), never a second one. Wages sit in the month of work
 * (`service_month`), a return is credited to its own month and to the type it refunds, and
 * `released_funds` is never spend. Every figure is rounded to the cent here, once.
 */
import type { Invoice } from "@/features/invoices/invoice-types";
import {
  buildTypeMonthlyBuckets,
  roundCents,
  type ExpenseType,
} from "@/lib/dashboard/overview-metrics";

export const FOUR_MONTHS = 4;

export interface FourMonthColumn {
  /** "YYYY-MM". */
  key: string;
  /** Net spend of the month, to the cent; 0 when the month has no expense. */
  total: number;
  /** The same month by type, to the cent: the rows of "Xem bảng". */
  byType: Record<ExpenseType, number>;
}

export interface FourMonthSpend {
  /** Oldest first; the last one is the current month, up to `throughDay`. */
  columns: FourMonthColumn[];
  /** Each type over the four months, to the cent: the legend. */
  byType: { type: ExpenseType; total: number }[];
  /** The four months together, to the cent. */
  total: number;
  /** The home's own "Đã chi" (the hero's figure), as passed in. */
  spent: number;
  /** "Cộng 4 tháng = Đã chi" only when both agree to the cent. */
  equalsSpent: boolean;
  /** No expense and no return in the four months: the card's empty state. */
  empty: boolean;
  /** Day of the current month the last column runs to ("1–8/12"). */
  throughDay: number;
}

const cents = (value: number) => Math.round(value * 100);

/**
 * `referenceDate` is the home's own "today" (the business day it already uses), never a second
 * read of the clock. `spent` is the home's own "Đã chi", the figure the hero shows
 * (`metrics.spentTotal`): passed in, never summed a second time here.
 */
export function buildFourMonthSpend(
  invoices: Invoice[],
  referenceDate: Date,
  spent: number,
): FourMonthSpend {
  const buckets = buildTypeMonthlyBuckets(invoices, FOUR_MONTHS, referenceDate);
  const columns = buckets[0].monthly.map((point, i) => {
    const byType = Object.fromEntries(
      buckets.map((b) => [b.type, roundCents(b.monthly[i].total)]),
    ) as Record<ExpenseType, number>;
    return {
      key: point.key,
      total: roundCents(buckets.reduce((s, b) => s + b.monthly[i].total, 0)),
      byType,
    };
  });
  const total = roundCents(buckets.reduce((s, b) => s + b.total, 0));
  const entries = buckets.reduce(
    (n, b) => n + b.monthly.reduce((m, p) => m + p.count + p.creditCount, 0),
    0,
  );
  return {
    columns,
    byType: buckets.map((b) => ({ type: b.type, total: roundCents(b.total) })),
    total,
    spent,
    equalsSpent: cents(total) === cents(spent),
    empty: entries === 0,
    throughDay: referenceDate.getDate(),
  };
}

/**
 * What the card shows (po.md §11.4 row 8, TL C18, D2 `home-bottom` wave 3). "Weak network" is a
 * refresh that has failed or has run for more than `WEAK_NETWORK_MS`: earlier figures stay only
 * when they were loaded on the same business day, always under the line "Mạng yếu: đây là số
 * lúc {giờ}…"; figures of another day are never shown (the offline or error piece instead).
 */
export type FourMonthCardState =
  | { kind: "loading" }
  | { kind: "offline" }
  | { kind: "error" }
  | { kind: "ready" }
  | { kind: "weak"; loadedAt: number };

export const WEAK_NETWORK_MS = 10_000;

export function fourMonthCardState(input: {
  /** An answer of the invoice list is in memory (one GET, the whole list: no page). */
  hasData: boolean;
  /** When that answer arrived (epoch ms). */
  loadedAt: number;
  /** Business day (Paris, `YYYY-MM-DD`) of that answer, and today's. */
  loadedDay: string | null;
  today: string;
  /** The last request failed; `networkFailure` when no answer came back at all. */
  failed: boolean;
  networkFailure: boolean;
  /** A request has been running for more than `WEAK_NETWORK_MS`. */
  slow: boolean;
}): FourMonthCardState {
  const lost = { kind: input.networkFailure ? "offline" : "error" } as const;
  if (!input.hasData) return input.failed ? lost : { kind: "loading" };
  const sameDay = input.loadedDay !== null && input.loadedDay === input.today;
  if (input.failed || input.slow) {
    if (sameDay) return { kind: "weak", loadedAt: input.loadedAt };
    return input.failed ? lost : { kind: "offline" };
  }
  // Another day's figures while the new day's are on their way: never shown as today's.
  return sameDay ? { kind: "ready" } : { kind: "loading" };
}
