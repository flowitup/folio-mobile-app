import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { api } from "@/api/client";
import { projectKeys } from "@/features/projects/projects-api";
import { activeLocale } from "@/i18n";
import { openFile } from "@/lib/files/open-file";
import type { PickedFile } from "@/lib/files/pick";
import { uploadMultipart } from "@/lib/files/upload";
import { unwrapAs, unwrapVoid } from "@/lib/query/api-error";
import { useApiMutation } from "@/lib/query/use-api-mutation";

import type { components } from "@/api/generated/schema";
import type {
  CreateInvoicePayload,
  Invoice,
  InvoiceAttachment,
  InvoiceExportFormat,
  InvoiceType,
  RefundableStatus,
  RefundedBy,
  UpdateInvoicePayload,
} from "./invoice-types";

/** List envelope (invoices/invoice_routes.py) — the purse totals feed the summary header. */
export type InvoiceListResponse = {
  invoices: Invoice[];
  total: number;
  company_name?: string | null;
  company_spent_total?: number;
  personal_spent_total?: number;
  funds_released_total?: number;
  funds_released_company_total?: number;
  funds_released_personal_total?: number;
  /**
   * Company money handed to a person (released_funds rows flagged is_cash_advance).
   * Kept out of the funds_released_* totals by the backend; the company purse adds
   * it to its spend, as on the web. Absent on older backends.
   */
  company_cash_advanced_total?: number;
  /**
   * Spend by purse and, inside each purse, by type: totals and counts. Read as received by
   * `pursesFromAnswer` (the home (i) sheet) and `pursesByTypeFromAnswer` (Chi phí › Biểu đồ).
   * Absent on older backends.
   */
  spent_by_purse_and_type?: unknown;
} & BankCreditMeta;

/**
 * Bank credit, rule A (po.md §14): the list meta of the S3-BE-6 contract, beside
 * funds_released_total. All 0 for a caller without `project:view_budget`; absent on older
 * backends. "Chưa giải ngân" = budget − bank_credit_drawn_total: the server applies the rule,
 * the phone never rebuilds it from rows.
 */
export type BankCreditMeta = {
  bank_credit_drawn_total?: number;
  bank_credit_drawn_count?: number;
  bank_credit_manual_total?: number;
  bank_credit_manual_count?: number;
  bank_credit_bank_refund_total?: number;
  bank_credit_bank_refund_count?: number;
  /** Every client payment, ticked or not ("Khách đã trả"). */
  bank_credit_client_payments_total?: number;
  bank_credit_client_payments_count?: number;
  /** The ticked ones ("ngân hàng đã hoàn cho khách"). */
  bank_credit_client_payments_refunded_total?: number;
  bank_credit_client_payments_refunded_count?: number;
  /** Manual "Giải ngân" rows not flagged: the drawn part of bank_credit_manual_* (S3-BE-10). */
  bank_credit_manual_drawn_total?: number;
  bank_credit_manual_drawn_count?: number;
  /** Manual "Giải ngân" rows flagged "Không phải tiền NH": not deducted (S3-BE-10). */
  bank_credit_manual_not_bank_total?: number;
  bank_credit_manual_not_bank_count?: number;
};

export type InvoiceListFilters = {
  type?: InvoiceType;
  tagId?: string | null;
  serviceMonth?: string | null;
  workerId?: string | null;
};

export type PaymentMethod = {
  id: string;
  label: string;
  is_active: boolean;
  /** Seeded with the company. The API refuses to delete one (409 builtin_protected). */
  is_builtin?: boolean;
  is_company_payment?: boolean;
  is_personal_payment?: boolean;
};

export type Worker = components["schemas"]["WorkerResponse"];
export type LaborPaymentsSummary =
  components["schemas"]["LaborPaymentsSummarySchema"];

export const invoiceKeys = {
  list: (projectId: string, filters: InvoiceListFilters = {}) =>
    [
      "projects",
      projectId,
      "invoices",
      filters.type ?? "all",
      filters.tagId ?? "",
      filters.serviceMonth ?? "",
      filters.workerId ?? "",
    ] as const,
  all: (projectId: string) => ["projects", projectId, "invoices"] as const,
  detail: (projectId: string, invoiceId: string) =>
    ["projects", projectId, "invoice", invoiceId] as const,
  attachments: (projectId: string, invoiceId: string) =>
    ["projects", projectId, "invoice", invoiceId, "attachments"] as const,
  laborPayments: (projectId: string) =>
    ["projects", projectId, "labor-payments-summary"] as const,
  paymentMethods: (companyId: string) =>
    ["companies", companyId, "payment-methods"] as const,
  workers: (projectId: string) => ["projects", projectId, "workers"] as const,
};

