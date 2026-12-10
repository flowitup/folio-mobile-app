import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { Card, EmptyState, ErrorState } from "@/components/ui/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ExplainerLink,
  ExplainerNote,
  ExplainerSheet,
  ExplainerTrigger,
} from "@/features/explainer/explainer-sheet";
import { wagesExplainer } from "@/features/explainer/wages-explainer";
import type { Worker } from "@/features/labor/labor-types";
import {
  owedAmount,
  sortOwed,
  unpaidMonths,
  useOwedWorkers,
} from "@/features/labor/owed-api";
import type { OwedWorker } from "@/features/labor/owed-api";
import {
  capitalizeFirst,
  formatDate,
  formatMonth,
  formatMonthName,
} from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import { useLargeText } from "@/lib/hooks/use-large-text";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { useTokens } from "@/theme/tokens";

// Design spec §1.3 / §2.5: amounts in Inter 600 with tabular figures, never mono.
const AMOUNT_STYLE = {
  fontFamily: "Inter_600SemiBold",
  fontSize: 16,
  lineHeight: 22,
  fontVariant: ["tabular-nums" as const],
};
// Rows from 60 with two lines (design spec §1.4); 48 dp is the floor on Android either way.
const ROW_MIN_HEIGHT = 60;

/** "Tháng 11" when the month is in the list's year, "Tháng 11 năm 2025" otherwise. */
function monthCaption(month: string, asOf: string): string {
  return capitalizeFirst(
    month.slice(0, 4) === asOf.slice(0, 4)
      ? formatMonthName(month)
      : formatMonth(month),
  );
}

/** One worker of "Lương": name and months | amount | chevron (exported for the native style test). */
export function OwedRow({
  name,
  amount,
  caption,
  first,
  onPress,
  testID,
}: {
  name: string;
  amount: string | null;
  caption: string | null;
  first: boolean;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  // Wave 9 (iOS Larger Text, Android 150 %): beside the amount the name had a few letters of
  // width and broke inside a word ("Luca / s D…"); from that size on the amount goes under the
  // name and months, and the name has the row's width.
  const stacked = useLargeText();
  const amountText = amount ? (
    <Text
      testID={`amount-${testID}`}
      numberOfLines={1}
      style={{
        ...AMOUNT_STYLE,
        color: tokens.ink,
        marginTop: stacked ? 2 : undefined,
      }}
    >
      {amount}
    </Text>
  ) : null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      // One sentence per row: name, amount, months (design spec §2.5, the whole row is the target).
      accessibilityLabel={[name, amount, caption].filter(Boolean).join(", ")}
      onPress={onPress}
      android_ripple={{ color: tokens.line }}
      // Pressed: the ripple on Android, 70 % on iOS. A plain style, never a function: css-interop
      // drops a style function on the phone (native-rootcause.md, cause 1: name, months, amount
      // and chevron had stacked into a column).
      className={Platform.OS !== "android" ? "active:opacity-70" : undefined}
      style={{
        minHeight: ROW_MIN_HEIGHT,
        paddingVertical: 9,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: tokens.line,
      }}
    >
      <View testID={`main-${testID}`} style={{ flex: 1 }}>
        <Text
          numberOfLines={2}
          style={{
            fontFamily: "Inter_500Medium",
            fontSize: 16,
            lineHeight: 21,
            color: tokens.ink,
          }}
        >
          {name}
        </Text>
        {caption ? (
          <Text
            style={{
              marginTop: 2,
              fontFamily: "Inter_400Regular",
              fontSize: 13,
              lineHeight: 18,
              color: tokens.muted,
            }}
          >
            {caption}
          </Text>
        ) : null}
        {stacked ? amountText : null}
      </View>
      {stacked ? null : amountText}
      <Icon name="chevron-right" size={20} color={tokens.muted} />
    </Pressable>
  );
}

/**
 * "Lương" opens on who is still owed (C4, po.md §4): this site's workers with at least one
 * month above 0, largest first, each with the sum of those months and how many they are; a
 * total line above the rows ("Còn phải trả · 13 750,00 € · 12 thợ", equal to the home's
 * "Lương chưa trả"); everyone else under one collapsed "Đã trả đủ · N thợ" row, A-Z. Tapping a
 * worker opens their months (today's screen). Loading shows skeleton rows, never "0,00 €"; a
 * failed load says so with "Thử lại". The figures are the server's (S3-BE-1): nothing here
 * recomputes what a worker is owed.
 */
