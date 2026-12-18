/**
 * Weekly labor plan ("Kế hoạch tuần") v2: the pure rules of the tab, the same as the web's
 * src/lib/labor/week-plan.ts.
 *
 * A task runs over one or more days (its entries); each day holds the
 * quantity done that day. The total is the sum of the days. A task is rated
 * by hand, once; nothing here ever suggests a rating.
 *
 * A week runs Monday to Saturday; Sunday can be switched on. Days are
 * YYYY-MM-DD keys of the business calendar (Europe/Paris, see
 * `businessToday` in src/lib/format/date.ts): every computation here is done on the key
 * itself (UTC arithmetic on the calendar day), never on the runtime's clock,
 * so the phone, the web and the server always agree.
 *
 * The back end has no "summary" endpoint: the week's figures (planned vs
 * actual per unit, ratings, late tasks) are derived here from the tasks.
 */

import type {
  WeekPlanEntry,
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

/** Message key of a day's weekday, under `labor.weekPlan.dow.long` / `.short` / `.inline`. */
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

/** One read covers the week shown, Monday to Sunday: a task with a day in it comes with all its days. */
export function fetchWindow(weekStart: string): { from: string; to: string } {
  return { from: weekStart, to: addDaysToDayKey(weekStart, 6) };
}

// ---- Quantities ----

/** Sums without the float dust of 0.1 + 0.2: quantities carry at most 3 decimals. */
function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

type WithEntries = Pick<WeekPlanItem, "entries">;

/** The days of a task, in date order. */
export function taskDays(item: WithEntries): string[] {
  return item.entries.map((entry) => entry.date).sort();
}

export function lastTaskDay(item: WithEntries): string {
  const days = taskDays(item);
  return days[days.length - 1];
}

export function entryOn(
  item: WithEntries,
  day: string,
): WeekPlanEntry | undefined {
  return item.entries.find((entry) => entry.date === day);
}

/** Total done so far: the sum of the days' quantities. Null when no day has one. */
export function totalActual(item: WithEntries): number | null {
  const logged = item.entries.filter((entry) => entry.qty_actual !== null);
  if (logged.length === 0) return null;
  return round3(
    logged.reduce((sum, entry) => sum + (entry.qty_actual ?? 0), 0),
  );
}

/** More was done than planned: the star. Exactly the plan is not a star. */
export function isOverPlan(
  item: WithEntries & Pick<WeekPlanItem, "qty_planned">,
): boolean {
  const total = totalActual(item);
  return (
    item.qty_planned !== null && total !== null && total > item.qty_planned
  );
}

/** How full the progress bar is, 0–1 (an over-plan task is a full bar). Null when the task has no planned quantity. */
export function progressRatio(
  item: WithEntries & Pick<WeekPlanItem, "qty_planned">,
): number | null {
  if (item.qty_planned === null) return null;
  const total = totalActual(item) ?? 0;
  if (item.qty_planned <= 0) return total > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, total / item.qty_planned));
}

/** Reads what a user typed in a quantity field ("2,5", " 3 "): a number ≥ 0, null for empty, undefined for nonsense. */
export function parseQty(text: string): number | null | undefined {
  const cleaned = text.trim().replace(/\s/g, "").replace(",", ".");
  if (!cleaned) return null;
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(cleaned)) return undefined;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0 || value > 999_999_999)
    return undefined;
  return round3(value);
}

// ---- Late against what was foreseen ----

export interface DelayInfo {
  /** The day the label speaks of: the task's latest day up to today. */
  day: string;
  total: number;
  planned: number;
  unit: string | null;
  /** The most recent reason given on a day of the task, if any. */
  reason: WeekPlanReason | null;
  reasonNote: string | null;
}

type DelayFields = WithEntries &
  Pick<
    WeekPlanItem,
    "kind" | "status" | "planned_days" | "qty_planned" | "unit"
  >;

/**
 * A task is late when it runs on more days than foreseen and the planned
 * quantity is still not reached ("Trễ so với dự tính: thứ 4 mới 3/5 cửa,
 * thiếu vật tư"). It needs both a planned duration and a planned quantity;
 * a task that was not done at all ("skipped") is not "late".
 */