export function useInvoices(
  projectId: string,
  filters: InvoiceListFilters = {},
) {
  return useQuery({
    queryKey: invoiceKeys.list(projectId, filters),
    enabled: Boolean(projectId),
    queryFn: async () =>
      unwrapAs<InvoiceListResponse>(
        await api.GET("/api/v1/projects/{project_id}/invoices", {
          params: {
            path: { project_id: projectId },
            query: {
              type: filters.type,
              tag_id: filters.tagId ?? undefined,
              service_month: filters.serviceMonth ?? undefined,
              worker_id: filters.workerId ?? undefined,
            } as never,
          },
        }),
      ),
  });
}

export function useInvoice(projectId: string, invoiceId: string | undefined) {
  return useQuery({
    queryKey: invoiceKeys.detail(projectId, invoiceId ?? ""),
    enabled: Boolean(invoiceId),
    queryFn: async () =>
      unwrapAs<Invoice>(
        await api.GET("/api/v1/projects/{project_id}/invoices/{invoice_id}", {
          params: { path: { project_id: projectId, invoice_id: invoiceId! } },
        }),
      ),
  });
}

// Money writes invalidate `projectKeys.all` (["projects"]), not just ["projects", id]: the
// project's totals (Home's unpaid-labor tile, the switcher's remaining budget) come from the
// projects LIST, which the per-project prefix does not reach. It covers the project's own
// queries too.
/** `silent`: no "Invoice created." toast, for flows that speak of a payment and toast it themselves. */
export function useCreateInvoice(
  projectId: string,
  { silent = false }: { silent?: boolean } = {},
) {
  const { t } = useTranslation();
  return useApiMutation<CreateInvoicePayload, Invoice>({
    mutationFn: async (body) =>
      unwrapAs<Invoice>(
        await api.POST("/api/v1/projects/{project_id}/invoices", {
          params: { path: { project_id: projectId } },
          body: body as never,
        }),
      ),
    invalidates: [invoiceKeys.all(projectId), projectKeys.all],
    successMessage: silent ? undefined : t("invoices.created"),
    // Offline, fail now with the network message; the form keeps what was typed (P-12).
    networkMode: "always",
  });
}

export function useUpdateInvoice(projectId: string, invoiceId: string) {
  const { t } = useTranslation();
  return useApiMutation<UpdateInvoicePayload, Invoice>({
    mutationFn: async (body) =>
      unwrapAs<Invoice>(
        await api.PUT("/api/v1/projects/{project_id}/invoices/{invoice_id}", {
          params: { path: { project_id: projectId, invoice_id: invoiceId } },
          body: body as never,
        }),
      ),
    invalidates: [
      invoiceKeys.all(projectId),
      invoiceKeys.detail(projectId, invoiceId),
      projectKeys.all,
    ],
    successMessage: t("common.saved"),
    networkMode: "always",
  });
}

/** Assigns a worker to a labor invoice (payments tab quick-assign). */
export function useAssignInvoiceWorker(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ invoiceId: string; workerId: string }, Invoice>({
    mutationFn: async ({ invoiceId, workerId }) =>
      unwrapAs<Invoice>(
        await api.PUT("/api/v1/projects/{project_id}/invoices/{invoice_id}", {
          params: { path: { project_id: projectId, invoice_id: invoiceId } },
          body: { worker_id: workerId } as never,
        }),
      ),
    invalidates: [
      invoiceKeys.all(projectId),
      invoiceKeys.laborPayments(projectId),
      projectKeys.all,
    ],
    successMessage: t("common.saved"),
  });
}

export function useDeleteInvoice(
  projectId: string,
  { silent = false }: { silent?: boolean } = {},
) {
  const { t } = useTranslation();
  return useApiMutation<{ invoiceId: string }>({
    mutationFn: async ({ invoiceId }) =>
      unwrapVoid(
        await api.DELETE(
          "/api/v1/projects/{project_id}/invoices/{invoice_id}",
          {
            params: { path: { project_id: projectId, invoice_id: invoiceId } },
          },
        ),
      ),
    invalidates: [invoiceKeys.all(projectId), projectKeys.all],
    successMessage: silent ? undefined : t("invoices.deleted"),
  });
}

