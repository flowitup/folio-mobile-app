/**
 * Weekly labor plan ("Kế hoạch tuần"): the pure rules of the tab, the same as the web's
 * src/lib/labor/week-plan.ts.
 *
 * A week runs Monday to Saturday; Sunday can be switched on. Days are YYYY-MM-DD keys of the
 * business calendar (Europe/Paris, see `businessToday` in src/lib/format/date.ts): every
 * computation here is done on the key itself (UTC arithmetic on the calendar day), never on
 * the phone's clock, so the phone, the web and the server always agree.
 *
 * The back end has no "summary" endpoint: the week's figures, the unfinished jobs and the
 * carry-over links are derived here from the items.
 */

import { WEEK_PLAN_REASONS } from "@/features/labor/week-plan/week-plan-types";
import type {
  WeekPlanItem,
  WeekPlanReason,
  WeekPlanStatus,
} from "@/features/labor/week-plan/week-plan-types";
import { formatDate, formatDayMonth } from "@/lib/format/date";

export type DayRel = "past" | "today" | "future";
export type WeekRel = "past" | "current" | "future";

const DAY_MS = 86_400_000;

function utcMs(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** YYYY-MM-DD `days` calendar days after the YYYY-MM-DD `day`. */
export function addDaysToDayKey(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** ISO weekday of a YYYY-MM-DD day: 1 = Monday … 7 = Sunday. */
export function isoWeekday(day: string): number {
  return new Date(utcMs(day)).getUTCDay() || 7;
}

const DOW_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type DowKey = (typeof DOW_KEYS)[number];

/** Message key of a day's weekday, under `labor.weekPlan.dow.long` / `.short`. */
export function dowKey(day: string): DowKey {
  return DOW_KEYS[isoWeekday(day) - 1];
}

/** The Monday (YYYY-MM-DD) of the week that contains `day`. */
export function weekStartOf(day: string): string {
  return addDaysToDayKey(day, 1 - isoWeekday(day));
}

/** ISO 8601 week number (1–53) of `day`: the week of the year's first Thursday is week 1. */
export function isoWeekNumber(day: string): number {
  // The Thursday of this week decides which year the week belongs to.
  const thursday = utcMs(day) + (4 - isoWeekday(day)) * DAY_MS;
  const yearStart = Date.UTC(new Date(thursday).getUTCFullYear(), 0, 1);
  return Math.floor((thursday - yearStart) / DAY_MS / 7) + 1;
}

/** The days of the week starting on `weekStart` (a Monday): Mon–Sat, plus Sunday when asked. */
export function weekDays(weekStart: string, includeSunday = false): string[] {
  return Array.from({ length: includeSunday ? 7 : 6 }, (_, i) =>
    addDaysToDayKey(weekStart, i),
  );
}

/** The Sunday of the week starting on `weekStart`. */
export function sundayOf(weekStart: string): string {
  return addDaysToDayKey(weekStart, 6);
}

/** Where `day` stands against today (both YYYY-MM-DD, so plain text order is date order). */
export function dayRel(day: string, today: string): DayRel {
  if (day < today) return "past";
  return day === today ? "today" : "future";
}

/** Where a week (its shown days, in order) stands against today. */
export function weekRel(days: string[], today: string): WeekRel {
  if (days.length === 0) return "current";
  if (days[days.length - 1] < today) return "past";
  return days[0] > today ? "future" : "current";
}

/**
 * One read covers the week before (its unfinished jobs can be carried into this one), the
 * week shown and the week after (where jobs carried out of this one land): 21 days, under
 * the API's 31-day limit.
 */
export function fetchWindow(weekStart: string): { from: string; to: string } {
  return {
    from: addDaysToDayKey(weekStart, -7),
    to: addDaysToDayKey(weekStart, 13),
  };
}

export interface WeekPlanCounts {
  done: number;
  partial: number;
  skipped: number;
  /** Nothing logged yet (status "planned"). */
  todo: number;
  total: number;
}

/** The key a status is shown under: "planned" reads as "not logged yet". */
export type StatusKey = "done" | "partial" | "skipped" | "todo";

export function statusKey(status: WeekPlanStatus): StatusKey {
  return status === "planned" ? "todo" : status;
}

export function countItems(
  items: Pick<WeekPlanItem, "status">[],
): WeekPlanCounts {
  const counts: WeekPlanCounts = {
    done: 0,
    partial: 0,
    skipped: 0,
    todo: 0,
    total: items.length,
  };
  for (const item of items) counts[statusKey(item.status)] += 1;
  return counts;
}

/** The items of each day in `days`, in the day's order. Items dated outside `days` are left out. */
export function groupByDay(
  items: WeekPlanItem[],
  days: string[],
): Record<string, WeekPlanItem[]> {
  const byDay: Record<string, WeekPlanItem[]> = Object.fromEntries(
    days.map((d) => [d, [] as WeekPlanItem[]]),
  );
  for (const item of items) byDay[item.date]?.push(item);
  for (const day of days) byDay[day].sort((a, b) => a.position - b.position);
  return byDay;
}

/** The items dated on one of `days`, day by day and in each day's order. */
export function itemsOfDays(
  items: WeekPlanItem[],
  days: string[],
): WeekPlanItem[] {
  const byDay = groupByDay(items, days);
  return days.flatMap((d) => byDay[d]);
}

/** A job that did not get done as planned: only part of it, or none of it. */
export function isUnfinished(status: WeekPlanStatus): boolean {
  return status === "partial" || status === "skipped";
}

/**
 * For each job that was carried over: the job that continues it (the item whose
 * `carried_from` is its id). "Carry to next week" never edits the old item, so this link is
 * the only trace of it.
 */
export function carriedTargets(
  items: WeekPlanItem[],
): Map<string, WeekPlanItem> {
  const targets = new Map<string, WeekPlanItem>();
  for (const item of items) {
    if (item.carried_from && !targets.has(item.carried_from))
      targets.set(item.carried_from, item);
  }
  return targets;
}

/**
 * The jobs of `days` left unfinished and not carried over yet. `allItems` is everything
 * loaded (the weeks around too), to see what was already carried.
 */
export function unfinishedItems(
  allItems: WeekPlanItem[],
  days: string[],
): WeekPlanItem[] {
  const carried = carriedTargets(allItems);
  return itemsOfDays(allItems, days).filter(
    (item) => isUnfinished(item.status) && !carried.has(item.id),
  );
}

/** How many unfinished jobs each reason explains, most frequent first (then in the reasons' own order). */
export function reasonTally(
  items: Pick<WeekPlanItem, "status" | "reason_code">[],
): { reason: WeekPlanReason; count: number }[] {
  const tally = new Map<WeekPlanReason, number>();
  for (const item of items) {
    if (isUnfinished(item.status) && item.reason_code)
      tally.set(item.reason_code, (tally.get(item.reason_code) ?? 0) + 1);
  }
  return WEEK_PLAN_REASONS.filter((reason) => tally.has(reason))
    .map((reason) => ({ reason, count: tally.get(reason)! }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Who was on site each day, from attendance (read only, never written here): the workers
 * with a logged day. A day a worker sent that no manager has validated yet ("pending") does
 * not count. A day without any is absent from the result: "not logged", not "nobody".
 */
export function presentByDay(
  entries: { worker_id: string; date: string; status?: string | null }[],
): Record<string, string[]> {
  const byDay: Record<string, string[]> = {};
  for (const entry of entries) {
    if (entry.status === "pending") continue;
    const ids = (byDay[entry.date] ??= []);
    if (!ids.includes(entry.worker_id)) ids.push(entry.worker_id);
  }
  return byDay;
}

/** `ids` with `id` added or removed, kept in the order of `order` (the roster), unknown ids last. */
export function toggleWorker(
  ids: string[],
  id: string,
  order: string[],
): string[] {
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
  const rank = (x: string) => {
    const i = order.indexOf(x);
    return i === -1 ? order.length : i;
  };
  return [...next].sort((a, b) => rank(a) - rank(b));
}

/**
 * Whether deleting a job asks first: something was logged on it (a result or a note of what
 * was done), so one tap must not lose it.
 */
export function deleteNeedsConfirm(
  item: Pick<WeekPlanItem, "status" | "actual">,
): boolean {
  return item.status !== "planned" || Boolean(item.actual);
}

/**
 * The first and last shown day of a week: "14/12 – 19/12/2026"; the first day carries its year
 * too when the week crosses the new year ("28/12/2026 – 02/01/2027"). Same as the web's
 * `formatDayRange`.
 */
export function formatWeekRange(first: string, last: string): string {
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${sameYear ? formatDayMonth(first) : formatDate(first)} – ${formatDate(last)}`;
}
