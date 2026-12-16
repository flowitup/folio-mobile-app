// Weekly labor plan ("Kế hoạch tuần"): one planned job on one day, with what really happened.
// Mirrors the back end's app/api/v1/labor/week_plan_routes.py and the web's
// src/types/labor-week-plan.ts.

/** `planned` = nothing logged yet for that job. */
export type WeekPlanStatus = "planned" | "done" | "partial" | "skipped";

export const WEEK_PLAN_REASONS = [
  "materials",
  "weather",
  "labor",
  "drawings",
  "client",
  "other",
] as const;

/** Why a job is late or blocked. */
export type WeekPlanReason = (typeof WEEK_PLAN_REASONS)[number];

export interface WeekPlanItem {
  id: string;
  project_id: string;
  /** YYYY-MM-DD */
  date: string;
  /** Order inside the day. */
  position: number;
  /** What was intended. May be empty on an unplanned job. */
  planned: string;
  /** Free note of what was really done. */
  actual: string | null;
  status: WeekPlanStatus;
  reason_code: WeekPlanReason | null;
  reason_note: string | null;
  /** Workers assigned to the job (optional). */
  worker_ids: string[];
  /** Work done that was not in the plan. */
  unplanned: boolean;
  /** Id of the unfinished job this one continues, when it was carried over. */
  carried_from: string | null;
  updated_at: string;
}

export interface WeekPlanItemListResponse {
  items: WeekPlanItem[];
}

export interface CreateWeekPlanItemPayload {
  date: string;
  planned: string;
  actual?: string | null;
  status?: WeekPlanStatus;
  reason_code?: WeekPlanReason | null;
  reason_note?: string | null;
  worker_ids?: string[];
  unplanned?: boolean;
  carried_from?: string | null;
}

export type UpdateWeekPlanItemPayload = Partial<
  Pick<
    WeekPlanItem,
    | "date"
    | "planned"
    | "actual"
    | "status"
    | "reason_code"
    | "reason_note"
    | "worker_ids"
    | "position"
  >
>;

/** Text limits of the API (CreateItemSchema / UpdateItemSchema). */
export const WEEK_PLAN_PLANNED_MAX = 500;
export const WEEK_PLAN_NOTE_MAX = 1000;
