import { useColorScheme } from "nativewind";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { ChipRow } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { MonoMoney } from "@/components/ui/mono-money";
import { Card, EmptyState, ErrorState } from "@/components/ui/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import { monthTick } from "@/features/dashboard/overview-cards";
import { BankRemainingExplainer } from "@/features/explainer/bank-remaining-explainer";
import type { BankRemainingExplainerProps } from "@/features/explainer/bank-remaining-explainer";
import { purseCardState } from "@/features/invoices/expense-cards";
import type { ExpenseType } from "@/lib/dashboard/overview-metrics";
import {
  capitalizeFirst,
  formatDayMonth,
  formatMonth,
  formatMonthName,
} from "@/lib/format/date";
import {
  UNIT_SPACE,
  formatMoney,
  formatMoneyKiloParts,
  formatPercent,
} from "@/lib/format/money";
import { useLargeText } from "@/lib/hooks/use-large-text";
import {
  EXPENSE_PERIOD_ALL,
  barShare,
  columnSegments,
  shareOfTotal,
  type ExpenseChartMonth,
  type ExpenseChartPeriod,
  type ExpenseCharts,
} from "@/lib/invoices/expense-charts";
import { CHART, useTokens } from "@/theme/tokens";

/** Height of the tallest month column, at every text size. */
export const EXPENSE_CHART_BAR_MAX = 100;
/** A month column never gets narrower than this: with more months the chart scrolls sideways. */
export const EXPENSE_CHART_COLUMN_MIN = 76;
/** Up to this many months share the card's width on every phone; more scroll sideways. */
export const EXPENSE_CHART_FIT = 4;
/** A column's floor while the months fit: a full tap target, the count may take two lines. */
export const EXPENSE_CHART_COLUMN_FIT_MIN = 56;
/** A year's twelve columns share the card; from the large text sizes each keeps this width. */
export const EXPENSE_CHART_YEAR_COLUMN_LARGE = 44;
const BAR_WIDTH_MAX = 54;

/** Series colours of the charts (design spec §1.1): orange wages, blue materials, grey rest. */
function useSeriesColors(): Record<ExpenseType, string> {
  const chart =
    useColorScheme().colorScheme === "dark" ? CHART.dark : CHART.light;
  return { labor: chart.s1, materials_services: chart.s2, others: chart.s3 };
}

const TITLE = {
  fontFamily: "Inter_600SemiBold",
  fontSize: 16,
  lineHeight: 22,
} as const;
const BODY = {
  fontFamily: "Inter_400Regular",
  fontSize: 13,
  lineHeight: 18,
} as const;

function CardTitle({ children }: { children: ReactNode }) {
  const tokens = useTokens();
  return (
    <Text
      accessibilityRole="header"
      style={{ ...TITLE, color: tokens.ink, flexShrink: 1 }}
    >
      {children}
    </Text>
  );
}

function Note({ children, testID }: { children: ReactNode; testID?: string }) {
  const tokens = useTokens();
  return (
    <Text testID={testID} style={{ ...BODY, color: tokens.muted }}>
      {children}
    </Text>
  );
}

function Swatch({ color }: { color: string }) {
  return (
    <View
      style={{
        width: 10,
        height: 10,
        borderRadius: 3,
        backgroundColor: color,
      }}
    />
  );
}

