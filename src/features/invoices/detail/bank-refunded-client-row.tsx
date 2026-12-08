import { useState } from "react";
import { useTranslation } from "react-i18next";

import { showToast } from "@/components/ui/toast";
import type { Invoice } from "@/features/invoices/invoice-types";
import { useSetBankRefundedClient } from "@/features/invoices/invoices-api";
import {
  isBankRefundedClient,
  isClientPayment,
} from "@/lib/dashboard/bank-release-metrics";
import { formatInstant } from "@/lib/format/date";
import { ApiError } from "@/lib/query/api-error";

import { BankSwitchRow } from "./bank-switch-row";

/**
 * The row shows on a client payment ("Khách đã trả (tự động)") answered by a server that knows
 * the tick (S3-BE-6 sends `bank_refunded_client_at` on every row, null when unticked).
 */
export function showsBankRefundedClient(invoice: Invoice): boolean {
  return isClientPayment(invoice) && "bank_refunded_client_at" in invoice;
}

/**
 * "Ngân hàng đã hoàn cho khách" (po.md §14.4, phone): a switch row on a client payment. The
 * whole row is the control (at least 44 pt / 48 dp); one tap ticks, the same tap unticks, with
 * no confirmation. While saving it is disabled with a spinner and a second tap does nothing.
 * Nothing moves before the server answers: on an error the switch is still in its old state and
 * the row says "Chưa lưu được." (or the offline note) with "Thử lại". Ticked, it says who and
 * when. `canTick`: `project:manage_invoices` and the budget, the users who may record a
 * "Giải ngân" today; anyone else who sees the row sees its state, read-only.
 */
export function BankRefundedClientRow({
  projectId,
  invoice,
  canTick,
}: {
  projectId: string;
  invoice: Invoice;
  canTick: boolean;
}) {
  const { t } = useTranslation();
  const save = useSetBankRefundedClient(projectId, invoice.id);
  // The last value sent and why it failed, for "Thử lại".
  const [failed, setFailed] = useState<{
    refunded: boolean;
    offline: boolean;
  } | null>(null);
  const ticked = isBankRefundedClient(invoice);
  const saving = save.isPending;

  function send(refunded: boolean) {
    if (save.isPending) return;
    setFailed(null);
    save.mutate(
      { refunded },
      {
        onSuccess: () =>
          showToast(
            refunded
              ? t("bankRefundClient.tickedToast")
              : t("bankRefundClient.untickedToast"),
            "success",
          ),
        onError: (error) =>
          setFailed({ refunded, offline: !(error instanceof ApiError) }),
      },
    );
  }

  const who = invoice.bank_refunded_client_by_name;
  const when = formatInstant(invoice.bank_refunded_client_at);
  const caption = ticked
    ? who
      ? t("bankRefundClient.tickedBy", { name: who, date: when })
      : t("bankRefundClient.tickedOn", { date: when })
    : null;

  return (
    <BankSwitchRow
      testID="bank-refunded-client"
      label={t("bankRefundClient.label")}
      help={t("bankRefundClient.help")}
      caption={caption}
      on={ticked}
      disabled={!canTick || saving}
      saving={saving}
      failed={
        failed
          ? {
              message: failed.offline
                ? undefined
                : t("bankRefundClient.saveError"),
            }
          : null
      }
      onPress={() => send(!ticked)}
      onRetry={() => failed && send(failed.refunded)}
    />
  );
}
