import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { api } from "@/api/client";
import { activeLocale } from "@/i18n";
import { invoiceKeys } from "@/features/invoices/invoices-api";
import { projectKeys } from "@/features/projects/projects-api";
import { rosterKeys } from "@/features/labor/roster-api";
import { openFile } from "@/lib/files/open-file";
import { unwrapAs, unwrapVoid } from "@/lib/query/api-error";
import { isInvalidLaborRoleError } from "@/lib/query/api-error-message";
import { useApiMutation } from "@/lib/query/use-api-mutation";

import type {
  BulkLogPayload,
  BulkLogResponse,
  ConflictsResponse,
  CreateLaborActivityPayload,
  CreateRateChangePayload,
  CreateWorkerPayload,
  LaborActivity,
  LaborDayDescription,
  LaborEntry,
  LaborExportFormat,
  LaborMonthClosure,
  LaborMonthlySummaryResponse,
  LaborSummaryResponse,
  LogAttendancePayload,
  SelfEditInput,
  SelfLogInput,
  UpdateAttendancePayload,
  UpdateWorkerPayload,
  Worker,
  WorkerRateChange,
} from "./labor-types";

export type LaborRole = {
  id: string;
  name: string;
  color: string;
  created_at?: string;
  /** Set on the two backend-seeded roles (`tho_chinh`/`tho_phu`); null/absent on a custom one. */
  slug?: string | null;
};

/** Bell query key (owned by the notifications feature); mutations that change pending entries refresh it. */
const NOTIFICATIONS_KEY = ["notifications"] as const;

export const laborKeys = {
  workers: (p: string) => ["projects", p, "workers"] as const,
  roles: ["labor", "roles"] as const,
  rateChanges: (p: string, w: string) =>
    ["projects", p, "workers", w, "rate-changes"] as const,
  entries: (p: string, from?: string, to?: string) =>
    ["projects", p, "labor-entries", from ?? "", to ?? ""] as const,
  entriesAll: (p: string) => ["projects", p, "labor-entries"] as const,
  activities: (p: string) => ["projects", p, "labor-activities"] as const,
  dayDescriptions: (p: string) =>
    ["projects", p, "labor-day-descriptions"] as const,
  summary: (p: string, from?: string, to?: string) =>
    ["projects", p, "labor-summary", from ?? "", to ?? ""] as const,
  summaryAll: (p: string) => ["projects", p, "labor-summary"] as const,
  monthly: (p: string) => ["projects", p, "labor-monthly-summary"] as const,
  closures: (p: string) => ["projects", p, "labor-month-closures"] as const,
};

/**
 * Everything a labor mutation can change: entries, summaries, project totals, labor payments.
 * The totals (Home's unpaid-labor tile) live on the projects list, hence `projectKeys.all`.
 */
function laborInvalidations(projectId: string) {
  return [
    laborKeys.entriesAll(projectId),
    laborKeys.summaryAll(projectId),
    laborKeys.monthly(projectId),
    invoiceKeys.laborPayments(projectId),
    projectKeys.all,
  ];
}

/**
 * What a worker's own attendance write changes: their month, the summaries, and the day roster
 * (a self-logged day shows as `pending` on the roster right away, not only after a refocus).
 */
function ownAttendanceInvalidations(projectId: string) {
  return [
    laborKeys.entriesAll(projectId),
    laborKeys.summaryAll(projectId),
    laborKeys.monthly(projectId),
    rosterKeys.all(projectId),
  ];
}

// ---- workers ----------------------------------------------------------------

/** `enabled` lets a caller that only sometimes needs the roster skip the request. */
/**
 * Active workers by default (what logging pickers offer). Screens that show pay pass
 * `includeInactive`: a deactivated worker can still be owed wages, and the roster needs
 * them to offer "Reactivate". Its own key under the workers key, so the same
 * invalidations refresh both lists.
 */
