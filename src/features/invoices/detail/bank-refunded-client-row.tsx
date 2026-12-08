import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Switch,
  Text,
  View,
} from "react-native";

import { OfflineNote } from "@/components/ui/offline-note";
import { Card } from "@/components/ui/primitives";
import { showToast } from "@/components/ui/toast";
import type { Invoice } from "@/features/invoices/invoice-types";
import { useSetBankRefundedClient } from "@/features/invoices/invoices-api";
import {
  isBankRefundedClient,
  isClientPayment,
} from "@/lib/dashboard/bank-release-metrics";
import { formatInstant } from "@/lib/format/date";
import { ApiError } from "@/lib/query/api-error";
import { useTokens } from "@/theme/tokens";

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
  const tokens = useTokens();
  const save = useSetBankRefundedClient(projectId, invoice.id);
  // The last value sent and why it failed, for "Thử lại".
  const [failed, setFailed] = useState<{
    refunded: boolean;
    offline: boolean;
  } | null>(null);
  const ticked = isBankRefundedClient(invoice);
  const saving = save.isPending;
  const label = t("bankRefundClient.label");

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
  const disabled = !canTick || saving;

  return (
    <View testID="bank-refunded-client">
      <Card radius={16} padded={false}>
        <Pressable
          testID="bank-refunded-client-row"
          accessibilityRole="switch"
          accessibilityLabel={label}
          accessibilityHint={t("bankRefundClient.help")}
          // aria-* rather than accessibilityState: React Native reads both, and react-native-web
          // 0.21 writes only these to the page, so the web build says on/off too.
          aria-checked={ticked}
          aria-disabled={disabled}
          aria-busy={saving}
          disabled={disabled}
          onPress={() => send(!ticked)}
          className="min-h-[56px] flex-row items-center gap-3 px-4 py-3 active:opacity-70"
        >
          <View className="min-w-0 flex-1">
            <Text className="font-sans-semibold text-[15px] leading-[20px] text-ink">
              {label}
            </Text>
            <Text className="mt-0.5 font-sans text-[13px] leading-[17px] text-muted">
              {t("bankRefundClient.help")}
            </Text>
            {caption ? (
              <Text
                testID="bank-refunded-client-caption"
                className="mt-1 font-sans-medium text-[13px] leading-[17px] text-ink"
              >
                {caption}
              </Text>
            ) : null}
          </View>
          {saving ? (
            <ActivityIndicator
              testID="bank-refunded-client-saving"
              color={tokens.muted}
            />
          ) : null}
          {/* The row is the control: the switch only shows the state. */}
          <View
            pointerEvents="none"
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {Platform.OS === "web" ? (
              <SwitchLook on={ticked} dimmed={disabled} />
            ) : (
              <Switch
                testID="bank-refunded-client-switch"
                value={ticked}
                disabled={disabled}
                trackColor={{ true: tokens.accent, false: tokens.lineStrong }}
              />
            )}
          </View>
        </Pressable>
      </Card>
      {failed ? (
        <View className="mt-2">
          <OfflineNote
            testID="bank-refunded-client-failed"
            message={
              failed.offline ? undefined : t("bankRefundClient.saveError")
            }
            onRetry={() => send(failed.refunded)}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The web build draws the switch: react-native-web's Switch is an `<input>` that takes the Tab
 * key and has no name, a second control inside the row. The row is the control on every
 * platform; this only shows the state (off track: `lineStrong`, 3:1 against the card).
 */
function SwitchLook({ on, dimmed }: { on: boolean; dimmed: boolean }) {
  const tokens = useTokens();
  return (
    <View
      testID="bank-refunded-client-switch"
      className={`h-[31px] w-[51px] justify-center rounded-full px-[2px] ${on ? "items-end" : "items-start"} ${dimmed ? "opacity-50" : ""}`}
      style={{ backgroundColor: on ? tokens.accent : tokens.lineStrong }}
    >
      <View
        className="h-[27px] w-[27px] rounded-full"
        style={{ backgroundColor: "#ffffff" }}
      />
    </View>
  );
}