/** Materials & services refund workflow (transfer to company payment / mark refunded). */
export function useSetRefundableStatus(projectId: string) {
  const { t } = useTranslation();
  return useApiMutation<{
    invoiceId: string;
    status: RefundableStatus | null;
    refundedBy?: RefundedBy | null;
  }>({
    mutationFn: async ({ invoiceId, status, refundedBy }) =>
      unwrapAs<Invoice>(
        await api.PATCH("/api/v1/billing/materials-expenses/{invoice_id}", {
          params: { path: { invoice_id: invoiceId } },
          body: {
            refundable_status: status,
            refunded_by: refundedBy ?? undefined,
          } as never,
        }),
      ),
    invalidates: [invoiceKeys.all(projectId), projectKeys.all],
    successMessage: t("invoices.refundStatusUpdated"),
  });
}

// The tick route is newer than the generated schema (S3-BE-6): typed by hand until
// `npm run api:types` runs against a server that has it.
type UntypedInit = {
  params?: { path?: Record<string, string> };
  body?: unknown;
};
type UntypedResult = {
  data?: unknown;
  error?: unknown;
  response: { status: number; statusText: string };
};
const untypedApi = api as unknown as {
  PATCH: (path: string, init: UntypedInit) => Promise<UntypedResult>;
};
const BANK_REFUNDED_CLIENT_PATH =
  "/api/v1/projects/{project_id}/invoices/{invoice_id}/bank-refunded-client";

/**
 * Tick or untick "Ngân hàng đã hoàn cho khách" on a client payment (S3-BE-6, po.md §14). No
 * optimistic update: the switch keeps the server's state until the answer, then the invoice and
 * the list meta refetch (every other query too), so the home hero moves without a reload. The
 * row says its own error and offline state, so a failure raises no toast here.
 */
export function useSetBankRefundedClient(projectId: string, invoiceId: string) {
  return useApiMutation<{ refunded: boolean }, Invoice>({
    mutationFn: async ({ refunded }) =>
      unwrapAs<Invoice>(
        await untypedApi.PATCH(BANK_REFUNDED_CLIENT_PATH, {
          params: { path: { project_id: projectId, invoice_id: invoiceId } },
          body: { refunded },
        }),
      ),
    invalidates: [
      invoiceKeys.detail(projectId, invoiceId),
      invoiceKeys.all(projectId),
    ],
    // Offline, fail at once with the network message instead of waiting for a signal.
    networkMode: "always",
    onError: () => true,
  });
}

/**
 * "Không phải tiền NH" on a manual "Giải ngân" (po.md §14.8): a PUT whose body is only the flag
 * (S3-BE-10 contract §6; the server writes no bell line for it). Same rights as editing the row.
 * The toast is the caller's: the switch row says what was set.
 */
export function useSetNotBankMoney(projectId: string, invoiceId: string) {
  return useApiMutation<{ notBankMoney: boolean }, Invoice>({
    mutationFn: async ({ notBankMoney }) =>
      unwrapAs<Invoice>(
        await api.PUT("/api/v1/projects/{project_id}/invoices/{invoice_id}", {
          params: { path: { project_id: projectId, invoice_id: invoiceId } },
          body: { not_bank_money: notBankMoney } as never,
        }),
      ),
    invalidates: [
      invoiceKeys.detail(projectId, invoiceId),
      invoiceKeys.all(projectId),
    ],
    // Offline, fail at once with the network message instead of waiting for a signal.
    networkMode: "always",
    onError: () => true,
  });
}

// ---- attachments -----------------------------------------------------------

export function useInvoiceAttachments(
  projectId: string,
  invoiceId: string | undefined,
) {
  return useQuery({
    queryKey: invoiceKeys.attachments(projectId, invoiceId ?? ""),
    enabled: Boolean(invoiceId),
    queryFn: async () => {
      // The API returns a bare array today; tolerate an envelope in case it gets one.
      const data = unwrapAs<
        InvoiceAttachment[] | { attachments?: InvoiceAttachment[] }
      >(
        await api.GET(
          "/api/v1/projects/{project_id}/invoices/{invoice_id}/attachments",
          {
            params: { path: { project_id: projectId, invoice_id: invoiceId! } },
          },
        ),
      );
      return Array.isArray(data) ? data : (data.attachments ?? []);
    },
  });
}

