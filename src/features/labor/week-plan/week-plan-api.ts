// Weekly labor plan API ("Kế hoạch tuần" v2).
//
// Reads need project:read, writes project:manage_labor. One list call spans at most 31 days
// and returns every task with a day in the range, each with ALL its days (so totals are right
// for a task that started another week). There is no "summary" endpoint: the week's figures are counted on the phone
// (src/lib/labor/week-plan.ts).

import { useQuery } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrapAs, unwrapVoid } from "@/lib/query/api-error";

import type {
  CreateWeekPlanItemPayload,
  UpdateWeekPlanItemPayload,
  WeekPlanEntryPayload,
  WeekPlanItem,
  WeekPlanListResponse,
} from "./week-plan-types";

// The routes are newer than the generated schema (`src/api/generated/schema.d.ts`): typed by
// hand until `npm run api:types` runs against a server that has them (as labor-owed-workers).
const LIST_PATH = "/api/v1/projects/{project_id}/labor-week-plan";
const ITEM_PATH = "/api/v1/projects/{project_id}/labor-week-plan/{item_id}";
const ENTRY_PATH =
  "/api/v1/projects/{project_id}/labor-week-plan/{item_id}/entries/{day}";
const SHIFT_PATH =
  "/api/v1/projects/{project_id}/labor-week-plan/{item_id}/shift";

type UntypedCall = (
  path: string,
  init: {
    params: {
      path: Record<string, string>;
      query?: Record<string, string>;
    };
    body?: unknown;
  },
) => Promise<{
  data?: unknown;
  error?: unknown;
  response: { status: number; statusText: string };
}>;
const untyped = api as unknown as Record<
  "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  UntypedCall
>;

export const weekPlanKeys = {
  // Under ["projects", id]: a pull to refresh on the labor tab re-reads the plan too.
  all: (projectId: string) =>
    ["projects", projectId, "labor-week-plan"] as const,
  /** One read: the tasks with a day in `from`..`to` (YYYY-MM-DD, both included). */
  window: (projectId: string, from: string, to: string) =>
    ["projects", projectId, "labor-week-plan", from, to] as const,
};

/** What one read holds: the tasks, and every group in use on the project. */
export interface WeekPlanWindow {
  items: WeekPlanItem[];
  groups: string[];
}

/** The tasks with a day in `from`..`to` (YYYY-MM-DD, both included), and the groups in use. */
export async function fetchWeekPlan(
  projectId: string,
  from: string,
  to: string,
): Promise<WeekPlanWindow> {
  const body = unwrapAs<Partial<WeekPlanListResponse>>(
    await untyped.GET(LIST_PATH, {
      params: { path: { project_id: projectId }, query: { from, to } },
    }),
  );
  // A plan is never built from a default: an answer without the list is an error ("Thử lại"),
  // not an empty week. So is a list in the shape of before v2 (one job per day, no `entries`):
  // drawn as tasks it would show nothing true.
  if (
    !Array.isArray(body.items) ||
    body.items.some((item) => !Array.isArray(item?.entries))
  )
    throw new Error("labor-week-plan: answer without tasks");
  return {
    items: body.items,
    groups: Array.isArray(body.groups) ? body.groups : [],
  };
}

export async function createWeekPlanItem(
  projectId: string,
  payload: CreateWeekPlanItemPayload,
): Promise<WeekPlanItem> {
  return unwrapAs<WeekPlanItem>(
    await untyped.POST(LIST_PATH, {
      params: { path: { project_id: projectId } },
      body: payload,
    }),
  );
}

/** Change a task, or rate it (status + reason). */
export async function updateWeekPlanItem(
  projectId: string,
  itemId: string,
  payload: UpdateWeekPlanItemPayload,
): Promise<WeekPlanItem> {
  return unwrapAs<WeekPlanItem>(
    await untyped.PATCH(ITEM_PATH, {
      params: { path: { project_id: projectId, item_id: itemId } },
      body: payload,
    }),
  );
}

export async function deleteWeekPlanItem(
  projectId: string,
  itemId: string,
): Promise<void> {
  unwrapVoid(
    await untyped.DELETE(ITEM_PATH, {
      params: { path: { project_id: projectId, item_id: itemId } },
    }),
  );
}

/** Log a day of a task. A date the task does not have yet is added to it ("Thêm ngày"). */
export async function putWeekPlanEntry(
  projectId: string,
  itemId: string,
  day: string,
  payload: WeekPlanEntryPayload = {},
): Promise<WeekPlanItem> {
  return unwrapAs<WeekPlanItem>(
    await untyped.PUT(ENTRY_PATH, {
      params: { path: { project_id: projectId, item_id: itemId, day } },
      body: payload,
    }),
  );
}

/** Take a day off a task (a task keeps at least one). */
export async function deleteWeekPlanEntry(
  projectId: string,
  itemId: string,
  day: string,
): Promise<WeekPlanItem> {
  return unwrapAs<WeekPlanItem>(
    await untyped.DELETE(ENTRY_PATH, {
      params: { path: { project_id: projectId, item_id: itemId, day } },
    }),
  );
}

/** Push the days of a task dated `fromDate` or later one working day forward. */
export async function shiftWeekPlanItem(
  projectId: string,
  itemId: string,
  fromDate: string,
): Promise<WeekPlanItem> {
  return unwrapAs<WeekPlanItem>(
    await untyped.POST(SHIFT_PATH, {
      params: { path: { project_id: projectId, item_id: itemId } },
      body: { from_date: fromDate },
    }),
  );
}

/** One read window (see `fetchWindow`): the week shown, Monday to Sunday. */
export function useWeekPlanWindow(projectId: string, from: string, to: string) {
  return useQuery({
    queryKey: weekPlanKeys.window(projectId, from, to),
    enabled: Boolean(projectId),
    queryFn: () => fetchWeekPlan(projectId, from, to),
  });
}
