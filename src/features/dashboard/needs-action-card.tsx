import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Card } from "@/components/ui/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import type { PendingRefunds } from "@/lib/dashboard/overview-metrics";
import { formatMoney } from "@/lib/format/money";
import { useLargeText } from "@/lib/hooks/use-large-text";
import { useTokens } from "@/theme/tokens";

type Props = {
  laborUnpaid: number;
  /** Labor spend recorded without a worker: settles nobody's pay, so it is said apart. */
  laborUnassigned?: number;
  /** Personal expenses the company still owes back (computePendingRefunds). */
  companyRefund: PendingRefunds;
  /**
   * Expenses the bank still owes back (computeBankOutstanding). Null hides the row: the caller
   * does not get the bank figure (the right that shows the web's bank pill).
   */
  bankRefund: PendingRefunds | null;
  onPayLabor: () => void;
  onOpenCompanyRefunds: () => void;
  onOpenBankRefunds: () => void;
  /**
   * State of the two refund figures, which come from the expense list (po.md §6): "loading"
   * draws a skeleton per row, "error" says "Không tải được…" with "Thử lại" per row. Neither
   * ever shows 0,00 €. "Lương chưa trả" comes with the site and is shown in every state.
   */
  refundsState?: "ready" | "loading" | "error";
  onRetryRefunds?: () => void;
};

/**
 * "Cần xử lý" on the phone home (L35, L36): one row per job, each with its own amount.
 * "Lương chưa trả" over all months replaces the two pay buttons. "Chờ công ty hoàn" and
 * "Chờ ngân hàng hoàn" are two figures with two lists. One expense can wait on both sides
 * (B-126), so no row, total or text adds them. Every amount is ink: an amount that waits is
 * not an alarm. A row at 0,00 € stays, as a plain line with no chevron: nothing to open.
 */
export function NeedsActionCard({
  laborUnpaid,
  laborUnassigned = 0,
  companyRefund,
  bankRefund,
  onPayLabor,
  onOpenCompanyRefunds,
  onOpenBankRefunds,
  refundsState = "ready",
  onRetryRefunds,
}: Props) {
  const { t } = useTranslation();
  // Loading or failed: the row keeps its title and stands in for its figure (never 0,00 €).
  const pending = (key: string) =>
    refundsState === "loading" ? (
      <RowSkeleton testID={`${key}-loading`} />
    ) : refundsState === "error" ? (
      <RowError
        testID={`${key}-error`}
        message={t("common.loadError")}
        retryLabel={t("common.retry")}
        onRetry={onRetryRefunds}
      />
    ) : null;
  return (
    <Card
      radius={20}
      elevated
      padded={false}
      className="px-4"
      testID="overview-needs-action"
    >
      <NeedsActionRow
        title={t("dashboard.overview.unpaid")}
        caption={t("dashboard.overview.unpaidPeriod")}
        captionTestID="overview-labor-unpaid-period"
        amount={formatMoney(laborUnpaid)}
        amountTestID="overview-labor-unpaid-amount"
        onPress={laborUnpaid > 0 ? onPayLabor : undefined}
        pressTestID="overview-labor-unpaid"
        first
      >
        {laborUnassigned > 0 ? (
          <Text
            testID="overview-labor-unassigned"
            className="mt-0.5 font-sans text-[13px] leading-[17px] text-muted"
          >
            {t("dashboard.overview.unassignedLabor", {
              amount: formatMoney(laborUnassigned),
            })}
          </Text>
        ) : null}
      </NeedsActionRow>
      {refundsState === "ready" ? (
        <NeedsActionRow
          title={t("homeNeedsAction.companyRefund")}
          caption={t("dashboard.overview.refundItems", {
            count: companyRefund.count,
          })}
          amount={formatMoney(companyRefund.total)}
          amountTestID="overview-figure-pending"
          onPress={companyRefund.count > 0 ? onOpenCompanyRefunds : undefined}
          pressTestID="overview-pending-refunds"
          testID="overview-company-refund-row"
        />
      ) : (
        <PendingRow
          title={t("homeNeedsAction.companyRefund")}
          testID="overview-company-refund-row"
        >
          {pending("overview-company-refund")}
        </PendingRow>
      )}
      {bankRefund && refundsState === "ready" ? (
        <NeedsActionRow
          title={t("homeNeedsAction.bankRefund")}
          caption={t("homeNeedsAction.bankRefundItems", {
            count: bankRefund.count,
          })}
          amount={formatMoney(bankRefund.total)}
          amountTestID="overview-figure-bank-pending"
          onPress={bankRefund.count > 0 ? onOpenBankRefunds : undefined}
          pressTestID="overview-bank-refunds"
          testID="overview-bank-refund-row"
        />
      ) : bankRefund ? (
        <PendingRow
          title={t("homeNeedsAction.bankRefund")}
          testID="overview-bank-refund-row"
        >
          {pending("overview-bank-refund")}
        </PendingRow>
      ) : null}
    </Card>
  );
}

