/**
 * What every piece of the weekly plan reads: the week shown, its tasks, who may edit, the
 * workers, and the writes. Built once by WeekPlanTab.
 */

import { createContext, useContext } from "react";

import type { WeekFilter, WeekFilterClick } from "@/lib/labor/week-plan";

import type {
  UpdateWeekPlanItemPayload,
  WeekPlanEntryPayload,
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
  /** The crew's tasks with a day in the week, by start date. */
  siteTasks: WeekPlanItem[];
  /** The owner's own tasks ("Việc của tôi") with a day in the week. */
  ownerTasks: WeekPlanItem[];
  attendance: Attendance;
  /**
   * The day the cards speak of ("Hôm nay: 1 cửa") and the task sheet marks: the day chosen
   * in the strip, or today while the list shows the whole week (null when today is not a day
   * of the week shown).
   */
  focusDay: string | null;
  /**
   * What was tapped in the summary: it narrows the list of the crew's tasks on screen,
   * nothing else (not the summary's figures, not the owner's tasks). Kept on the screen
   * only, never sent.
   */
  filter: WeekFilter;
  /** A tap in the summary: chooses, or takes off what was chosen. */
  toggleFilter: (click: WeekFilterClick) => void;
  workersById: Map<string, PlanWorker>;
  /** Change or rate a task. */
  editItem: (
    id: string,
    changes: UpdateWeekPlanItemPayload,
    mode?: "now" | "typing",
  ) => void;
  /** Log one day of a task. */
  logEntry: (
    id: string,
    day: string,
    changes: WeekPlanEntryPayload,
    mode?: "now" | "typing",
  ) => void;
  /** Save now what was typed on a task, or on one of its days. */
  commit: (id: string, day?: string) => void;
  /** Open a task's sheet: its days, its rating, change and delete. */
  openTask: (id: string) => void;
  /** Open the task form on a task. */
  openForm: (id: string) => void;
  /** "Thêm ngày" on a task (asks first when the day already has another task). */
  addDay: (item: WeekPlanItem) => void;
  removeDay: (item: WeekPlanItem, day: string) => void;
  /** Delete a task (asks first when something was logged on it). */
  deleteItem: (item: WeekPlanItem) => void;
}

const WeekPlanContext = createContext<WeekPlanContextValue | null>(null);

export const WeekPlanProvider = WeekPlanContext.Provider;

export function useWeekPlanContext(): WeekPlanContextValue {
  const value = useContext(WeekPlanContext);
  if (!value)
    throw new Error("useWeekPlanContext must be used inside WeekPlanTab");
  return value;
}