export function useWorkers(
  projectId: string,
  enabled = true,
  includeInactive = false,
) {
  return useQuery({
    queryKey: includeInactive
      ? ([...laborKeys.workers(projectId), "all"] as const)
      : laborKeys.workers(projectId),
    enabled: Boolean(projectId) && enabled,
    queryFn: async () =>
      unwrapAs<{ workers?: Worker[] }>(
        await api.GET("/api/v1/projects/{project_id}/workers", {
          params: {
            path: { project_id: projectId },
            ...(includeInactive
              ? { query: { include_inactive: "true" } as never }
              : {}),
          },
        }),
      ).workers ?? [],
  });
}

/**
 * Roles are company-scoped: always the list of `companyId` (the project's company in the worker
 * form, the company picked in Settings). Nothing is fetched until it is known, so another
 * company's list (whose ids a worker save refuses with "Labor role not found") never shows
 * while the project loads. One key per company under `laborKeys.roles`, and the app's default
 * 30 s staleness, so a role created or deleted elsewhere shows up when the form reopens.
 */
export function useLaborRoles(companyId: string | null | undefined) {
  return useQuery({
    queryKey: [...laborKeys.roles, companyId ?? ""] as const,
    enabled: Boolean(companyId),
    queryFn: async () => {
      const data = unwrapAs<{ roles?: LaborRole[]; palette?: string[] }>(
        await api.GET("/api/v1/labor/roles", {
          params: { query: { company_id: companyId } },
        } as never),
      );
      return { roles: data.roles ?? [], palette: data.palette ?? [] };
    },
  });
}

/** A role refused on a worker save is stale: refetch every company's role list. */
function useRefreshRolesOnRoleError() {
  const queryClient = useQueryClient();
  return (error: unknown) => {
    if (isInvalidLaborRoleError(error))
      void queryClient.invalidateQueries({ queryKey: laborKeys.roles });
  };
}

export function useCreateWorker(projectId: string) {
  const { t } = useTranslation();
  const onRoleError = useRefreshRolesOnRoleError();
  return useApiMutation<CreateWorkerPayload, Worker>({
    onError: onRoleError,
    mutationFn: async (body) =>
      unwrapAs<Worker>(
        await api.POST("/api/v1/projects/{project_id}/workers", {
          params: { path: { project_id: projectId } },
          body: body as never,
        }),
      ),
    invalidates: [laborKeys.workers(projectId)],
    successMessage: t("labor.workers.created"),
  });
}

export function useUpdateWorker(projectId: string) {
  const { t } = useTranslation();
  const onRoleError = useRefreshRolesOnRoleError();
  return useApiMutation<{ workerId: string } & UpdateWorkerPayload, Worker>({
    onError: onRoleError,
    mutationFn: async ({ workerId, ...body }) =>
      unwrapAs<Worker>(
        await api.PUT("/api/v1/projects/{project_id}/workers/{worker_id}", {
          params: { path: { project_id: projectId, worker_id: workerId } },
          body: body as never,
        }),
      ),
    invalidates: [
      laborKeys.workers(projectId),
      laborKeys.entriesAll(projectId),
    ],
    successMessage: t("common.saved"),
  });
}

export function useDeleteWorker(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ workerId: string }>({
    mutationFn: async ({ workerId }) =>
      unwrapVoid(
        await api.DELETE("/api/v1/projects/{project_id}/workers/{worker_id}", {
          params: { path: { project_id: projectId, worker_id: workerId } },
        }),
      ),
    invalidates: [
      laborKeys.workers(projectId),
      ...laborInvalidations(projectId),
    ],
    successMessage: t("labor.workers.deleted"),
  });
}

export function useRateChanges(projectId: string, workerId: string | null) {
  return useQuery({
    queryKey: laborKeys.rateChanges(projectId, workerId ?? ""),
    enabled: Boolean(workerId),
    queryFn: async () =>
      unwrapAs<{ rate_changes?: WorkerRateChange[] }>(
        await api.GET(
          "/api/v1/projects/{project_id}/workers/{worker_id}/rate-changes",
          {
            params: { path: { project_id: projectId, worker_id: workerId! } },
          },
        ),
      ).rate_changes ?? [],
  });
}