type RowProps = {
  title: string;
  caption: string;
  captionTestID?: string;
  amount: string;
  amountTestID: string;
  /** Absent: nothing to open, so the row is a plain line without a chevron. */
  onPress?: () => void;
  pressTestID: string;
  testID?: string;
  first?: boolean;
  children?: ReactNode;
};

/** One job: title and caption on the left, its own amount and a chevron on the right. */
function NeedsActionRow({
  title,
  caption,
  captionTestID,
  amount,
  amountTestID,
  onPress,
  pressTestID,
  testID,
  first = false,
  children,
}: RowProps) {
  const tokens = useTokens();
  // Wave 9 (Android 150 % at 360 dp, French): beside the amount the title had too little width
  // for a whole word ("Rembou / rsable"); from that text size on the amount goes under the
  // caption and the title has the row's width.
  const stacked = useLargeText();
  const amountText = (
    <Text
      testID={amountTestID}
      className={`${stacked ? "mt-0.5" : "shrink-0"} font-mono-semibold text-[15px] leading-[20px] text-ink`}
    >
      {amount}
    </Text>
  );
  const content = (
    <>
      <View
        testID={pressTestID ? `main-${pressTestID}` : undefined}
        className="min-w-0 flex-1"
      >
        <Text className="font-sans-semibold text-[15px] leading-[20px] text-ink">
          {title}
        </Text>
        <Text
          testID={captionTestID}
          className="mt-0.5 font-sans text-[13px] leading-[17px] text-muted"
        >
          {caption}
        </Text>
        {stacked ? amountText : null}
        {children}
      </View>
      {stacked ? null : amountText}
      {onPress ? (
        <Icon name="chevron-right" size={18} color={tokens.muted} />
      ) : (
        <View className="w-[18px]" />
      )}
    </>
  );
  const rowClass = `min-h-[56px] flex-row items-center gap-2.5 py-3 ${first ? "" : "border-t border-line"}`;
  const row = onPress ? (
    <Pressable
      testID={pressTestID}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${amount}`}
      onPress={onPress}
      className={`${rowClass} active:opacity-70`}
    >
      {content}
    </Pressable>
  ) : (
    <View className={rowClass}>{content}</View>
  );
  return testID ? <View testID={testID}>{row}</View> : row;
}

/** A refund row whose figure is loading or failed: its title, then what stands in for it. */
function PendingRow({
  title,
  testID,
  children,
}: {
  title: string;
  testID: string;
  children: ReactNode;
}) {
  return (
    <View
      testID={testID}
      className="min-h-[56px] justify-center gap-1.5 border-t border-line py-3"
    >
      <Text className="font-sans-semibold text-[15px] leading-[20px] text-ink">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Loading (design spec §2.6): blocks as high as the caption and the amount they stand for. */
function RowSkeleton({ testID }: { testID: string }) {
  return (
    <View testID={testID} className="flex-row items-center justify-between">
      <Skeleton width={72} height={13} />
      <Skeleton width={96} height={15} />
    </View>
  );
}

/** Failed (po.md §6): the row says so and offers "Thử lại"; no figure is shown as fact. */
function RowError({
  testID,
  message,
  retryLabel,
  onRetry,
}: {
  testID: string;
  message: string;
  retryLabel: string;
  onRetry?: () => void;
}) {
  return (
    <View
      testID={testID}
      className="flex-row flex-wrap items-center justify-between gap-2"
    >
      <Text className="min-w-0 flex-1 font-sans text-[13px] leading-[17px] text-muted">
        {message}
      </Text>
      {onRetry ? (
        <Button
          testID={`${testID}-retry`}
          label={retryLabel}
          variant="secondary"
          size="sm"
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}
