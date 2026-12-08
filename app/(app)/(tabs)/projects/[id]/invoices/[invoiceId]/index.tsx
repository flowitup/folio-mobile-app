import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import * as Print from "expo-print";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { isCompanyAdmin } from "@/auth/permissions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InkSheetScreen } from "@/components/ui/ink-sheet-screen";
import { EmptyState, ErrorState } from "@/components/ui/primitives";
import { ScreenHeader } from "@/components/ui/screen-header";
import { showToast } from "@/components/ui/toast";
import {
  InvoiceDetailActions,
  RefundPromptBanner,
} from "@/features/invoices/detail/invoice-detail-actions";
import {
  BankRefundedClientRow,
  showsBankRefundedClient,
} from "@/features/invoices/detail/bank-refunded-client-row";
import { InvoiceAttachmentsCard } from "@/features/invoices/detail/invoice-detail-attachments";
import {
  InvoiceDetailHeader,
  InvoiceDetailHero,
} from "@/features/invoices/detail/invoice-detail-hero";
import { InvoiceInfoCard } from "@/features/invoices/detail/invoice-detail-info-card";
import { InvoiceLinesCard } from "@/features/invoices/detail/invoice-detail-lines-card";
import {
  NotBankMoneyRow,
  showsNotBankMoney,
} from "@/features/invoices/detail/not-bank-money-row";
import { InvoiceHighlightRow } from "@/features/invoices/detail/invoice-highlight-row";
import { partyLabelKeys } from "@/features/invoices/party-labels";
import {
  useDeleteInvoice,
  useInvoice,
  useSetRefundableStatus,
  useUpdateInvoice,
} from "@/features/invoices/invoices-api";
import { projectCan, useProject } from "@/features/projects/projects-api";
import { openPdfViewer } from "@/lib/files/open-file";
import { backOr } from "@/lib/navigation/back-or";
import { buildInvoicePrintHtml } from "@/lib/invoices/invoice-print-html";
import { projectDisplayName } from "@/lib/projects/project-display-name";
import { ApiError } from "@/lib/query/api-error";
import { INK_BLOCK } from "@/theme/tokens";
import { useInkStatusBar } from "@/theme/use-ink-status-bar";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

/**
 * Chi tiết hoá đơn (design 1b): ink header + hero (total, recipient, status), then the paper
 * sheet — round actions, refund prompt, lines, details, attachments, highlight palette.
 */