export function useCreateRateChange(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<
    { workerId: string } & CreateRateChangePayload,
    WorkerRateChange
  >({
    mutationFn: async ({ workerId, ...body }) =>
      unwrapAs<WorkerRateChange>(
        await api.POST(
          "/api/v1/projects/{project_id}/workers/{worker_id}/rate-changes",
          {
            params: { path: { project_id: projectId, worker_id: workerId } },
            body: body as never,
          },
        ),
      ),
    invalidates: [
      laborKeys.workers(projectId),
      ...laborInvalidations(projectId),
    ],
    onSuccess: () => undefined,
    successMessage: t("common.saved"),
  });
}

export function useDeleteRateChange(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ workerId: string; rateChangeId: string }>({
    mutationFn: async ({ workerId, rateChangeId }) =>
      unwrapVoid(
        await api.DELETE(
          "/api/v1/projects/{project_id}/workers/{worker_id}/rate-changes/{rc_id}",
          {
            params: {
              path: {
                project_id: projectId,
                worker_id: workerId,
                rc_id: rateChangeId,
              },
            },
          },
        ),
      ),
    invalidates: [
      laborKeys.workers(projectId),
      ...laborInvalidations(projectId),
    ],
    successMessage: t("labor.rates.deleted"),
  });
}

// ---- entries ---------------------------------------------------------------

export function useLaborEntries(
  projectId: string,
  from?: string,
  to?: string,
  /** Callers that only need the range once a selection exists (rate-change impact) pass false to hold the fetch. */
  enabled = true,
) {
  return useQuery({
    queryKey: laborKeys.entries(projectId, from, to),
    enabled: Boolean(projectId) && enabled,
    queryFn: async () =>
      unwrapAs<{ entries?: LaborEntry[] }>(
        await api.GET("/api/v1/projects/{project_id}/labor-entries", {
          params: {
            path: { project_id: projectId },
            query: { from, to } as never,
          },
        }),
      ).entries ?? [],
  });
}

export function useLogAttendance(projectId: string) {
  return useApiMutation<LogAttendancePayload, LaborEntry>({
    mutationFn: async (body) =>
      unwrapAs<LaborEntry>(
        await api.POST("/api/v1/projects/{project_id}/labor-entries", {
          params: { path: { project_id: projectId } },
          // Cross-site double-booking check: on for this app (the server keeps it opt-in
          // for older ones). Its 409 reads "already logged on another project that day".
          body: { check_conflicts: true, ...body } as never,
        }),
      ),
    invalidates: laborInvalidations(projectId),
  });
}

/** Bulk log; a 409 with `conflicts` in the body is surfaced to the caller through `onError`. */
/** Worker mode: log my own attendance for a day (pending until a manager validates). */
export function useSelfLogAttendance(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<SelfLogInput, LaborEntry>({
    mutationFn: async (body) =>
      unwrapAs<LaborEntry>(
        await api.POST("/api/v1/projects/{project_id}/labor-entries/self", {
          params: { path: { project_id: projectId } },
          body: { supplement_hours: 0, note: null, ...body },
        }),
      ),
    invalidates: ownAttendanceInvalidations(projectId),
    successMessage: t("worker.logged"),
    haptic: "success",
  });
}

/**
 * Worker mode: correct one of my own days. A pending day is updated in place; a validated
 * day becomes a change request the managers settle from their bell.
 */
export function useEditOwnAttendance(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ entryId: string } & SelfEditInput, LaborEntry>({
    mutationFn: async ({ entryId, ...body }) =>
      unwrapAs<LaborEntry>(
        await api.PUT(
          "/api/v1/projects/{project_id}/labor-entries/{entry_id}/self",
          {
            params: { path: { project_id: projectId, entry_id: entryId } },
            body: { supplement_hours: 0, note: null, ...body },
          },
        ),
      ),
    invalidates: ownAttendanceInvalidations(projectId),
    successMessage: t("worker.editSent"),
    haptic: "success",
  });
}