/** A thin bar on a track with an outline, so an almost empty bar still reads in dark mode. */
function Track({ share, color }: { share: number; color: string }) {
  const tokens = useTokens();
  return (
    <View
      style={{
        height: 10,
        borderRadius: 5,
        borderWidth: 1,
        borderColor: tokens.line,
        backgroundColor: tokens.paper2,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          height: "100%",
          width: `${share}%`,
          minWidth: share > 0 ? 3 : 0,
          borderRadius: 5,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

/**
 * The purses as "Sổ chi" already shows them in its two cards: the screen hands over the very
 * numbers it gives those cards, and this view only prints them (`purseCardState` for what is
 * left, as the card does).
 */
export type ExpensePurseFigures = {
  company: {
    /** The company's name, when the answer carries it. */
    name?: string | null;
    released: number;
    /** Company-paid spend plus the cash handed to people, as on the purse card. */
    spent: number;
    /** Part of `spent` that is cash handed to people. */
    cashAdvanced: number;
  };
  personal: { released: number; spent: number };
  /** Spend that sits in neither purse; null when there is none. */
  unassigned: { count: number; spent: number } | null;
};

/**
 * The site's money as the home already shows it (hero and "Cần xử lý"): the screen hands over
 * the home's own numbers and this view prints them, nothing is worked out here.
 */
export type ExpenseSiteFigures = {
  /** "Còn lại để chi", the home hero's figure; null when the home shows "Đã chi" instead. */
  remaining: number | null;
  /** "Chưa giải ngân" (below 0: "Vượt quá"), the hero's bank line; null without a bank credit. */
  bankRemaining: number | null;
  /** What the (i) of "Chưa giải ngân" needs, as on the home; absent: no (i). */
  bankExplainer?: Omit<BankRemainingExplainerProps, "figureText" | "color">;
  /** "Lương chưa trả", the site's own figure (all months). */
  laborUnpaid: number;
  /** The whole after each figure (owner, 10/12): budget (or money in), bank credit, wages earned. */
  remainingTotal?: number | null;
  bankCredit?: number | null;
  laborEarned?: number | null;
};

type Props = {
  charts: ExpenseCharts | null;
  /** The purse block on top; null or absent: no block (nothing new for a role without it). */
  purses?: ExpensePurseFigures | null;
  /** The site's three figures under the purse block; null or absent: no card. */
  siteFigures?: ExpenseSiteFigures | null;
  /** A tap on a period chip; absent: no chips, the charts keep the period they were built on. */
  onPeriodChange?: (period: ExpenseChartPeriod) => void;
  /** "loading" while no answer is in; "error" when the list could not be read. */
  state: "ready" | "loading" | "error";
  /** The tab's own business day (`YYYY-MM-DD`): its month is "up to today". */
  today: string;
  onRetry: () => void;
  /** "Mở sổ ›": the ledger on that month. */
  onOpenMonth: (monthKey: string) => void;
  /** A type line: the ledger with that type's chip. */
  onOpenType: (type: ExpenseType) => void;
  /** The two refund tiles; undefined for a caller without the refunds page. */
  onOpenRefunds?: () => void;
};

/**
 * Chi phí › "Biểu đồ" (Sprint 5, drawing B-390): "Chi theo tháng" (rounded labels, the exact
 * amount on a tap, "Mở sổ ›"), "Đang chờ hoàn" (two tiles, never added up), "Chi theo loại",
 * "Quỹ nào trả cho việc gì" and "Chi nhiều nhất cho ai". Every figure comes from
 * `buildExpenseCharts`; this view adds nothing up.
 */
export function ExpenseChartsView({
  charts,
  purses,
  siteFigures,
  onPeriodChange,
  state,
  today,
  onRetry,
  onOpenMonth,
  onOpenType,
  onOpenRefunds,
}: Props) {
  const { t } = useTranslation();
  if (state === "error")
    return (
      <View testID="expense-charts-error">
        <ErrorState
          message={t("expenseCharts.error")}
          retryLabel={t("common.retry")}
          onRetry={onRetry}
        />
      </View>
    );
  if (state === "loading" || !charts) return <ChartsSkeleton />;
  if (charts.empty)
    return (
      <View testID="expense-charts-empty" style={{ gap: 14 }}>
        {/* Money can be in a purse before the first expense is written. */}
        {purses ? <PurseBalanceCard purses={purses} /> : null}
        {siteFigures ? <SiteFiguresCard figures={siteFigures} /> : null}
        <EmptyState message={t("expenseCharts.empty")} />
      </View>
    );
  return (
    <View testID="expense-charts" style={{ gap: 14 }}>
      {purses ? <PurseBalanceCard purses={purses} /> : null}
      {siteFigures ? <SiteFiguresCard figures={siteFigures} /> : null}
      <MonthsCard
        // A period starts with no column tapped and its own scroll position.
        key={charts.period}
        charts={charts}
        today={today}
        onOpenMonth={onOpenMonth}
        onPeriodChange={onPeriodChange}
      />
      <RefundsCard charts={charts} onOpenRefunds={onOpenRefunds} />
      <TypesCard charts={charts} onOpenType={onOpenType} />
      <PursesCard charts={charts} />
      {charts.suppliers.length > 0 ? <SuppliersCard charts={charts} /> : null}
    </View>
  );
}

/** "Năm 2026" under the title of a card that follows the period; nothing on the whole site. */
function PeriodNote({
  charts,
  testID,
}: {
  charts: ExpenseCharts;
  testID: string;
}) {
  const { t } = useTranslation();
  if (charts.period === EXPENSE_PERIOD_ALL) return null;
  return (
    <Note testID={testID}>
      {t("expenseCharts.periodYear", { year: charts.period })}
    </Note>
  );
}

function MonthsCard({
  charts,
  today,
  onOpenMonth,
  onPeriodChange,
}: {
  charts: ExpenseCharts;
  today: string;
  onOpenMonth: (monthKey: string) => void;
  onPeriodChange?: (period: ExpenseChartPeriod) => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const colors = useSeriesColors();
  const large = useLargeText();
  const scroll = useRef<ScrollView>(null);
  const [tapped, setTapped] = useState<string | null>(null);
  const max = Math.max(0, ...charts.months.map((m) => m.total));
  // A year: twelve columns in the card, "T1" to "T12" under them, the amount on a tap.
  const year = charts.period !== EXPENSE_PERIOD_ALL;
  const currentKey = today.slice(0, 7);
  const selected = charts.months.find((m) => m.key === tapped) ?? null;
  // "Tháng 12" while the columns stay inside one year, "Tháng 12 năm 2026" once they do not.
  const oneYear =
    charts.months[0].key.slice(0, 4) ===
    charts.months[charts.months.length - 1].key.slice(0, 4);
  const monthName = (key: string) =>
    capitalizeFirst(oneYear ? formatMonthName(key) : formatMonth(key));
  const spendCount = (count: number) => t("expenses.spendCount", { count });
  const labelStyle = (on: boolean) =>
    ({
      fontFamily: "Inter_600SemiBold",
      fontSize: 13,
      lineHeight: 18,
      color: tokens.ink,
      textAlign: "center",
      textDecorationLine: on ? "underline" : "none",
    }) as const;
  const tickStyle = (on: boolean, size: 12 | 13) =>
    ({
      fontFamily: on ? "Inter_600SemiBold" : "Inter_400Regular",
      fontSize: size,
      lineHeight: 18,
      color: on ? tokens.ink : tokens.muted,
      textAlign: "center",
    }) as const;
  const column = {
    flex: 1,
    minWidth: year
      ? large
        ? EXPENSE_CHART_YEAR_COLUMN_LARGE
        : 0
      : charts.months.length > EXPENSE_CHART_FIT
        ? EXPENSE_CHART_COLUMN_MIN
        : EXPENSE_CHART_COLUMN_FIT_MIN,
  } as const;

  return (
    <Card radius={20} elevated testID="expense-chart-months">
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "baseline",
          justifyContent: "space-between",
          columnGap: 12,
        }}
      >
        <CardTitle>{t("expenseCharts.byMonth")}</CardTitle>
        <MonoMoney
          testID="expense-chart-total"
          text={formatMoney(charts.total)}
          size={15}
          className="font-mono-semibold leading-[22px] text-ink"
        />
      </View>
      <Note testID="expense-chart-caption">
        {year
          ? t("expenseCharts.yearCaption", {
              year: charts.period,
              spend: spendCount(charts.count),
            })
          : t("expenseCharts.wholeSite", { spend: spendCount(charts.count) })}
      </Note>
      {onPeriodChange && charts.years.length > 0 ? (
        <View style={{ marginTop: 6 }}>
          <ChipRow<ExpenseChartPeriod>
            testID="expense-chart-period"
            value={charts.period}
            onChange={onPeriodChange}
            options={[
              {
                value: EXPENSE_PERIOD_ALL,
                label: t("expenseCharts.periodAll"),
              },
              ...charts.years.map((value) => ({ value, label: value })),
            ]}
          />
        </View>
      ) : null}

      {/* Four months fill the card; more scroll sideways and open on the newest. A year's
          twelve share the card and start on January. */}
      <ScrollView
        ref={scroll}
        horizontal
        testID="expense-chart-scroll"
        showsHorizontalScrollIndicator={false}
        alwaysBounceHorizontal={false}
        overScrollMode="never"
        style={{ marginTop: 12 }}
        contentContainerStyle={{ flexGrow: 1, flexDirection: "column" }}
        onContentSizeChange={() => {
          if (!year) scroll.current?.scrollToEnd({ animated: false });
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "stretch",
            borderBottomWidth: 1,
            borderBottomColor: tokens.lineStrong,
          }}
        >
          {charts.months.map((month) => {
            const on = month.key === tapped;
            const parts = formatMoneyKiloParts(Math.max(0, month.total));
            return (
              <Pressable
                key={month.key}
                testID={`expense-chart-col-${month.key}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t("expenseCharts.column", {
                  month: monthName(month.key),
                  amount: formatMoney(month.total),
                  spend: spendCount(month.count),
                })}
                accessibilityHint={t("expenseCharts.columnHint")}
                onPress={() => setTapped(month.key)}
                className="active:opacity-70"
                style={{
                  ...column,
                  minHeight: BUTTON_MIN_HEIGHT.sm,
                  alignItems: "center",
                  justifyContent: "flex-end",
                  paddingHorizontal: year ? 2 : 5,
                }}
              >
                {year ? null : large && parts ? (
                  <View testID={`expense-chart-label-${month.key}`}>
                    <Text style={labelStyle(on)}>{parts.number}</Text>
                    <Text style={labelStyle(on)}>{parts.unit}</Text>
                  </View>
                ) : (
                  <Text
                    testID={`expense-chart-label-${month.key}`}
                    style={labelStyle(on)}
                  >
                    {parts ? `${parts.number}${UNIT_SPACE}${parts.unit}` : ""}
                  </Text>
                )}
                <View
                  style={{
                    marginTop: 4,
                    width: "100%",
                    maxWidth: BAR_WIDTH_MAX,
                    flexDirection: "column-reverse",
                    gap: 2,
                  }}
                >
                  {columnSegments(month, max, EXPENSE_CHART_BAR_MAX).map(
                    (segment, index, all) => (
                      <View
                        key={segment.type}
                        style={{
                          height: segment.height,
                          backgroundColor: colors[segment.type],
                          borderTopLeftRadius: index === all.length - 1 ? 4 : 0,
                          borderTopRightRadius:
                            index === all.length - 1 ? 4 : 0,
                        }}
                      />
                    ),
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: "row", marginTop: 5 }}>
          {charts.months.map((month) => {
            const on = month.key === tapped;
            return (
              // The same tap as the column above; a screen reader meets the column only.
              <Pressable
                key={month.key}
                testID={`expense-chart-tick-${month.key}`}
                accessible={false}
                importantForAccessibility="no"
                onPress={() => setTapped(month.key)}
                style={column}
              >
                <Text style={tickStyle(on, year ? 12 : 13)}>
                  {year
                    ? t("expenseCharts.monthTick", {
                        n: Number(month.key.slice(5, 7)),
                      })
                    : monthTick(month.key)}
                </Text>
                {/* Regular weight tapped or not, so a tap never re-wraps the line; on a
                    narrow phone "30 khoản chi" takes two lines instead of touching its
                    neighbour. A year's column has no room for it: the tap says it. */}
                {year ? null : (
                  <Text
                    style={{
                      ...tickStyle(false, 12),
                      color: on ? tokens.ink : tokens.muted,
                      paddingHorizontal: 2,
                    }}
                  >
                    {spendCount(month.count)}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {selected ? (
        <TappedMonth
          month={selected}
          name={monthName(selected.key)}
          upTo={
            selected.key === currentKey
              ? t("expenseCharts.upTo", { date: formatDayMonth(today) })
              : null
          }
          spend={spendCount(selected.count)}
          // A year's columns are narrower than a finger: once one is tapped, two arrows
          // of full size move to the month before or after.
          step={
            year
              ? (() => {
                  const index = charts.months.findIndex(
                    (m) => m.key === selected.key,
                  );
                  const before = charts.months[index - 1];
                  const after = charts.months[index + 1];
                  return {
                    prev: before ? () => setTapped(before.key) : undefined,
                    next: after ? () => setTapped(after.key) : undefined,
                  };
                })()
              : undefined
          }
          // A month of the year that has not come yet has no page in the ledger.
          onOpen={
            selected.key <= charts.lastMonthKey
              ? () => onOpenMonth(selected.key)
              : undefined
          }
        />
      ) : null}
      <View style={{ marginTop: 8 }}>
        <Note testID="expense-chart-note">
          {t(year ? "expenseCharts.yearNote" : "expenseCharts.roundedNote")}
        </Note>
      </View>
      <View
        style={{
          marginTop: 10,
          flexDirection: "row",
          flexWrap: "wrap",
          columnGap: 14,
          rowGap: 6,
        }}
      >
        {charts.byType.map(({ type }) => (
          <View
            key={type}
            style={{ flexDirection: "row", alignItems: "center", columnGap: 6 }}
          >
            <Swatch color={colors[type]} />
            <Text style={{ ...BODY, color: tokens.muted }}>
              {t(`invoices.types.${type}`)}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** The exact amount of the tapped column, to the cent, and the way to its rows. */
function TappedMonth({
  month,
  name,
  upTo,
  spend,
  step,
  onOpen,
}: {
  month: ExpenseChartMonth;
  name: string;
  upTo: string | null;
  spend: string;
  /** A year's view: the month before and after; an end of the year has no arrow to press. */
  step?: { prev?: () => void; next?: () => void };
  /** "Mở sổ ›"; absent for a month the ledger cannot open. */
  onOpen?: () => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  // The link stays beside the amount; at large text sizes it goes under it, never off the box.
  const large = useLargeText();
  return (
    <View
      testID="expense-chart-tapped"
      accessibilityLiveRegion="polite"
      style={{
        marginTop: 12,
        flexDirection: "row",
        flexWrap: large ? "wrap" : "nowrap",
        alignItems: "center",
        justifyContent: "space-between",
        columnGap: step ? 2 : 10,
        paddingLeft: step ? 0 : 12,
        paddingRight: 4,
        borderWidth: 1,
        borderColor: tokens.lineStrong,
        borderRadius: 12,
        backgroundColor: tokens.paper2,
      }}
    >
      {step ? (
        <StepArrow
          testID="expense-chart-prev-month"
          icon="chevron-left"
          label={t("expenseCharts.prevMonth")}
          onPress={step.prev}
        />
      ) : null}
      <View style={{ flexShrink: 1, minWidth: 0, paddingVertical: 8 }}>
        <Text
          style={{
            fontFamily: "Inter_400Regular",
            fontSize: 14,
            lineHeight: 20,
            color: tokens.ink,
          }}
        >
          {/* With the arrows the box follows them, not a tap: the month alone. */}
          {step ? null : `${t("expenseCharts.tappedLead")} `}
          <Text style={{ fontFamily: "Inter_600SemiBold" }}>{name}</Text>
          {upTo ? ` · ${upTo}` : ""}
        </Text>
        <Text
          style={{
            fontFamily: "Inter_400Regular",
            fontSize: 14,
            lineHeight: 20,
            color: tokens.ink,
          }}
        >
          <MonoMoney
            testID="expense-chart-tapped-amount"
            text={formatMoney(month.total)}
            size={14}
            className="font-mono-semibold"
          />
          {` · ${spend}`}
        </Text>
      </View>
      {step ? (
        <StepArrow
          testID="expense-chart-next-month"
          icon="chevron-right"
          label={t("expenseCharts.nextMonth")}
          onPress={step.next}
        />
      ) : null}
      {onOpen ? (
        <Pressable
          testID="expense-chart-open-ledger"
          accessibilityRole="button"
          accessibilityLabel={t("expenseCharts.openLedgerA11y", {
            month: name,
          })}
          onPress={onOpen}
          className="active:opacity-60"
          style={{
            minHeight: BUTTON_MIN_HEIGHT.sm,
            minWidth: BUTTON_MIN_HEIGHT.sm,
            paddingHorizontal: 8,
            alignItems: "center",
            justifyContent: "center",
            marginLeft: "auto",
          }}
        >
          <Text
            style={{
              fontFamily: "Inter_600SemiBold",
              fontSize: 14,
              lineHeight: 20,
              color: tokens.accentInk,
            }}
          >
            {t("expenseCharts.openLedger")} ›
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One arrow of the tapped box: a full-size target; greyed and silent at an end of the year. */
function StepArrow({
  testID,
  icon,
  label,
  onPress,
}: {
  testID: string;
  icon: "chevron-left" | "chevron-right";
  label: string;
  onPress?: () => void;
}) {
  const tokens = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      className="active:opacity-60"
      style={{
        minHeight: BUTTON_MIN_HEIGHT.sm,
        minWidth: BUTTON_MIN_HEIGHT.sm,
        alignItems: "center",
        justifyContent: "center",
        opacity: onPress ? 1 : 0.35,
      }}
    >
      <Icon name={icon} size={20} color={tokens.ink} />
    </Pressable>
  );
}

/**
 * "Tiền còn lại trong quỹ": per purse, what is left (the purse card's own figure), the money
 * that came in, what was spent and, for the company, the cash advanced inside that spend.
 */
function PurseBalanceCard({ purses }: { purses: ExpensePurseFigures }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const rows = [
    {
      key: "company",
      name: t(PURSE_NAME.company),
      detail: purses.company.name ?? null,
      released: purses.company.released,
      spent: purses.company.spent,
      cashAdvanced: purses.company.cashAdvanced,
    },
    {
      key: "personal",
      name: t(PURSE_NAME.personal),
      detail: null,
      released: purses.personal.released,
      spent: purses.personal.spent,
      cashAdvanced: 0,
    },
  ];
  return (
    <Card radius={20} elevated testID="expense-chart-balance">
      <CardTitle>{t("expenseCharts.purseTitle")}</CardTitle>
      <View style={{ marginTop: 4 }}>
        {rows.map((row, index) => {
          const purse = purseCardState(row.released, row.spent);
          const status = purse.unfunded
            ? `${t("invoices.summary.spentLower")} · ${t("invoices.summary.unfunded")}`
            : purse.over
              ? t("invoices.summary.overLower")
              : t("invoices.summary.left");
          const negative = purse.unfunded || purse.over;
          return (
            <View
              key={row.key}
              testID={`expense-chart-balance-${row.key}`}
              style={{
                paddingVertical: 8,
                gap: 4,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: tokens.line,
              }}
            >
              <Text
                style={{
                  fontFamily: "Inter_600SemiBold",
                  fontSize: 14,
                  lineHeight: 20,
                  color: tokens.ink,
                }}
              >
                {row.name}
                {row.detail ? (
                  <Text
                    style={{
                      fontFamily: "Inter_400Regular",
                      fontSize: 13,
                      color: tokens.muted,
                    }}
                  >
                    {` · ${row.detail}`}
                  </Text>
                ) : null}
              </Text>
              <View
                accessible
                accessibilityLabel={`${purse.figure} ${status}`}
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "baseline",
                  columnGap: 8,
                }}
              >
                <MonoMoney
                  testID={`expense-chart-balance-${row.key}-left`}
                  text={purse.figure}
                  size={22}
                  className="font-mono-semibold leading-[30px]"
                  style={{ color: negative ? tokens.negativeInk : tokens.ink }}
                />
                <Text
                  testID={`expense-chart-balance-${row.key}-status`}
                  style={{
                    ...BODY,
                    color: negative ? tokens.negativeInk : tokens.muted,
                  }}
                >
                  {status}
                </Text>
              </View>
              <MoneyRow
                testID={`expense-chart-balance-${row.key}-released`}
                label={t("invoices.summary.released")}
                amount={formatMoney(row.released)}
              />
              <MoneyRow
                testID={`expense-chart-balance-${row.key}-spent`}
                label={t("invoices.summary.spent")}
                amount={formatMoney(row.spent)}
              />
              {row.cashAdvanced > 0 ? (
                <MoneyRow
                  testID={`expense-chart-balance-${row.key}-cash`}
                  indent
                  label={t("expenseCharts.purseCashAdvance")}
                  amount={formatMoney(row.cashAdvanced)}
                />
              ) : null}
            </View>
          );
        })}
      </View>
      {purses.unassigned ? (
        <View style={{ marginTop: 4 }}>
          <NoteWithAmount
            testID="expense-chart-balance-no-purse"
            amount={formatMoney(purses.unassigned.spent)}
            text={(amount) =>
              t("invoices.summary.noPurseSpend", {
                count: purses.unassigned?.count ?? 0,
                amount,
              })
            }
          />
        </View>
      ) : null}
    </Card>
  );
}

/**
 * A note that holds an amount: the sentence in the text face, the amount drawn by MonoMoney as
 * every other amount of the view. In the text face the space between the groups of three is
 * hair-thin and "1 861,20 €" read "1861,20 €" (owner, 09/12/2026). Same characters as before.
 */
function NoteWithAmount({
  amount,
  text,
  testID,
}: {
  /** The amount as formatMoney wrote it. */
  amount: string;
  /** The sentence around it, in the language shown. */
  text: (amount: string) => string;
  testID: string;
}) {
  const tokens = useTokens();
  const sentence = text(amount);
  const at = sentence.lastIndexOf(amount);
  if (at < 0) return <Note testID={testID}>{sentence}</Note>;
  return (
    <Text testID={testID} style={{ ...BODY, color: tokens.muted }}>
      {sentence.slice(0, at)}
      <MonoMoney
        testID={`${testID}-amount`}
        text={amount}
        size={BODY.fontSize}
        className="font-mono"
      />
      {sentence.slice(at + amount.length)}
    </Text>
  );
}

/**
 * "Số liệu công trình": the three figures the home shows for the site, under the purses, for
 * the caller who sees them there (owner, admin). "Chưa giải ngân" keeps its (i) and its sheet.
 */
function SiteFiguresCard({ figures }: { figures: ExpenseSiteFigures }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const bank = figures.bankRemaining;
  const bankText = bank === null ? null : formatMoney(Math.abs(bank));
  const rows: {
    key: string;
    label: string;
    amount: string;
    negative: boolean;
    trigger?: ReactNode;
    total?: string | null;
  }[] = [
    ...(figures.remaining !== null
      ? [
          {
            key: "remaining",
            label: t("dashboard.remainingToSpend"),
            amount: formatMoney(figures.remaining),
            negative: figures.remaining < 0,
            total:
              figures.remainingTotal != null
                ? formatMoney(figures.remainingTotal)
                : null,
          },
        ]
      : []),
    ...(bank !== null && bankText
      ? [
          {
            key: "bank",
            // Drawn above the credit: "Vượt quá" and the amount over, as on the home.
            label:
              bank < 0
                ? t("dashboard.bankRelease.overDrawn")
                : t("dashboard.overview.bankRemaining"),
            amount: bankText,
            negative: false,
            total:
              figures.bankCredit != null
                ? formatMoney(figures.bankCredit)
                : null,
            trigger: figures.bankExplainer ? (
              <BankRemainingExplainer
                {...figures.bankExplainer}
                figureText={bankText}
                color={tokens.muted}
              />
            ) : undefined,
          },
        ]
      : []),
    {
      key: "labor",
      label: t("dashboard.overview.unpaid"),
      amount: formatMoney(figures.laborUnpaid),
      negative: false,
      total:
        figures.laborEarned != null ? formatMoney(figures.laborEarned) : null,
    },
  ];
  return (
    <Card radius={20} elevated testID="expense-chart-site">
      <CardTitle>{t("expenseCharts.siteTitle")}</CardTitle>
      <View style={{ marginTop: 6 }}>
        {rows.map((row, index) => (
          <View
            key={row.key}
            testID={`expense-chart-site-${row.key}`}
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              columnGap: 10,
              paddingVertical: 7,
              borderTopWidth: index === 0 ? 0 : 1,
              borderTopColor: tokens.line,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                flexShrink: 1,
              }}
            >
              <Text
                style={{
                  fontFamily: "Inter_400Regular",
                  fontSize: 14,
                  lineHeight: 20,
                  color: tokens.ink,
                  flexShrink: 1,
                }}
              >
                {row.label}
              </Text>
              {/* The (i) keeps its whole touch target; the line keeps the height of the
                  others (the target hangs over the lines around it, which are not tappable). */}
              {row.trigger ? (
                <View
                  testID={`expense-chart-site-${row.key}-explainer`}
                  style={SITE_TRIGGER}
                >
                  {row.trigger}
                </View>
              ) : null}
            </View>
            <View style={{ marginLeft: "auto", alignItems: "flex-end" }}>
              <MonoMoney
                testID={`expense-chart-site-${row.key}-amount`}
                text={row.amount}
                size={15}
                className="font-mono-semibold leading-[20px]"
                style={{
                  color: row.negative ? tokens.negativeInk : tokens.ink,
                }}
              />
              {row.total ? (
                <Text
                  testID={`expense-chart-site-${row.key}-total`}
                  style={{
                    fontFamily: "Inter_400Regular",
                    fontSize: 13,
                    lineHeight: 18,
                    color: tokens.muted,
                  }}
                >
                  / <MonoMoney text={row.total} size={13} />
                </Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** The (i) of a line of "Số liệu công trình": counted 20 high and 28 wide in its line. */
const SITE_TRIGGER = {
  marginVertical: -(BUTTON_MIN_HEIGHT.sm - 20) / 2,
  marginLeft: -6,
  marginRight: -(BUTTON_MIN_HEIGHT.sm - 6 - 28),
} as const;

function RefundsCard({
  charts,
  onOpenRefunds,
}: {
  charts: ExpenseCharts;
  onOpenRefunds?: () => void;
}) {
  const { t } = useTranslation();
  const tiles = [
    {
      id: "company",
      label: t("homeNeedsAction.companyRefund"),
      figure: charts.companyRefund,
    },
    {
      id: "bank",
      label: t("homeNeedsAction.bankRefund"),
      figure: charts.bankRefund,
    },
  ];
  return (
    <Card radius={20} elevated testID="expense-chart-refunds">
      <CardTitle>{t("expenseCharts.pending")}</CardTitle>
      <View
        style={{
          marginTop: 10,
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        {tiles.map((tile) => (
          <RefundTile
            key={tile.id}
            testID={`expense-chart-refund-${tile.id}`}
            label={tile.label}
            count={t("expenses.itemsCount", { count: tile.figure.count })}
            amount={formatMoney(tile.figure.total)}
            onPress={tile.figure.count > 0 ? onOpenRefunds : undefined}
          />
        ))}
      </View>
      <View style={{ marginTop: 8 }}>
        <Note testID="expense-chart-refunds-note">
          {t("expenseCharts.notSummed")}
        </Note>
      </View>
    </Card>
  );
}

function RefundTile({
  testID,
  label,
  count,
  amount,
  onPress,
}: {
  testID: string;
  label: string;
  count: string;
  amount: string;
  onPress?: () => void;
}) {
  const tokens = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${label}, ${count}, ${amount}`}
      disabled={!onPress}
      onPress={onPress}
      className="active:opacity-70"
      style={{
        flexGrow: 1,
        flexBasis: 130,
        minHeight: BUTTON_MIN_HEIGHT.sm,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderWidth: 1,
        borderColor: tokens.line,
        borderRadius: 12,
        backgroundColor: tokens.card,
      }}
    >
      <Text
        style={{
          fontFamily: "Inter_600SemiBold",
          fontSize: 13,
          lineHeight: 18,
          color: tokens.ink,
        }}
      >
        {label}
      </Text>
      <Text style={{ ...BODY, color: tokens.muted }}>{count}</Text>
      <MonoMoney
        testID={`${testID}-amount`}
        text={amount}
        size={17}
        className="font-mono-semibold leading-[24px] text-ink"
        style={{ marginTop: 2 }}
      />
    </Pressable>
  );
}

function TypesCard({
  charts,
  onOpenType,
}: {
  charts: ExpenseCharts;
  onOpenType: (type: ExpenseType) => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const colors = useSeriesColors();
  const max = Math.max(0, ...charts.byType.map((row) => row.total));
  const others = charts.byType.find((row) => row.type === "others");
  const shareText = (total: number) => {
    const share = shareOfTotal(total, charts.total);
    if (share === null) return null;
    return share === "below-one"
      ? t("expenseCharts.shareBelowOne")
      : formatPercent(share);
  };
  return (
    <Card radius={20} elevated testID="expense-chart-types">
      <CardTitle>{t("expenseCharts.byType")}</CardTitle>
      <PeriodNote charts={charts} testID="expense-chart-types-period" />
      <View style={{ marginTop: 6 }}>
        {charts.byType.map((row) => {
          const share = shareText(row.total);
          const detail = [
            t("expenses.spendCount", { count: row.count }),
            ...(share ? [share] : []),
          ].join(" · ");
          return (
            <Pressable
              key={row.type}
              testID={`expense-chart-type-${row.type}`}
              accessibilityRole="button"
              accessibilityLabel={`${t(`invoices.types.${row.type}`)}, ${detail}, ${formatMoney(row.total)}`}
              accessibilityHint={t("expenseCharts.typeHint")}
              onPress={() => onOpenType(row.type)}
              className="active:opacity-70"
              style={{
                minHeight: BUTTON_MIN_HEIGHT.sm,
                paddingVertical: 5,
                justifyContent: "center",
                gap: 5,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  columnGap: 10,
                }}
              >
                <View style={{ flexShrink: 1 }}>
                  <Text
                    style={{
                      fontFamily: "Inter_500Medium",
                      fontSize: 14,
                      lineHeight: 20,
                      color: tokens.ink,
                    }}
                  >
                    {t(`invoices.types.${row.type}`)}
                  </Text>
                  <Text
                    testID={`expense-chart-type-${row.type}-detail`}
                    style={{ ...BODY, color: tokens.muted }}
                  >
                    {detail}
                  </Text>
                </View>
                <MonoMoney
                  testID={`expense-chart-type-${row.type}-amount`}
                  text={formatMoney(row.total)}
                  size={14}
                  className="font-mono-semibold leading-[20px] text-ink"
                  style={{ marginLeft: "auto" }}
                />
              </View>
              <Track
                share={barShare(row.total, max)}
                color={colors[row.type]}
              />
            </Pressable>
          );
        })}
      </View>
      {others && charts.cashAdvanceCount > 0 ? (
        <View style={{ marginTop: 6 }}>
          <Note testID="expense-chart-others-note">
            {t("expenseCharts.othersNote", {
              rows: others.count + charts.cashAdvanceCount,
              spend: t("expenses.spendCount", { count: others.count }),
              advances: t("expenseCharts.cashAdvances", {
                count: charts.cashAdvanceCount,
              }),
            })}
          </Note>
        </View>
      ) : null}
    </Card>
  );
}

const PURSE_NAME = {
  company: "explainer.site.purseCompanyName",
  personal: "explainer.site.pursePersonalName",
  unassigned: "explainer.site.purseNoneName",
} as const;

/** The type × purse table as a list: four money columns with cents do not fit a phone. */
function PursesCard({ charts }: { charts: ExpenseCharts }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const colors = useSeriesColors();
  return (
    <Card radius={20} elevated testID="expense-chart-purses">
      <CardTitle>{t("expenseCharts.byPurse")}</CardTitle>
      <PeriodNote charts={charts} testID="expense-chart-purses-period" />
      <View style={{ marginTop: 4 }}>
        {charts.purses.map((purse, index) => (
          <View
            key={purse.key}
            testID={`expense-chart-purse-${purse.key}`}
            style={{
              paddingVertical: 8,
              gap: 4,
              borderTopWidth: index === 0 ? 0 : 1,
              borderTopColor: tokens.line,
            }}
          >
            <MoneyRow
              strong
              label={
                <>
                  <Text style={{ fontFamily: "Inter_600SemiBold" }}>
                    {t(PURSE_NAME[purse.key])}
                  </Text>
                  <Text style={{ color: tokens.muted, fontSize: 13 }}>
                    {` · ${t("expenses.spendCount", { count: purse.count })}`}
                  </Text>
                </>
              }
              amount={formatMoney(purse.total)}
            />
            {purse.types.map((row) => (
              <MoneyRow
                key={row.type}
                testID={`expense-chart-purse-${purse.key}-${row.type}`}
                swatch={colors[row.type]}
                label={`${t(`invoices.types.${row.type}`)} · ${t("expenses.itemsCount", { count: row.count })}`}
                amount={formatMoney(row.total)}
              />
            ))}
          </View>
        ))}
      </View>
    </Card>
  );
}

/** A label and its amount; the amount goes under the label when both do not fit one line. */
function MoneyRow({
  label,
  amount,
  swatch,
  strong = false,
  indent = false,
  testID,
}: {
  label: ReactNode;
  amount: string;
  swatch?: string;
  strong?: boolean;
  /** A part of the line above ("gồm …"): set in, in the muted colour. */
  indent?: boolean;
  testID?: string;
}) {
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 10,
        paddingLeft: swatch || indent ? 12 : 0,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          columnGap: 6,
          flexShrink: 1,
        }}
      >
        {swatch ? <Swatch color={swatch} /> : null}
        <Text
          style={{
            fontFamily: "Inter_400Regular",
            fontSize: 14,
            lineHeight: 20,
            color: indent ? tokens.muted : tokens.ink,
            flexShrink: 1,
          }}
        >
          {label}
        </Text>
      </View>
      <MonoMoney
        text={amount}
        size={14}
        className={`${strong ? "font-mono-semibold" : "font-mono"} leading-[20px]`}
        style={{
          marginLeft: "auto",
          color: indent ? tokens.muted : tokens.ink,
        }}
      />
    </View>
  );
}

function SuppliersCard({ charts }: { charts: ExpenseCharts }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const colors = useSeriesColors();
  const max = Math.max(0, ...charts.suppliers.map((row) => row.total));
  return (
    <Card radius={20} elevated testID="expense-chart-suppliers">
      <CardTitle>{t("expenseCharts.bySupplier")}</CardTitle>
      <Note>
        {t("expenseCharts.supplierCaption", { count: charts.suppliers.length })}
        {charts.period === EXPENSE_PERIOD_ALL
          ? ""
          : ` ${t("expenseCharts.periodYear", { year: charts.period })}.`}
      </Note>
      <View style={{ marginTop: 8, gap: 10 }}>
        {charts.suppliers.map((row, index) => (
          <View
            key={row.name}
            testID={`expense-chart-supplier-${index}`}
            style={{ gap: 4 }}
          >
            <MoneyRow
              strong
              label={
                <>
                  <Text style={{ fontFamily: "Inter_500Medium" }}>
                    {row.name}
                  </Text>
                  <Text style={{ color: tokens.muted, fontSize: 13 }}>
                    {` · ${t("expenses.itemsCount", { count: row.count })}`}
                  </Text>
                </>
              }
              amount={formatMoney(row.total)}
            />
            <Track
              share={barShare(row.total, max)}
              color={colors.materials_services}
            />
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Grey blocks of the final size; the ledger loads on its own on the other view. */
function ChartsSkeleton() {
  const bars = [112, 104, 70, 18];
  return (
    <View
      testID="expense-charts-loading"
      accessibilityState={{ busy: true }}
      style={{ gap: 14 }}
    >
      <Card radius={20} elevated>
        <Skeleton width="60%" height={18} />
        <View
          style={{
            marginTop: 16,
            flexDirection: "row",
            alignItems: "flex-end",
          }}
        >
          {bars.map((height, index) => (
            <View key={index} style={{ flex: 1, alignItems: "center", gap: 6 }}>
              <Skeleton width={44} height={14} />
              <Skeleton width={BAR_WIDTH_MAX} height={height} radius={2} />
            </View>
          ))}
        </View>
        <Skeleton width="100%" height={14} style={{ marginTop: 16 }} />
      </Card>
      <Card radius={20} elevated>
        <Skeleton width="45%" height={18} />
        <View style={{ marginTop: 12, flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Skeleton width="100%" height={84} radius={12} />
          </View>
          <View style={{ flex: 1 }}>
            <Skeleton width="100%" height={84} radius={12} />
          </View>
        </View>
      </Card>
    </View>
  );
}
