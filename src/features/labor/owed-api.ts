import { useQuery } from "@tanstack/react-query";

import { api } from "@/api/client";
import { ApiError, unwrapAs } from "@/lib/query/api-error";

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

/** One row of `by_month` of `GET /projects/<id>/labor-owed-workers` (S3-BE-11, oldest first). */
export type WagesMonthRow = {
  /** "YYYY-MM" */
  month: string;
  earned: string;
  paid: string;
  /** The workers' months still due, never netted with another month. */
  owed: string;
  /** Paid beyond what the month earned; it settles no other month. */
  overpaid: string;
};

export type OwedWorkersResponse = {
  /** "YYYY-MM-DD", the server's day. */
  as_of: string;
  workers: OwedWorker[];
  total_owed: string;
  /**
   * The site's month table (S3-BE-11), oldest first: per month earned, paid, owed and overpaid,
   * never netted. The (i) "Lương chưa trả" draws its parts from it; absent on an older server.
   */
  by_month?: WagesMonthRow[];
};

// The route is newer than the generated schema (`src/api/generated/schema.d.ts`): typed by hand
// until `npm run api:types` runs against a server that has it (one regeneration for S3-BE-1 and
// S3-BE-2 together, see dev/mobile-a.md).
const OWED_PATH = "/api/v1/projects/{project_id}/labor-owed-workers";
type UntypedGet = (
  path: string,
  init: {
    params: {
      path: Record<string, string>;
      query?: Record<string, string>;
    };
  },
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
        by_month: Array.isArray(body.by_month) ? body.by_month : undefined,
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

// ---- "Trả cả tháng" (C2, S3-BE-2): the month's preview and the one-confirmation payment ----

/** The preview of one month: `labor-owed-workers?month=YYYY-MM` lists that month's lines only. */
export function useMonthOwed(
  projectId: string,
  /** "YYYY-MM" */
  month: string,
  /**
   * Whose read: "entry" for the button that opens the sheet, or the opening's key, so that
   * every opening of the sheet reads the month afresh and never shows the button's copy.
   */
  reader: string,
  enabled = true,
) {
  return useQuery({
    queryKey: [...owedKeys.list(projectId), "month", month, reader],
    enabled: Boolean(projectId) && Boolean(month) && enabled,
    queryFn: async () => {
      const body = unwrapAs<Partial<OwedWorkersResponse>>(
        await untypedGet(OWED_PATH, {
          params: { path: { project_id: projectId }, query: { month } },
        }),
      );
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

/**
 * Cents of an API amount string ("1200.00", "1200.5", "1200"), read digit by digit, never
 * through a float; null when it is not a plain decimal with at most two places.
 */
export function centsOf(amount: string): number | null {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] === "-" ? -cents : cents;
}

/** Whole cents back to the API's amount text: 871750 → "8717.50". */
export function amountOfCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * A new RFC 4122 version 4 id for `idempotency_key`: one per opening of the sheet, the same on
 * a retry. The web build has `crypto.getRandomValues`; Hermes has no `crypto`, where
 * `Math.random` is enough: the key only has to differ between two openings on one site.
 */
export function newIdempotencyKey(): string {
  const bytes = new Uint8Array(16);
  const cryptoLike = (
    globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => void } }
  ).crypto;
  if (cryptoLike?.getRandomValues) cryptoLike.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}

export type PayMonthLine = {
  worker_id: string;
  /** The preview's `owed` string, sent back untouched. */
  amount: string;
  description?: string;
};

export type PayMonthBody = {
  /** "YYYY-MM-01" */
  service_month: string;
  /** "YYYY-MM-DD", one date for every row. */
  issue_date: string;
  /** What the user left selected; null stays null (the server never applies the default). */
  payment_method_id: string | null;
  idempotency_key: string;
  expected: PayMonthLine[];
};

export type PayMonthResult = {
  batch_id?: string;
  service_month?: string;
  count?: number;
  total?: string;
  invoices?: unknown[];
  /** 200: the same key again; nothing was written by this call. */
  replayed?: boolean;
  month_closed?: boolean;
  closed_months?: string[];
};

/** The three 409 answers of the bulk route that the sheet answers itself. */
export type PayMonthConflictCode =
  "stale_preview" | "nothing_to_pay" | "idempotency_key_reused";

/**
 * A 409 of `labor-payments/bulk`: nothing was written. `stale_preview` and `nothing_to_pay`
 * carry the fresh owed list of that month (`workers`, `total_owed`).
 */
export class PayMonthConflict extends ApiError {
  readonly conflict: PayMonthConflictCode;
  readonly workers: OwedWorker[] | null;
  readonly totalOwed: string | null;

  constructor(
    conflict: PayMonthConflictCode,
    message: string,
    workers: OwedWorker[] | null,
    totalOwed: string | null,
  ) {
    super(409, conflict, message);
    this.name = "PayMonthConflict";
    this.conflict = conflict;
    this.workers = workers;
    this.totalOwed = totalOwed;
  }
}

const BULK_PATH = "/api/v1/projects/{project_id}/labor-payments/bulk";
type UntypedPost = (
  path: string,
  init: { params: { path: Record<string, string> }; body: unknown },
) => Promise<{
  data?: unknown;
  error?: unknown;
  response: { status: number; statusText: string };
}>;
const untypedPost = (api as unknown as { POST: UntypedPost }).POST;

const CONFLICTS: readonly string[] = [
  "stale_preview",
  "nothing_to_pay",
  "idempotency_key_reused",
];

/**
 * `POST /projects/<id>/labor-payments/bulk` (S3-BE-2): one labor row per listed worker, all or
 * nothing. 201 written, 200 the same key replayed; the three 409s above become a
 * `PayMonthConflict`; any other refusal an `ApiError`; no answer at all (offline, timeout)
 * rejects with the fetch error, and the caller retries with the SAME body and key.
 */
export async function postPayMonth(
  projectId: string,
  body: PayMonthBody,
): Promise<PayMonthResult> {
  const result = await untypedPost(BULK_PATH, {
    params: { path: { project_id: projectId } },
    body,
  });
  const error = result.error as
    | {
        error?: unknown;
        message?: unknown;
        workers?: unknown;
        total_owed?: unknown;
      }
    | undefined;
  if (
    result.response.status === 409 &&
    error &&
    typeof error.error === "string" &&
    CONFLICTS.includes(error.error)
  )
    throw new PayMonthConflict(
      error.error as PayMonthConflictCode,
      typeof error.message === "string" ? error.message : error.error,
      Array.isArray(error.workers) ? (error.workers as OwedWorker[]) : null,
      typeof error.total_owed === "string" ? error.total_owed : null,
    );
  return unwrapAs<PayMonthResult>(result);
}

/** Statuses a gateway in front of the server writes: the set may have been written behind it. */
const GATEWAY_STATUSES = new Set([502, 503, 504]);

/**
 * PO Q10 (Tech Lead, 15:43Z): a failed bulk pay is known to have written nothing only when the
 * answer is Folio's own (its error body has the `error` field; `unwrap` names any other body
 * "HttpError": a gateway's page, an empty body) and its status is not 502, 503 or 504. Only then
 * may the sheet say "Không khoản nào được ghi.".
 */
export function payMonthWroteNothing(error: ApiError): boolean {
  return error.code !== "HttpError" && !GATEWAY_STATUSES.has(error.status);
}
