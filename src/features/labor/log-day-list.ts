/**
 * The "Chấm công" sheet's list (S3-MOB-5, L41 to L44): which workers it offers, in which
 * group, and the figures of its footer. Pure functions, so the sheet's rules are tested
 * without rendering it. Nothing here changes what is sent: the sheet still posts
 * `buildBulkEntries(states)`, the same payload as before.
 */
import { foldForSearch } from "@/lib/utils/fold-for-search";

import type { LaborEntry, ShiftType, Worker } from "./labor-types";

/** The site's recent crew: workers with a day on this site in the 7 days before the logged day. */
export const RECENT_CREW_DAYS = 7;

/** Calendar arithmetic on `YYYY-MM-DD` in UTC, so no device time zone can move the day. */
export function isoDaysBefore(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d - days));
  return at.toISOString().slice(0, 10);
}

/** The window of the recent crew: the 7 days before `date`, `date` itself left out. */
export function recentCrewWindow(date: string): { from: string; to: string } {
  return {
    from: isoDaysBefore(date, RECENT_CREW_DAYS),
    to: isoDaysBefore(date, 1),
  };
}

/** The name the sheet shows (unchanged) and sorts by. */
export function workerDisplayName(worker: Worker): string {
  return worker.name;
}

/** What a search reads: the worker's name and, when it differs, the linked person's. */
function searchText(worker: Worker): string {
  return foldForSearch(`${worker.name} ${worker.person_name ?? ""}`);
}

/**
 * What the sheet offers: active workers not yet logged that day (today's rule), whose name
 * holds the query once accents and case are folded ("khanh" finds "Khánh", "duc" finds "Đức").
 */
export function workersForLog(
  workers: Worker[],
  loggedWorkerIds: Set<string>,
  query: string,
): Worker[] {
  const needle = foldForSearch(query.trim());
  return workers.filter(
    (worker) =>
      worker.is_active &&
      !loggedWorkerIds.has(worker.id) &&
      (!needle || searchText(worker).includes(needle)),
  );
}

function byName(a: Worker, b: Worker): number {
  const left = foldForSearch(workerDisplayName(a));
  const right = foldForSearch(workerDisplayName(b));
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Two groups, both open: the site's recent crew first (most days in the window first, then
 * by name), then every other worker by name. Every worker stays selectable in either group.
 * Entries outside the window are ignored, so a caller may pass a wider range.
 */
export function groupWorkersForLog(
  workers: Worker[],
  entries: LaborEntry[],
  date: string,
): { recent: Worker[]; others: Worker[] } {
  const { from, to } = recentCrewWindow(date);
  const days = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (entry.date < from || entry.date > to) continue;
    const seen = days.get(entry.worker_id) ?? new Set<string>();
    seen.add(entry.date);
    days.set(entry.worker_id, seen);
  }
  const recent = workers
    .filter((worker) => days.has(worker.id))
    .sort(
      (a, b) =>
        (days.get(b.id)?.size ?? 0) - (days.get(a.id)?.size ?? 0) ||
        byName(a, b),
    );
  const others = workers.filter((worker) => !days.has(worker.id)).sort(byName);
  return { recent, others };
}

export type LogSelectionState = {
  checked: boolean;
  shift_type: ShiftType;
  supplement_hours: number;
};

export type LogSelectionSummary = {
  count: number;
  byShift: Record<ShiftType, number>;
  extraHours: number;
};

/** The footer's figures: ticked workers, how many per shift, and the extra hours added up. */
export function logSelectionSummary(
  states: Record<string, LogSelectionState>,
): LogSelectionSummary {
  const summary: LogSelectionSummary = {
    count: 0,
    byShift: { full: 0, half: 0, overtime: 0 },
    extraHours: 0,
  };
  for (const state of Object.values(states)) {
    if (!state.checked) continue;
    summary.count += 1;
    summary.byShift[state.shift_type] += 1;
    summary.extraHours += state.supplement_hours;
  }
  return summary;
}