export function OwedWorkersList({
  projectId,
  workers,
  onOpenWorker,
  siteName,
  onOpenPayments,
}: {
  projectId: string;
  /** The site's workers, inactive ones included (today's picker): the "Đã trả đủ" group. */
  workers: Worker[] | undefined;
  onOpenWorker: (workerId: string) => void;
  /** The site's name, for the (i) sheet's sub-line "Lương chưa trả · {site} · {ngày}". */
  siteName?: string;
  /** Opens Nhân công › Thanh toán: the sheet's link "Xem các lần trả lương". */
  onOpenPayments?: () => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const owed = useOwedWorkers(projectId);
  const explainerRef = useRef<BottomSheetModal>(null);
  useRefetchOnFocus(owed.refetch);
  const [settledOpen, setSettledOpen] = useState(false);

  const rows = useMemo(() => sortOwed(owed.data?.workers ?? []), [owed.data]);
  const settled = useMemo(() => {
    const owedIds = new Set(rows.map((w) => w.worker_id));
    return (workers ?? [])
      .filter((w) => !owedIds.has(w.id))
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }, [rows, workers]);

  const inactive = (name: string) => `${name} (${t("labor.workers.inactive")})`;

  if (owed.isError && !owed.data)
    return (
      <ErrorState
        message={t("owedWorkers.loadError")}
        retryLabel={t("common.retry")}
        onRetry={() => void owed.refetch()}
      />
    );

  if (owed.isPending)
    return (
      <Card radius={16} testID="owed-loading">
        {/* Same layout as the loaded card: a total line, then rows with a two-line name. */}
        <Skeleton width={220} height={20} style={{ marginBottom: 12 }} />
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={{
              minHeight: ROW_MIN_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              borderTopWidth: 1,
              borderTopColor: tokens.line,
            }}
          >
            <View>
              <Skeleton width={150} height={16} />
              <Skeleton width={90} height={12} style={{ marginTop: 6 }} />
            </View>
            <Skeleton width={80} height={16} />
          </View>
        ))}
      </Card>
    );

  const settledRow = settled.length ? (
    <Card radius={16} padded={false} className="mt-3 px-4">
      <Pressable
        testID="owed-settled-toggle"
        accessibilityRole="button"
        accessibilityState={{ expanded: settledOpen }}
        onPress={() => setSettledOpen((open) => !open)}
        android_ripple={{ color: tokens.line }}
        className={Platform.OS !== "android" ? "active:opacity-70" : undefined}
        style={{
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <Text
          style={{
            flex: 1,
            fontFamily: "Inter_500Medium",
            fontSize: 16,
            lineHeight: 21,
            color: tokens.ink,
          }}
        >
          {t("owedWorkers.settledRow", { count: settled.length })}
        </Text>
        <Icon
          name={settledOpen ? "chevron-down" : "chevron-right"}
          size={20}
          color={tokens.muted}
        />
      </Pressable>
      {settledOpen
        ? settled.map((w) => (
            <OwedRow
              key={w.id}
              testID={`owed-settled-${w.id}`}
              name={w.is_active ? w.name : inactive(w.name)}
              amount={null}
              caption={null}
              first={false}
              onPress={() => onOpenWorker(w.id)}
            />
          ))
        : null}
    </Card>
  ) : null;

  if (rows.length === 0)
    return (
      <View testID="owed-empty">
        {(workers?.length ?? 0) > 0 ? (
          <EmptyState message={t("owedWorkers.empty")} />
        ) : (
          <EmptyState message={t("salaries.noWorkers")} />
        )}
        {settledRow}
      </View>
    );

  const total = owedAmount(owed.data?.total_owed);
  const asOf = owed.data?.as_of ?? "";
  const totalText = formatMoney(total);
  // The (i) of "Lương chưa trả" (S3-MOB-13; po.md §11.4 row 7): at the end of this total line,
  // its own 44 pt / 48 dp target outside every row. The parts come from the same answer as the
  // line (`by_month`), the result is the line's own amount string.
  const wages = owed.data
    ? wagesExplainer(owed.data, totalText, t)
    : { equation: { ok: false as const }, reading: "", notInSum: null };
  const figureName = t("explainer.wages.figure");
  const closeThen = (next?: () => void) => {
    explainerRef.current?.dismiss();
    next?.();
  };
  return (
    <View testID="owed-list">
      <Card radius={16}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            marginBottom: 4,
          }}
        >
          <Text
            testID="owed-total"
            accessibilityRole="header"
            style={{
              flex: 1,
              fontFamily: "Inter_600SemiBold",
              fontSize: 16,
              lineHeight: 22,
              color: tokens.ink,
              fontVariant: ["tabular-nums"],
            }}
          >
            {t("owedWorkers.totalLine", {
              amount: totalText,
              count: rows.length,
            })}
          </Text>
          <ExplainerTrigger
            testID="owed-total-explainer"
            name={figureName}
            color={tokens.ink}
            onPress={() => explainerRef.current?.present()}
          />
        </View>
        {rows.map((w: OwedWorker, index) => {
          const months = unpaidMonths(w);
          const caption =
            months.length === 1
              ? monthCaption(months[0], asOf)
              : t("owedWorkers.monthsUnpaid", { count: months.length });
          return (
            <OwedRow
              key={w.worker_id}
              testID={`owed-row-${w.worker_id}`}
              name={w.is_active ? w.name : inactive(w.name)}
              amount={formatMoney(owedAmount(w.owed))}
              caption={caption}
              first={index === 0}
              onPress={() => onOpenWorker(w.worker_id)}
            />
          );
        })}
      </Card>
      {settledRow}
      <ExplainerSheet
        ref={explainerRef}
        name={figureName}
        context={
          siteName ? `${siteName} · ${formatDate(asOf)}` : formatDate(asOf)
        }
        equation={wages.equation}
        reading={wages.reading}
        onRetry={() => void owed.refetch()}
      >
        {wages.notInSum ? (
          <ExplainerNote
            testID="explainer-wages-not-in-sum"
            label={t("explainer.notInSum")}
            text={wages.notInSum}
          />
        ) : null}
        {onOpenPayments ? (
          <ExplainerLink
            testID="explainer-wages-see-payments"
            label={t("explainer.wages.seePayments")}
            onPress={() => closeThen(onOpenPayments)}
          />
        ) : null}
      </ExplainerSheet>
    </View>
  );
}