export function delayInfo(item: DelayFields, today: string): DelayInfo | null {
  if (item.kind !== "site" || item.status === "skipped") return null;
  if (item.planned_days === null || item.qty_planned === null) return null;
  const days = taskDays(item);
  if (days.length <= item.planned_days) return null;
  const total = totalActual(item) ?? 0;
  if (total >= item.qty_planned) return null;
  const reached = days.filter((day) => day <= today);
  const day =
    reached.length > 0 ? reached[reached.length - 1] : days[days.length - 1];
  const explained = [...item.entries]
    .filter((entry) => entry.reason_code && entry.date <= day)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return {
    day,
    total,
    planned: item.qty_planned,
    unit: item.unit,
    reason: explained?.reason_code ?? null,
    reasonNote: explained?.reason_note ?? null,
  };
}

// ---- The week ----

function byStart(a: WeekPlanItem, b: WeekPlanItem): number {
  return (
    a.start_date.localeCompare(b.start_date) ||
    a.position - b.position ||
    a.id.localeCompare(b.id)
  );
}

/** The tasks of one kind with at least one day among `days`, by start date. */
export function tasksOfWeek(
  items: WeekPlanItem[],
  days: string[],
  kind: WeekPlanItem["kind"],
): WeekPlanItem[] {
  const shown = new Set(days);
  return items
    .filter(
      (item) =>
        item.kind === kind &&
        item.entries.some((entry) => shown.has(entry.date)),
    )
    .sort(byStart);
}

/** The other site tasks that already have `day` (asked about when a day is added to a task). */
export function siteTasksOnDay(
  items: WeekPlanItem[],
  day: string,
  exceptId: string,
): WeekPlanItem[] {
  return items
    .filter(
      (item) =>
        item.kind === "site" &&
        item.id !== exceptId &&
        item.entries.some((entry) => entry.date === day),
    )
    .sort(byStart);
}

/** The day "Thêm ngày" offers: the day after the task's last one, skipping Sunday unless the week works on Sundays. */
export function nextDayToAdd(item: WithEntries, includeSunday = false): string {
  const next = addDaysToDayKey(lastTaskDay(item), 1);
  return !includeSunday && isoWeekday(next) === 7
    ? addDaysToDayKey(next, 1)
    : next;
}

export interface UnitTotal {
  /** The unit as first written ("m²"); "" for quantities without a unit. */
  unit: string;
  planned: number;
  actual: number;
}

/** How a unit is compared: "M²" and " m² " are one unit; "" stands for quantities without a unit. */
export function unitKey(unit: string | null): string {
  return (unit ?? "").trim().toLocaleLowerCase();
}

function addUnit(
  totals: Map<string, UnitTotal>,
  unit: string | null,
  planned: number,
  actual: number,
): void {
  const key = unitKey(unit);
  const row = totals.get(key) ?? {
    unit: (unit ?? "").trim(),
    planned: 0,
    actual: 0,
  };
  row.planned = round3(row.planned + planned);
  row.actual = round3(row.actual + actual);
  totals.set(key, row);
}

/**
 * What was done on one day, unit by unit. Different units are never added
 * together: 3 cửa and 12 m² stay two figures.
 */
export function dayUnitTotals(items: WeekPlanItem[], day: string): UnitTotal[] {
  const totals = new Map<string, UnitTotal>();
  for (const item of items) {
    if (item.kind !== "site") continue;
    const qty = entryOn(item, day)?.qty_actual;
    if (qty === null || qty === undefined) continue;
    addUnit(totals, item.unit, 0, qty);
  }
  return [...totals.values()];
}

export type RatingCounts = Record<WeekPlanStatus, number>;

export interface WeekSummary {
  /** Site tasks with a day in the week. */
  tasks: number;
  /** Planned and done per unit, over the tasks that have a planned quantity or a logged one. */
  units: UnitTotal[];
  ratings: RatingCounts;
  /** Tasks late against what was foreseen (see delayInfo). */
  delayed: number;
  /** Tasks that did more than planned (the stars). */
  stars: number;
}

/**
 * The week's figures. Quantities are those of the whole task (every day of
 * it, also outside the week), like its progress bar: a task is planned and
 * measured as one piece.
 */
