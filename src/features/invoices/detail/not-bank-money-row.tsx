import { useState } from "react";
import { useTranslation } from "react-i18next";

import { showToast } from "@/components/ui/toast";
import type { Invoice } from "@/features/invoices/invoice-types";
import { useSetNotBankMoney } from "@/features/invoices/invoices-api";
import {
  canCarryNotBankMoney,
  isNotBankMoney,
} from "@/lib/dashboard/bank-release-metrics";
import { formatInstant } from "@/lib/format/date";
import { ApiError } from "@/lib/query/api-error";

import { BankSwitchRow } from "./bank-switch-row";

/**
 * The row shows on a manual "Giải ngân" answered by a server that knows the flag (S3-BE-10 sends
 * `not_bank_money` on every row).
 */
export function showsNotBankMoney(invoice: Invoice): boolean {
  return canCarryNotBankMoney(invoice) && "not_bank_money" in invoice;
}

/**
 * "Không phải tiền NH" (po.md §14.8, phone): a switch row on a manual "Giải ngân", built like
 * the tick's row. One tap sets the flag, the same tap clears it, with no confirmation; the PUT
 * carries only the flag. Set, it says who and when. `canSet`: whoever may edit that row today
 * (`project:manage_invoices` and the budget); anyone else who sees the row sees its state,
 * read only.
 */
export function NotBankMoneyRow({
  projectId,
  invoice,
  canSet,
}: {
  projectId: string;
  invoice: Invoice;
  canSet: boolean;
}) {
  const { t } = useTranslation();
  const save = useSetNotBankMoney(projectId, invoice.id);
  const [failed, setFailed] = useState<{
    notBankMoney: boolean;
    offline: boolean;
  } | null>(null);
  const flagged = isNotBankMoney(invoice);
  const saving = save.isPending;

  function send(notBankMoney: boolean) {
    if (save.isPending) return;
    setFailed(null);
    save.mutate(
      { notBankMoney },
      {
        onSuccess: () =>
          showToast(
            notBankMoney
              ? t("notBankMoney.flaggedToast")
              : t("notBankMoney.unflaggedToast"),
            "success",
          ),
        onError: (error) =>
          setFailed({ notBankMoney, offline: !(error instanceof ApiError) }),
      },
    );
  }

  const who = invoice.not_bank_money_by_name;
  const when = formatInstant(invoice.not_bank_money_at);
  const caption = flagged
    ? who
      ? t("notBankMoney.flaggedBy", { name: who, date: when })
      : t("notBankMoney.flaggedOn", { date: when })
    : null;

  return (
    <BankSwitchRow
      testID="not-bank-money"
      label={t("notBankMoney.label")}
      help={t("notBankMoney.help")}
      caption={caption}
      on={flagged}
      disabled={!canSet || saving}
      saving={saving}
      failed={
        failed
          ? {
              message: failed.offline ? undefined : t("notBankMoney.saveError"),
            }
          : null
      }
      onPress={() => send(!flagged)}
      onRetry={() => failed && send(failed.notBankMoney)}
    />
  );
}