export default function InvoiceDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id, invoiceId } = useLocalSearchParams<{
    id: string;
    invoiceId: string;
  }>();
  const { user } = useAuth();
  const project = useProject(id);
  const invoice = useInvoice(id, invoiceId);
  const pullToRefresh = usePullToRefresh([refreshKeys.projects], {
    onInk: true,
  });
  // Loading and the loaded sheet sit on ink: light glyphs there (the error state is paper).
  useInkStatusBar(invoice.isPending || Boolean(invoice.data));
  // Every write on this screen needs project:manage_invoices (the backend answers 403 otherwise);
  // a member reaching the detail through a push or a deep link gets a read-only sheet.
  const canManage = projectCan(
    project.data,
    "project:manage_invoices",
    user?.permissions,
  );
  // A client payment's tick "Ngân hàng đã hoàn cho khách" (po.md §14.3): the users who may
  // record a "Giải ngân" today, edit right AND the budget. Seeing the budget alone shows its
  // state, read-only; without the budget the bank figure and these rows are hidden anyway.
  const canViewBudget = projectCan(
    project.data,
    "project:view_budget",
    user?.permissions,
  );
  // The refund workflow writes through the company-scoped billing endpoint, which only an
  // admin of the PROJECT's company may call: `project:manage_invoices`, or admin of another
  // company, earns a 403 there.
  const adminOfProjectCompany = isCompanyAdmin(user, project.data?.company_id);
  const update = useUpdateInvoice(id, invoiceId);
  const remove = useDeleteInvoice(id);
  const setRefundable = useSetRefundableStatus(id);
  const addSheet = useRef<BottomSheetModal>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [printing, setPrinting] = useState(false);

  const goBack = () =>
    router.canGoBack()
      ? router.back()
      : router.navigate("/(app)/(tabs)/expenses");

  async function printPdf() {
    if (!invoice.data) return;
    setPrinting(true);
    try {
      const html = buildInvoicePrintHtml(
        invoice.data,
        project.data ? projectDisplayName(project.data) : "",
        {
          title: t("invoices.print.title"),
          issueDate: t(partyLabelKeys(invoice.data.type).date),
          recipient: t(partyLabelKeys(invoice.data.type).name),
          description: t("invoices.form.description"),
          quantity: t("invoices.form.quantity"),
          unitPrice: t("invoices.form.unitPrice"),
          vatRate: t("invoices.form.vatRate"),
          total: t("invoices.total"),
          totalHt: t("invoices.totalHt"),
          totalTva: t("invoices.totalTva"),
          totalTtc: t("invoices.totalTtc"),
          notes: t("invoices.form.notes"),
        },
      );
      const { uri } = await Print.printToFileAsync({ html });
      // Shown in the app first; its Share button still sends the PDF out.
      openPdfViewer(
        uri,
        invoice.data.invoice_number || t("invoices.print.title"),
      );
    } catch (caught) {
      showToast((caught as Error).message, "error");
    } finally {
      setPrinting(false);
    }
  }

  if (invoice.isPending)
    return (
      <View className="flex-1 items-center justify-center bg-ink-block">
        <ActivityIndicator color={INK_BLOCK.text} />
      </View>
    );
  // A failed refetch keeps showing the cached invoice; only a miss with nothing cached is an error.
  // A 4xx is final — the invoice is gone, or the backend hides it from this caller (it
  // answers 404 to a member who may not see it) — so a Retry could never succeed.
  const unavailable =
    invoice.error instanceof ApiError &&
    invoice.error.status >= 400 &&
    invoice.error.status < 500;
  if (!invoice.data)
    return (
      <View className="flex-1 bg-paper">
        <ScreenHeader title={t("invoices.detail.title")} back onBack={goBack} />
        {unavailable ? (
          <EmptyState message={t("invoices.unavailable")} />
        ) : (
          <ErrorState
            message={t("common.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => void invoice.refetch()}
          />
        )}
      </View>
    );

  const data = invoice.data;
  // An auto-generated invoice mirrors its billing document and a refunded one is closed:
  // the backend refuses to edit or delete either, so the controls that would try are gone.
  const canEdit =
    canManage &&
    !data.is_auto_generated &&
    data.refundable_status !== "refunded";
  // An auto-generated release whose facture or refunded expense is gone is never synced
  // again; the backend lets it be deleted (not edited), so a stale release can be cleared.
  const orphanedRelease =
    data.is_auto_generated &&
    !data.source_billing_document_id &&
    !data.refunds_invoice_id;
  const canDelete =
    canEdit ||
    (canManage && orphanedRelease && data.refundable_status !== "refunded");
  const canTransferToCompany =
    canManage &&
    adminOfProjectCompany &&
    data.type === "materials_services" &&
    !data.refundable_status &&
    !data.paid_by_company &&
    Boolean(project.data?.company_id);
  const awaitingRefund =
    canManage &&
    adminOfProjectCompany &&
    Boolean(data.refundable_status) &&
    data.refundable_status !== "refunded";

  return (
    <>
      <InkSheetScreen
        refreshControl={pullToRefresh}
        header={<InvoiceDetailHeader invoice={data} onBack={goBack} />}
        hero={<InvoiceDetailHero invoice={data} />}
      >
        <InvoiceDetailActions
          printing={printing}
          canManage={canManage}
          canEdit={canEdit}
          canDelete={canDelete}
          onPrint={() => void printPdf()}
          onAttach={() => addSheet.current?.present()}
          onEdit={() =>
            router.push(`/projects/${id}/invoices/${invoiceId}/edit`)
          }
          onDelete={() => setConfirmDelete(true)}
        />
        {canTransferToCompany ? (
          <RefundPromptBanner
            testID="invoice-transfer-company"
            question={t("invoices.detail.transferPrompt")}
            action={t("invoices.detail.transferConfirm")}
            loading={setRefundable.isPending}
            onPress={() =>
              setRefundable.mutate({ invoiceId, status: "refundable" })
            }
          />
        ) : null}
        {awaitingRefund ? (
          <RefundPromptBanner
            testID="invoice-mark-refunded"
            question={t("invoices.detail.refundPrompt")}
            action={t("invoices.detail.refundConfirm")}
            loading={setRefundable.isPending}
            onPress={() =>
              setRefundable.mutate({
                invoiceId,
                status: "refunded",
                refundedBy: "company",
              })
            }
          />
        ) : null}
        {canViewBudget && showsBankRefundedClient(data) ? (
          <BankRefundedClientRow
            projectId={id}
            invoice={data}
            canTick={canManage}
          />
        ) : null}
        {/* "Không phải tiền NH" (po.md §14.8): set by whoever may edit this release today (the
            edit right and the budget); a budget reader sees its state, read only. */}
        {canViewBudget && showsNotBankMoney(data) ? (
          <NotBankMoneyRow projectId={id} invoice={data} canSet={canEdit} />
        ) : null}
        <InvoiceLinesCard items={data.items} />
        <InvoiceInfoCard invoice={data} />
        <InvoiceAttachmentsCard
          projectId={id}
          invoiceId={invoiceId}
          addSheet={addSheet}
          readOnly={!canManage}
        />
        <InvoiceHighlightRow
          value={data.highlight_color}
          disabled={!canEdit}
          disabledReason={
            !canManage
              ? t("invoices.detail.highlightReadOnly")
              : data.is_auto_generated
                ? t("invoices.detail.highlightLockedAuto")
                : t("invoices.detail.highlightLockedRefunded")
          }
          onChange={(color) => update.mutate({ highlight_color: color })}
        />
      </InkSheetScreen>
      <ConfirmDialog
        visible={confirmDelete}
        title={t("invoices.deleteConfirm", { number: data.invoice_number })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        loading={remove.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() =>
          remove.mutate(
            { invoiceId },
            {
              // Opened by a deep link or a push, there is no history to go back to.
              onSuccess: () => backOr(router, "/(app)/(tabs)/expenses"),
              onSettled: () => setConfirmDelete(false),
            },
          )
        }
      />
    </>
  );
}