export function weekSummary(
  items: WeekPlanItem[],
  days: string[],
  today: string,
): WeekSummary {
  const site = tasksOfWeek(items, days, "site");
  const units = new Map<string, UnitTotal>();
  const ratings: RatingCounts = {
    unrated: 0,
    achieved: 0,
    acceptable: 0,
    not_achieved: 0,
    skipped: 0,
  };
  let delayed = 0;
  let stars = 0;
  for (const item of site) {
    ratings[item.status] += 1;
    const total = totalActual(item);
    if (item.qty_planned !== null || total !== null)
      addUnit(units, item.unit, item.qty_planned ?? 0, total ?? 0);
    if (delayInfo(item, today)) delayed += 1;
    if (isOverPlan(item)) stars += 1;
  }
  return {
    tasks: site.length,
    units: [...units.values()],
    ratings,
    delayed,
    stars,
  };
}

// ---- Tapping the summary: which tasks the list shows ----

/**
 * What was tapped in the week's summary. One choice per group: a rating, the
 * "late" chip, a unit; they add up (a task must pass all of them).
 */
export interface WeekFilter {
  rating: WeekPlanStatus | null;
  late: boolean;
  /** A unit as unitKey() writes it; "" = the quantities without a unit. */
  unit: string | null;
}

export const NO_WEEK_FILTER: WeekFilter = {
  rating: null,
  late: false,
  unit: null,
};

export function isWeekFilterActive(filter: WeekFilter): boolean {
  return filter.rating !== null || filter.late || filter.unit !== null;
}

/** A tap in the summary. Tapping what is already chosen takes it off; another one of the same group replaces it. */
export type WeekFilterClick =
  { rating: WeekPlanStatus } | { late: true } | { unit: string | null };

export function toggleWeekFilter(
  filter: WeekFilter,
  click: WeekFilterClick,
): WeekFilter {
  if ("rating" in click)
    return {
      ...filter,
      rating: filter.rating === click.rating ? null : click.rating,
    };
  if ("late" in click) return { ...filter, late: !filter.late };
  const unit = unitKey(click.unit);
  return { ...filter, unit: filter.unit === unit ? null : unit };
}

/**
 * The task counts in the summary's row of that unit: same unit, and for the
 * row without a unit, a quantity planned or logged (a task with neither is in
 * no row).
 */
function usesUnit(item: WeekPlanItem, unit: string): boolean {
  if (unitKey(item.unit) !== unit) return false;
  return unit !== "" || item.qty_planned !== null || totalActual(item) !== null;
}

/** The crew's tasks that pass everything chosen in the summary, in the order given. Changes nothing in the data. */
export function applyWeekFilter(
  siteTasks: WeekPlanItem[],
  filter: WeekFilter,
  today: string,
): WeekPlanItem[] {
  return siteTasks.filter(
    (item) =>
      (filter.rating === null || item.status === filter.rating) &&
      (!filter.late || delayInfo(item, today) !== null) &&
      (filter.unit === null || usesUnit(item, filter.unit)),
  );
}

// ---- One day at a time (the phone's day strip) ----

/** The tasks with a day on `day`, in the order given. */
export function tasksOnDay(items: WeekPlanItem[], day: string): WeekPlanItem[] {
  return items.filter((item) =>
    item.entries.some((entry) => entry.date === day),
  );
}

/**
 * The day whose tasks are listed: the one picked in the strip while it is a
 * day of the week shown; otherwise today when the week has it, and the
 * week's first day when it does not.
 */
export function defaultDay(
  days: string[],
  today: string,
  picked: string | null = null,
): string {
  if (picked !== null && days.includes(picked)) return picked;
  return days.includes(today) ? today : days[0];
}

/** The day `delta` steps from `day` among the days shown; the same day at either end of the week. */
export function stepDay(days: string[], day: string, delta: 1 | -1): string {
  const index = days.indexOf(day);
  if (index < 0) return day;
  return days[Math.min(days.length - 1, Math.max(0, index + delta))];
}

/** A finger must travel this far sideways, and clearly more than up or down, to change the day. */
export const SWIPE_DAY_MIN_DX = 56;

/**
 * What a swipe over the list means: 1 = the next day (finger to the left),
 * -1 = the day before, 0 = not a swipe (too short, or mostly a scroll).
 */
