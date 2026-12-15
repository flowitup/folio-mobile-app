/**
 * What every piece of the weekly plan reads: the week shown, its items by day, who may edit,
 * the workers, and the writes. Built once by WeekPlanTab.
 */

import { createContext, useContext } from "react";

import type {
  CreateWeekPlanItemPayload,
  UpdateWeekPlanItemPayload,
  WeekPlanItem,
} from "./week-plan-types";

/** A worker as the plan shows them: a name, a role, a colour. Never pay. */
export interface PlanWorker {
  id: string;
  name: string;
  /** The role's label in the UI language, when the worker has one. */
  role: string | null;
  color: string;
  active: boolean;
}

/**
 * Who was on site, per day: the worker ids, `null` when attendance holds nothing for that
 * day, and no key at all when it is not known (still loading, the read failed, or the viewer
 * does not see the site's attendance).
 */
export type Attendance = Record<string, string[] | null>;

export interface WeekPlanContextValue {
  /** Today in Paris (YYYY-MM-DD). */
  today: string;
  /** May write the plan (project:manage_labor). Everyone else only reads. */
  canEdit: boolean;
  /** Monday of the week shown, and its ISO number. */
  weekStart: string;
  weekNumber: number;
  /** The days shown: Monday to Saturday, and Sunday when it is switched on. */
  days: string[];
  /** The items of each shown day, in order. */
  byDay: Record<string, WeekPlanItem[]>;
  /** The ISO week an item was carried from, when it was (null: from a week not loaded). */
  carriedFromWeek: (item: WeekPlanItem) => number | null;
  /** The ISO week an unfinished item was carried to, or null when it was not. */
  movedToWeek: (item: WeekPlanItem) => number | null;
  attendance: Attendance;
  workersById: Map<string, PlanWorker>;
  editItem: (
    id: string,
    changes: UpdateWeekPlanItemPayload,
    mode?: "now" | "typing",
  ) => void;
  commitItem: (id: string) => void;
  addItem: (payload: CreateWeekPlanItemPayload) => Promise<WeekPlanItem | null>;
  /** Open the detail sheet (reason and workers) of an item. */
  openSheet: (id: string) => void;
}

const WeekPlanContext = createContext<WeekPlanContextValue | null>(null);

export const WeekPlanProvider = WeekPlanContext.Provider;

export function useWeekPlanContext(): WeekPlanContextValue {
  const value = useContext(WeekPlanContext);
  if (!value)
    throw new Error("useWeekPlanContext must be used inside WeekPlanTab");
  return value;
}