/** Manager: apply (approve) or drop a worker's change request on a validated day. */
export function useDecideAttendanceChange() {
  return useApiMutation<
    { projectId: string; entryId: string; approve: boolean },
    LaborEntry
  >({
    mutationFn: async ({ projectId, entryId, approve }) =>
      unwrapAs<LaborEntry>(
        await api.POST(
          approve
            ? "/api/v1/projects/{project_id}/labor-entries/{entry_id}/change/validate"
            : "/api/v1/projects/{project_id}/labor-entries/{entry_id}/change/reject",
          { params: { path: { project_id: projectId, entry_id: entryId } } },
        ),
      ),
    invalidates: [["projects"], NOTIFICATIONS_KEY],
  });
}

/** Manager: accept a pending entry — it then counts in summaries and pay. */
export function useValidateAttendance() {
  return useApiMutation<{ projectId: string; entryId: string }, LaborEntry>({
    mutationFn: async ({ projectId, entryId }) =>
      unwrapAs<LaborEntry>(
        await api.POST(
          "/api/v1/projects/{project_id}/labor-entries/{entry_id}/validate",
          { params: { path: { project_id: projectId, entry_id: entryId } } },
        ),
      ),
    invalidates: [["projects"], NOTIFICATIONS_KEY],
  });
}

/** Manager: reject a pending entry — the row is deleted so the worker can log again. */
export function useRejectAttendance() {
  return useApiMutation<{ projectId: string; entryId: string }, void>({
    mutationFn: async ({ projectId, entryId }) =>
      unwrapVoid(
        await api.POST(
          "/api/v1/projects/{project_id}/labor-entries/{entry_id}/reject",
          { params: { path: { project_id: projectId, entry_id: entryId } } },
        ),
      ),
    invalidates: [["projects"], NOTIFICATIONS_KEY],
  });
}

export function useBulkLog(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<BulkLogPayload, BulkLogResponse>({
    mutationFn: async (body) =>
      unwrapAs<BulkLogResponse>(
        await api.POST("/api/v1/projects/{project_id}/labor-entries/bulk", {
          params: { path: { project_id: projectId } },
          body: body as never,
        }),
      ),
    invalidates: laborInvalidations(projectId),
    successMessage: t("labor.log.saved"),
    haptic: "success",
  });
}

export function useUpdateAttendance(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<
    { entryId: string } & UpdateAttendancePayload,
    LaborEntry
  >({
    mutationFn: async ({ entryId, ...body }) =>
      unwrapAs<LaborEntry>(
        await api.PUT(
          "/api/v1/projects/{project_id}/labor-entries/{entry_id}",
          {
            params: { path: { project_id: projectId, entry_id: entryId } },
            body: body as never,
          },
        ),
      ),
    invalidates: laborInvalidations(projectId),
    successMessage: t("common.saved"),
    haptic: "success",
  });
}

export function useDeleteAttendance(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ entryId: string }>({
    mutationFn: async ({ entryId }) =>
      unwrapVoid(
        await api.DELETE(
          "/api/v1/projects/{project_id}/labor-entries/{entry_id}",
          {
            params: { path: { project_id: projectId, entry_id: entryId } },
          },
        ),
      ),
    invalidates: laborInvalidations(projectId),
    successMessage: t("labor.log.entryDeleted"),
  });
}

export async function fetchConflicts(
  projectId: string,
  date: string,
  personIds: string[],
): Promise<ConflictsResponse> {
  return unwrapAs<ConflictsResponse>(
    await api.GET("/api/v1/projects/{project_id}/labor-entries/conflicts", {
      params: {
        path: { project_id: projectId },
        query: { date, person_ids: personIds.join(",") || undefined } as never,
      },
    }),
  );
}

// ---- activities & day descriptions -----------------------------------------

export function useActivities(projectId: string) {
  return useQuery({
    queryKey: laborKeys.activities(projectId),
    enabled: Boolean(projectId),
    queryFn: async () =>
      unwrapAs<{ activities?: LaborActivity[] }>(
        await api.GET("/api/v1/projects/{project_id}/labor-activities", {
          params: { path: { project_id: projectId } },
        }),
      ).activities ?? [],
  });
}