export function swipeDayStep(dx: number, dy: number): 1 | -1 | 0 {
  if (Math.abs(dx) < SWIPE_DAY_MIN_DX || Math.abs(dx) < 2 * Math.abs(dy))
    return 0;
  return dx < 0 ? 1 : -1;
}

/**
 * A press on − or + of a day's quantity: one whole step, never under 0. An
 * empty day counts from 0 on +, and stays empty on − (nothing was logged).
 */
export function stepQty(value: number | null, delta: 1 | -1): number | null {
  if (value === null) return delta > 0 ? 1 : null;
  return round3(Math.min(999_999_999, Math.max(0, value + delta)));
}

// ---- Groups and units ----

/** The groups every project starts with. Their names are translated (labor.weekPlan.group.*). */
export const WEEK_PLAN_DEFAULT_GROUPS = [
  "doors",
  "plumbing_electric",
  "paint",
  "finishing",
  "other",
] as const;
export type WeekPlanDefaultGroup = (typeof WEEK_PLAN_DEFAULT_GROUPS)[number];

export function isDefaultGroup(
  group: string | null,
): group is WeekPlanDefaultGroup {
  return (
    group !== null &&
    (WEEK_PLAN_DEFAULT_GROUPS as readonly string[]).includes(group)
  );
}

/** Units offered when planning a quantity; any other text can be typed. */
export const WEEK_PLAN_UNIT_SUGGESTIONS = [
  "cái",
  "m",
  "m²",
  "m³",
  "ca",
  "giờ",
  "bộ",
] as const;

const DEFAULT_GROUP_COLORS: Record<WeekPlanDefaultGroup, string> = {
  doors: "#b45309",
  plumbing_electric: "#1d4ed8",
  paint: "#be185d",
  finishing: "#15803d",
  other: "#57534e",
};
const CUSTOM_GROUP_COLORS = [
  "#7c3aed",
  "#0e7490",
  "#a16207",
  "#b91c1c",
  "#4d7c0f",
  "#0f766e",
  "#9d174d",
  "#4338ca",
];

/** The colour of a group's chip: fixed for the default groups, stable (from the name) for the others. */
export function groupColor(group: string): string {
  if (isDefaultGroup(group)) return DEFAULT_GROUP_COLORS[group];
  let hash = 0;
  for (const char of group.trim().toLocaleLowerCase())
    hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return CUSTOM_GROUP_COLORS[hash % CUSTOM_GROUP_COLORS.length];
}

/** The groups to offer: the defaults first, then the project's own (those in use and those just added), by name. */
export function groupOptions(...lists: (string | null)[][]): string[] {
  const custom = new Map<string, string>();
  for (const group of lists.flat()) {
    const name = group?.trim();
    if (!name || isDefaultGroup(name)) continue;
    const key = name.toLocaleLowerCase();
    if (!custom.has(key)) custom.set(key, name);
  }
  return [
    ...WEEK_PLAN_DEFAULT_GROUPS,
    ...[...custom.values()].sort((a, b) => a.localeCompare(b)),
  ];
}

/**
 * Who was on site each day, from attendance (read only, never written here):
 * the workers with a logged day. A day a worker sent that no manager has
 * validated yet ("pending") does not count. A day without any is absent from
 * the result: "not logged", not "nobody".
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
 * Something was written on that day (a quantity, even 0, a reason or a note): taking the day
 * off the task loses it, so it is not done on one tap.
 */
export function dayHasRecord(
  entry: Pick<
    WeekPlanEntry,
    "qty_actual" | "reason_code" | "reason_note" | "note"
  >,
): boolean {
  return (
    entry.qty_actual !== null ||
    Boolean(entry.reason_code) ||
    Boolean(entry.reason_note?.trim()) ||
    Boolean(entry.note?.trim())
  );
}

/** A task with something logged on it (a rating, a quantity, more than one day) is not deleted on one tap. */
export function deleteNeedsConfirm(
  item: Pick<WeekPlanItem, "status" | "entries">,
): boolean {
  return (
    item.status !== "unrated" ||
    totalActual(item) !== null ||
    item.entries.length > 1
  );
}

/** "14/12 – 19/12/2026"; the first day carries its year when the week spans two. */
export function formatWeekRange(first: string, last: string): string {
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${sameYear ? formatDayMonth(first) : formatDate(first)} – ${formatDate(last)}`;
}
