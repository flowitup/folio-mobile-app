// Weekly labor plan API ("Kế hoạch tuần").
//
// Reads need project:read, writes project:manage_labor. One list call spans at most 31 days.
// There is no "summary" endpoint: the week's figures are counted on the phone
// (src/lib/labor/week-plan.ts).

import { useQuery } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrapAs, unwrapVoid } from "@/lib/query/api-error";

import type {
  CreateWeekPlanItemPayload,
  UpdateWeekPlanItemPayload,
  WeekPlanItem,
  WeekPlanItemListResponse,
} from "./week-plan-types";

// The routes are newer than the generated schema (`src/api/generated/schema.d.ts`): typed by
// hand until `npm run api:types` runs against a server that has them (as labor-owed-workers).
const LIST_PATH = "/api/v1/projects/{project_id}/labor-week-plan";
const ITEM_PATH = "/api/v1/projects/{project_id}/labor-week-plan/{item_id}";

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
  "GET" | "POST" | "PATCH" | "DELETE",
  UntypedCall
>;

export const weekPlanKeys = {
  // Under ["projects", id]: a pull to refresh on the labor tab re-reads the plan too.
  all: (projectId: string) =>
    ["projects", projectId, "labor-week-plan"] as const,
  /** One read: the items dated `from`..`to` (YYYY-MM-DD, both included). */
  window: (projectId: string, from: string, to: string) =>
    ["projects", projectId, "labor-week-plan", from, to] as const,
};

/** The plan items dated `from`..`to` (YYYY-MM-DD, both included). */
export async function fetchWeekPlanItems(
  projectId: string,
  from: string,
  to: string,
): Promise<WeekPlanItem[]> {
  const body = unwrapAs<Partial<WeekPlanItemListResponse>>(
    await untyped.GET(LIST_PATH, {
      params: { path: { project_id: projectId }, query: { from, to } },
    }),
  );
  // A plan is never built from a default: an answer without the list is an error ("Thử lại"),
  // not an empty week.
  if (!Array.isArray(body.items))
    throw new Error("labor-week-plan: answer without items");
  return body.items;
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

/** The items of one read window (see `fetchWindow`): the week shown and the weeks around it. */
export function useWeekPlanItems(projectId: string, from: string, to: string) {
  return useQuery({
    queryKey: weekPlanKeys.window(projectId, from, to),
    enabled: Boolean(projectId),
    queryFn: () => fetchWeekPlanItems(projectId, from, to),
  });
}