export function useCreateActivity(projectId: string) {
  return useApiMutation<CreateLaborActivityPayload, LaborActivity>({
    mutationFn: async (body) =>
      unwrapAs<LaborActivity>(
        await api.POST("/api/v1/projects/{project_id}/labor-activities", {
          params: { path: { project_id: projectId } },
          body,
        }),
      ),
    invalidates: [laborKeys.activities(projectId)],
  });
}

export function useUpdateActivity(projectId: string) {
  return useApiMutation<{ activityId: string; title: string }, LaborActivity>({
    mutationFn: async ({ activityId, title }) =>
      unwrapAs<LaborActivity>(
        await api.PUT(
          "/api/v1/projects/{project_id}/labor-activities/{activity_id}",
          {
            params: {
              path: { project_id: projectId, activity_id: activityId },
            },
            body: { title },
          },
        ),
      ),
    invalidates: [laborKeys.activities(projectId)],
  });
}

export function useDeleteActivity(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ activityId: string }>({
    mutationFn: async ({ activityId }) =>
      unwrapVoid(
        await api.DELETE(
          "/api/v1/projects/{project_id}/labor-activities/{activity_id}",
          {
            params: {
              path: { project_id: projectId, activity_id: activityId },
            },
          },
        ),
      ),
    invalidates: [laborKeys.activities(projectId)],
    successMessage: t("labor.activities.deleted"),
  });
}

export function useDayDescriptions(projectId: string) {
  return useQuery({
    queryKey: laborKeys.dayDescriptions(projectId),
    enabled: Boolean(projectId),
    queryFn: async () =>
      unwrapAs<{ day_descriptions?: LaborDayDescription[] }>(
        await api.GET("/api/v1/projects/{project_id}/labor-day-descriptions", {
          params: { path: { project_id: projectId } },
        }),
      ).day_descriptions ?? [],
  });
}

/** Empty description deletes the day's note (same PUT, backend semantics). */
export function useSetDayDescription(projectId: string) {
  return useApiMutation<{ date: string; description: string }>({
    mutationFn: async (body) =>
      unwrapAs<unknown>(
        await api.PUT("/api/v1/projects/{project_id}/labor-day-descriptions", {
          params: { path: { project_id: projectId } },
          body,
        }),
      ),
    invalidates: [laborKeys.dayDescriptions(projectId)],
  });
}

// ---- closed months ("Chốt tháng", QĐ-10) ------------------------------------------

/**
 * The month-closure endpoints are newer than the generated schema snapshot, so they go through
 * the same client (auth, refresh, errors) without its path typing; callers assert the shape.
 */
type UntypedResult = {
  data?: unknown;
  error?: unknown;
  response: Response;
};
type UntypedInit = {
  params: { path: Record<string, string> };
  body?: unknown;
};
const untypedApi = api as unknown as {
  GET: (path: string, init: UntypedInit) => Promise<UntypedResult>;
  POST: (path: string, init: UntypedInit) => Promise<UntypedResult>;
  DELETE: (path: string, init: UntypedInit) => Promise<UntypedResult>;
};
const CLOSURES_PATH = "/api/v1/projects/{project_id}/labor-month-closures";

/**
 * The project's closed months, newest first. `enabled`: the caller sees the whole project's
 * labor (manage_labor or view_pay); anyone else gets 403, and nothing counts as closed.
 */
export function useLaborMonthClosures(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: laborKeys.closures(projectId),
    enabled: Boolean(projectId) && enabled,
    queryFn: async () =>
      unwrapAs<{ closures?: LaborMonthClosure[] }>(
        await untypedApi.GET(CLOSURES_PATH, {
          params: { path: { project_id: projectId } },
        }),
      ).closures ?? [],
  });
}

