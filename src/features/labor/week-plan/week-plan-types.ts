// Weekly labor plan ("Kế hoạch tuần") v2: a task runs over one or more days; each day holds
// the quantity done that day. Mirrors the back end's app/api/v1/labor/week_plan_routes.py and
// the web's src/types/labor-week-plan.ts.

/** `site` = work of the crew; `owner` = the boss's own logistics ("Việc của tôi"): done / not done only. */
export type WeekPlanKind = "site" | "owner";

/**
 * The final rating of a task, set by hand once for the whole task (the app
 * never suggests one). `unrated` = not rated yet. An owner task only uses
 * `unrated` (not done) and `achieved` (done).
 */
export type WeekPlanStatus =
  "unrated" | "achieved" | "acceptable" | "not_achieved" | "skipped";

/** The four ratings a site task can be given, in the order of the buttons. */
export const WEEK_PLAN_RATINGS = [
  "achieved",
  "acceptable",
  "not_achieved",
  "skipped",
] as const;
export type WeekPlanRating = (typeof WEEK_PLAN_RATINGS)[number];

export const WEEK_PLAN_REASONS = [
  "materials",
  "weather",
  "labor",
  "drawings",
  "client",
  "other",
] as const;

/** Why a task is late, or was not done as planned. */
export type WeekPlanReason = (typeof WEEK_PLAN_REASONS)[number];

/** One day of a task. */
export interface WeekPlanEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** Quantity done that day, in the task's unit. */
  qty_actual: number | null;
  /** Why that day was late. */
  reason_code: WeekPlanReason | null;
  reason_note: string | null;
  note: string | null;
}

export interface WeekPlanItem {
  id: string;
  project_id: string;
  title: string;
  kind: WeekPlanKind;
  /** A default group key (see WEEK_PLAN_DEFAULT_GROUPS) or a name the user typed. */
  group: string | null;
  /** YYYY-MM-DD: the task's first day. */
  start_date: string;
  /** How many days the task was expected to take. */
  planned_days: number | null;
  qty_planned: number | null;
  unit: string | null;
  worker_ids: string[];
  status: WeekPlanStatus;
  /** The reason of the rating (required for acceptable / not_achieved). */
  reason_code: WeekPlanReason | null;
  reason_note: string | null;
  position: number;
  /** One per day of the task, by date. Never empty. */
  entries: WeekPlanEntry[];
  updated_at: string;
}

export interface WeekPlanListResponse {
  items: WeekPlanItem[];
  /** Every group in use on the project (default keys and custom names). */
  groups: string[];
}

export interface CreateWeekPlanItemPayload {
  title: string;
  start_date: string;
  kind?: WeekPlanKind;
  group?: string | null;
  planned_days?: number | null;
  qty_planned?: number | null;
  unit?: string | null;
  worker_ids?: string[];
}

export type UpdateWeekPlanItemPayload = Partial<
  Pick<
    WeekPlanItem,
    | "title"
    | "start_date"
    | "group"
    | "planned_days"
    | "qty_planned"
    | "unit"
    | "worker_ids"
    | "position"
    | "status"
    | "reason_code"
    | "reason_note"
  >
>;

export type WeekPlanEntryPayload = Partial<
  Pick<WeekPlanEntry, "qty_actual" | "reason_code" | "reason_note" | "note">
>;

/** Text limits of the API (CreateItemSchema / UpdateItemSchema / EntrySchema). */
export const WEEK_PLAN_TITLE_MAX = 500;
export const WEEK_PLAN_NOTE_MAX = 1000;
export const WEEK_PLAN_GROUP_MAX = 64;
export const WEEK_PLAN_UNIT_MAX = 32;
export const WEEK_PLAN_DAYS_MAX = 60;
