import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { FitFigure } from "@/features/dashboard/fit-figure";
import { formatMoney } from "@/lib/format/money";

type Props = {
  laborUnpaid: number;
  /** Labor spend recorded without a worker: settles nobody's pay, so it is said apart. */
  laborUnassigned?: number;
  pendingRefundCount: number;
  pendingRefundTotal: number;
  onPayLabor: () => void;
  onOpenRefunds: () => void;
};

/**
 * 1b due tiles, first row of the paper sheet: "Lương chưa trả" (labor unpaid over all months,
 * which its caption says: L0-17; warning tint, ink "Trả ngay" pill) and "Chờ hoàn" (expenses
 * awaiting the company refund, accent tint, outlined "Xem" pill). 18px radius, 20px mono-semibold figures. Both pills are at least 44 pt tall, in
 * px so that the phone gets 44 pt too (NativeWind's rem is 14 pt there): they are tapped on site.
 */
export function OverviewDueTiles({
  laborUnpaid,
  laborUnassigned = 0,
  pendingRefundCount,
  pendingRefundTotal,
  onPayLabor,
  onOpenRefunds,
}: Props) {
  const { t } = useTranslation();
  return (
    <View className="flex-row gap-2.5" testID="overview-due-tiles">
      <View className="flex-1 rounded-[18px] bg-warning-tint p-3.5">
        <Text className="font-sans text-[11px] uppercase tracking-[1.1px] text-ink">
          {t("dashboard.overview.unpaid")}
        </Text>
        <FitFigure
          className="mt-2 font-mono-semibold text-ink"
          testID="overview-labor-unpaid-amount"
          text={formatMoney(laborUnpaid)}
          size={20}
        />
        <Text
          testID="overview-labor-unpaid-period"
          className="mt-0.5 font-sans text-xs text-muted"
          numberOfLines={1}
        >
          {t("dashboard.overview.unpaidPeriod")}
        </Text>
        {laborUnassigned > 0 ? (
          <Text
            testID="overview-labor-unassigned"
            className="mt-0.5 font-sans text-xs text-muted"
          >
            {t("dashboard.overview.unassignedLabor", {
              amount: formatMoney(laborUnassigned),
            })}
          </Text>
        ) : null}
        {/* Nothing to pay or to chase: no "pay now" / "view" call to action over 0,00 €. */}
        {laborUnpaid > 0 ? (
          <Pressable
            testID="overview-labor-unpaid"
            accessibilityRole="button"
            onPress={onPayLabor}
            className="mt-3 min-h-[44px] flex-row items-center self-start rounded-full bg-ink px-3 active:opacity-70"
          >
            <Text className="font-sans-semibold text-xs text-on-ink">
              {t("dashboard.overview.payNow")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View className="flex-1 rounded-[18px] bg-accent-tint p-3.5">
        <Text className="font-sans text-[11px] uppercase tracking-[1.1px] text-ink">
          {t("dashboard.overview.awaitingRefund")}
        </Text>
        <FitFigure
          className="mt-2 font-mono-semibold text-ink"
          testID="overview-figure-pending"
          text={formatMoney(pendingRefundTotal)}
          size={20}
        />
        <Text className="mt-0.5 font-sans text-xs text-muted" numberOfLines={1}>
          {t("dashboard.overview.refundItems", { count: pendingRefundCount })}
        </Text>
        {pendingRefundCount > 0 ? (
          <Pressable
            testID="overview-pending-refunds"
            accessibilityRole="button"
            onPress={onOpenRefunds}
            className="mt-3 min-h-[44px] flex-row items-center self-start rounded-full border-[1.5px] border-ink px-3 active:opacity-70"
          >
            <Text className="font-sans-semibold text-xs text-ink">
              {t("expenses.view")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
