import { useQuery } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrapAs } from "@/lib/query/api-error";

/**
 * Who is still owed on a site (S3-BE-1, `GET /projects/<id>/labor-owed-workers`). The server
 * applies the owner's month-by-month rule once (T-02): per worker and real service month,
 * `remaining = earned − paid`; owed is the sum of the months above 0; an overpaid month is
 * reported apart and never nets; a payment with no service month settles nothing. Amounts are
 * strings with two decimals, as elsewhere in the API.
 */
export type OwedMonth = {
  /** "YYYY-MM" */
  month: string;
  earned: string;
  paid: string;
  remaining: string;
};

export type OwedWorker = {
  worker_id: string;
  name: string;
  is_active: boolean;
  owed: string;
  overpaid: string;
  unassigned_paid: string;
  months: OwedMonth[];
};

export type OwedWorkersResponse = {
  /** "YYYY-MM-DD", the server's day. */
  as_of: string;
  workers: OwedWorker[];
  total_owed: string;
};

// The route is newer than the generated schema (`src/api/generated/schema.d.ts`): typed by hand
// until `npm run api:types` runs against a server that has it (one regeneration for S3-BE-1 and
// S3-BE-2 together, see dev/mobile-a.md).
const OWED_PATH = "/api/v1/projects/{project_id}/labor-owed-workers";
type UntypedGet = (
  path: string,
  init: { params: { path: Record<string, string> } },
) => Promise<{
  data?: unknown;
  error?: unknown;
  response: { status: number; statusText: string };
}>;
const untypedGet = (api as unknown as { GET: UntypedGet }).GET;

export const owedKeys = {
  // Under ["projects", id]: every payment, attendance or worker change already invalidates
  // `projectKeys.all`, so the list refreshes after a pay or an unpay without its own wiring.
  list: (projectId: string) =>
    ["projects", projectId, "labor-owed-workers"] as const,
};

/** The workers of one site still owed, largest first; no paging (60 workers is small). */
export function useOwedWorkers(projectId: string, enabled = true) {
  return useQuery({
    queryKey: owedKeys.list(projectId),
    enabled: Boolean(projectId) && enabled,
    queryFn: async () => {
      const body = unwrapAs<Partial<OwedWorkersResponse>>(
        await untypedGet(OWED_PATH, {
          params: { path: { project_id: projectId } },
        }),
      );
      // A figure is never built from a default: an answer without the list or its total is
      // an error ("Thử lại"), not "nobody is owed".
      if (!Array.isArray(body.workers) || typeof body.total_owed !== "string")
        throw new Error(
          "labor-owed-workers: answer without workers or total_owed",
        );
      return {
        as_of: body.as_of ?? "",
        workers: body.workers,
        total_owed: body.total_owed,
      } satisfies OwedWorkersResponse;
    },
  });
}

/** API amount ("1200.00") → euros as a number; anything unreadable counts as 0. */
export function owedAmount(value: string | number | null | undefined): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/** The months of one worker still owed (remaining above 0), newest first. */
export function unpaidMonths(worker: OwedWorker): string[] {
  return worker.months
    .filter((m) => owedAmount(m.remaining) > 0)
    .map((m) => m.month)
    .sort((a, b) => b.localeCompare(a));
}

/** po.md §4: amount, largest first; equal amounts by name A-Z. Owed 0 never listed. */
export function sortOwed(workers: OwedWorker[]): OwedWorker[] {
  return workers
    .filter((w) => owedAmount(w.owed) > 0)
    .sort(
      (a, b) =>
        owedAmount(b.owed) - owedAmount(a.owed) ||
        a.name.localeCompare(b.name, "vi"),
    );
}