export function useUploadAttachment(projectId: string, invoiceId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ file: PickedFile }, InvoiceAttachment>({
    mutationFn: ({ file }) =>
      uploadMultipart<InvoiceAttachment>(
        `/api/v1/projects/${encodeURIComponent(projectId)}/invoices/${encodeURIComponent(invoiceId)}/attachments`,
        [{ field: "file", file }],
      ),
    invalidates: [invoiceKeys.attachments(projectId, invoiceId)],
    successMessage: t("invoices.attachments.uploaded"),
  });
}

export function useRenameAttachment(projectId: string, invoiceId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ attachmentId: string; filename: string }>({
    mutationFn: async ({ attachmentId, filename }) =>
      unwrapAs<InvoiceAttachment>(
        await api.PATCH("/api/v1/attachments/{attachment_id}/rename", {
          params: { path: { attachment_id: attachmentId } },
          body: { filename } as never,
        }),
      ),
    invalidates: [invoiceKeys.attachments(projectId, invoiceId)],
    successMessage: t("common.saved"),
  });
}

export function useDeleteAttachment(projectId: string, invoiceId: string) {
  const { t } = useTranslation();
  return useApiMutation<{ attachmentId: string }>({
    mutationFn: async ({ attachmentId }) =>
      unwrapVoid(
        await api.DELETE("/api/v1/attachments/{attachment_id}", {
          params: { path: { attachment_id: attachmentId } },
        }),
      ),
    invalidates: [invoiceKeys.attachments(projectId, invoiceId)],
    successMessage: t("invoices.attachments.deleted"),
  });
}

/** Opens the attachment: a PDF in the in-app viewer, anything else in the OS share sheet. */
export function openAttachment(
  attachment: Pick<InvoiceAttachment, "id" | "filename" | "mime_type">,
  { share = false }: { share?: boolean } = {},
): Promise<string> {
  // An attachment's bytes never change; a rename changes the shared file's name.
  return openFile(
    `/api/v1/attachments/${encodeURIComponent(attachment.id)}/download`,
    attachment.filename,
    attachment.mime_type,
    {
      version: `immutable|${attachment.filename}`,
      ...(share ? { share } : {}),
    },
  );
}

// ---- export / summaries / lookups -------------------------------------------

export function exportInvoices(
  projectId: string,
  format: InvoiceExportFormat,
  from: string,
  to: string,
  type?: InvoiceType,
) {
  // The file's headings, labels and numbers follow the app's language, not the backend default.
  const query = new URLSearchParams({
    from,
    to,
    format,
    locale: activeLocale(),
  });
  if (type) query.set("type", type);
  // A PDF export opens in the in-app viewer (Share is there); xlsx goes to the share sheet.
  return openFile(
    `/api/v1/projects/${encodeURIComponent(projectId)}/invoices-export?${query.toString()}`,
    `invoices-${from}-${to}.${format}`,
    undefined,
    // The server names the file with the project and range, in the app's language.
    { preferServerName: true },
  );
}

export function useLaborPaymentsSummary(projectId: string, enabled = true) {
  return useQuery({
    queryKey: invoiceKeys.laborPayments(projectId),
    // No request for an empty id (".../projects//labor-payments-summary") while no project is selected.
    enabled: enabled && Boolean(projectId),
    queryFn: async () =>
      unwrapAs<LaborPaymentsSummary>(
        await api.GET("/api/v1/projects/{project_id}/labor-payments-summary", {
          params: { path: { project_id: projectId } },
        }),
      ),
  });
}

/**
 * Active methods by default (what invoice pickers offer). The settings screen asks for the
 * deactivated ones too, otherwise a method switched off could never be switched back on.
 */
export function usePaymentMethods(
  companyId: string | null | undefined,
  { includeInactive = false }: { includeInactive?: boolean } = {},
) {
  return useQuery({
    queryKey: [
      ...invoiceKeys.paymentMethods(companyId ?? ""),
      includeInactive ? "all" : "active",
    ],
    enabled: Boolean(companyId),
    queryFn: async () => {
      const data = unwrapAs<{ items?: PaymentMethod[] }>(
        await api.GET("/api/v1/companies/{company_id}/payment-methods", {
          params: {
            path: { company_id: companyId! },
            ...(includeInactive
              ? { query: { include_inactive: true } as never }
              : {}),
          },
        }),
      );
      return data.items ?? [];
    },
  });
}

export function useWorkers(projectId: string) {
  return useQuery({
    queryKey: invoiceKeys.workers(projectId),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const data = unwrapAs<{ workers?: Worker[] }>(
        await api.GET("/api/v1/projects/{project_id}/workers", {
          params: { path: { project_id: projectId } },
        }),
      );
      return data.workers ?? [];
    },
  });
}