/** Close `month` (`YYYY-MM`). Locks nothing: later changes still save and are recorded. */
export function useCloseLaborMonth(projectId: string) {
  return useApiMutation<{ month: string }, LaborMonthClosure>({
    mutationFn: async ({ month }) =>
      unwrapAs<LaborMonthClosure>(
        await untypedApi.POST(CLOSURES_PATH, {
          params: { path: { project_id: projectId } },
          body: { month },
        }),
      ),
    invalidates: [laborKeys.closures(projectId)],
  });
}

/** Undo a close: the month is open again and its list of later changes is dropped. */
export function useReopenLaborMonth(projectId: string) {
  return useApiMutation<{ month: string }>({
    mutationFn: async ({ month }) =>
      unwrapVoid(
        await untypedApi.DELETE(`${CLOSURES_PATH}/{month}`, {
          params: { path: { project_id: projectId, month } },
        }),
      ),
    invalidates: [laborKeys.closures(projectId)],
  });
}

// ---- summaries & exports -------------------------------------------------------

export function useLaborSummary(projectId: string, from?: string, to?: string) {
  return useQuery({
    queryKey: laborKeys.summary(projectId, from, to),
    enabled: Boolean(projectId),
    queryFn: async () =>
      unwrapAs<LaborSummaryResponse>(
        await api.GET("/api/v1/projects/{project_id}/labor-summary", {
          params: {
            path: { project_id: projectId },
            query: { from, to } as never,
          },
        }),
      ),
  });
}

export function useLaborMonthlySummary(projectId: string) {
  return useQuery({
    queryKey: laborKeys.monthly(projectId),
    enabled: Boolean(projectId),
    queryFn: async () =>
      unwrapAs<LaborMonthlySummaryResponse>(
        await api.GET("/api/v1/projects/{project_id}/labor-monthly-summary", {
          params: { path: { project_id: projectId } },
        }),
      ),
  });
}

export function exportLabor(
  projectId: string,
  format: LaborExportFormat,
  from: string,
  to: string,
  workerId?: string | null,
) {
  // The file's headings, labels and numbers follow the app's language, not the backend default.
  const query = new URLSearchParams({
    from,
    to,
    format,
    locale: activeLocale(),
  }).toString();
  const path = workerId
    ? `/api/v1/projects/${encodeURIComponent(projectId)}/workers/${encodeURIComponent(workerId)}/labor-export?${query}`
    : `/api/v1/projects/${encodeURIComponent(projectId)}/labor-export?${query}`;
  // The server names the file with the project, worker and range, in the app's language.
  return openFile(path, `labor-${from}-${to}.${format}`, undefined, {
    preferServerName: true,
  });
}

// ---- labor roles management (settings) --------------------------------------------------------

/** Creates the role in `companyId` (the API needs it: no silent fallback to the primary). */
export function useCreateLaborRole(companyId: string | null | undefined) {
  const { t } = useTranslation();
  return useApiMutation<{ name: string; color: string }, LaborRole>({
    mutationFn: async (body) =>
      unwrapAs<LaborRole>(
        await api.POST("/api/v1/labor/roles", {
          params: { query: { company_id: companyId ?? "" } },
          body: body as never,
        } as never),
      ),
    invalidates: [laborKeys.roles],
    successMessage: t("laborRoles.created"),
  });
}

export function useUpdateLaborRole() {
  const { t } = useTranslation();
  return useApiMutation<
    { roleId: string; name?: string; color?: string },
    LaborRole
  >({
    mutationFn: async ({ roleId, ...body }) =>
      unwrapAs<LaborRole>(
        await api.PATCH("/api/v1/labor/roles/{role_id}", {
          params: { path: { role_id: roleId } },
          body: body as never,
        }),
      ),
    invalidates: [laborKeys.roles],
    successMessage: t("common.saved"),
  });
}

export function useDeleteLaborRole() {
  const { t } = useTranslation();
  return useApiMutation<{ roleId: string }>({
    mutationFn: async ({ roleId }) =>
      unwrapVoid(
        await api.DELETE("/api/v1/labor/roles/{role_id}", {
          params: { path: { role_id: roleId } },
        }),
      ),
    invalidates: [laborKeys.roles],
    successMessage: t("laborRoles.deleted"),
  });
}
