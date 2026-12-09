import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { OfflineNote } from "@/components/ui/offline-note";
import { Card, ErrorState } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  expenseTypeColor,
  monthTick,
} from "@/features/dashboard/overview-cards";
import {
  WEAK_NETWORK_MS,
  fourMonthCardState,
  type FourMonthCardState,
  type FourMonthSpend,
} from "@/lib/dashboard/four-month-spend";
import type { ExpenseType } from "@/lib/dashboard/overview-metrics";
import { formatDate, parisDayKey, toIsoDate } from "@/lib/format/date";
import {
  UNIT_SPACE,
  formatMoney,
  formatMoneyKiloParts,
} from "@/lib/format/money";
import { useLargeText } from "@/lib/hooks/use-large-text";
import { ApiError } from "@/lib/query/api-error";
import { useTokens } from "@/theme/tokens";

/** Height of the tallest column (D2 `home-bottom`: bars 164 high, at every text size). */
export const FOUR_MONTH_BAR_MAX = 164;
const BAR_WIDTH = 28;
// Bottom to top, as drawn: wages, then materials and services, then the rest.
const STACK: ExpenseType[] = ["labor", "materials_services", "others"];

/** "09/2026": the month in full, the same in every language (po.md §17.2 rule 4). */
function monthSlashYear(key: string): string {
  return `${key.slice(5, 7)}/${key.slice(0, 4)}`;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
/** "07:42": the phone's own clock time of the figures shown. */
function clockTime(epochMs: number): string {
  const d = new Date(epochMs);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** The query fields the card's state reads (React Query's result of `useInvoices`). */
export interface FourMonthQuery {
  data: unknown;
  dataUpdatedAt: number;
  errorUpdatedAt: number;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  refetch: () => unknown;
}

/**
 * The card's state from the home's own invoice query and the home's business day. A request
 * running for more than 10 s counts as a weak network; another day's figures are never shown,
 * and when nothing is on its way they are asked for again once (not in a loop after a failure).
 */
export function useFourMonthCardState(
  query: FourMonthQuery,
  today: string,
): FourMonthCardState {
  // One timer per request: a request ends when either time stamp moves.
  const request = `${query.dataUpdatedAt}:${query.errorUpdatedAt}`;
  const [slowRequest, setSlowRequest] = useState<string | null>(null);
  useEffect(() => {
    if (!query.isFetching) return;
    const timer = setTimeout(() => setSlowRequest(request), WEAK_NETWORK_MS);
    return () => clearTimeout(timer);
  }, [query.isFetching, request]);
  const hasData = query.data != null;
  const loadedDay =
    hasData && query.dataUpdatedAt > 0
      ? parisDayKey(new Date(query.dataUpdatedAt).toISOString())
      : null;
  const stale =
    hasData && loadedDay !== today && !query.isFetching && !query.isError;
  const { refetch } = query;
  useEffect(() => {
    if (stale) void refetch();
  }, [stale, refetch]);
  return fourMonthCardState({
    hasData,
    loadedAt: query.dataUpdatedAt,
    loadedDay,
    today,
    failed: query.isError,
    networkFailure: query.isError && !(query.error instanceof ApiError),
    slow: query.isFetching && slowRequest === request,
  });
}

/**
 * S3-MOB-14, card "Chi 4 tháng" (po.md §17.9, §11.4 row 8, §11.5 W3-4; D2 `home-bottom` wave 3):
 * the header row "Xem bảng" (the whole row, 48 high), the period line, four columns in k€
 * (number and "k€" on two lines from text size 1.3, no cap), the legend in full amounts as plain
 * text, and "Cộng 4 tháng = Đã chi …" only when both agree to the cent. The figures come from
 * `buildFourMonthSpend` (one builder, the hero's own "Đã chi"); this card adds nothing up.
 */
export function FourMonthSpendCard({
  state,
  spend,
  referenceDate,
  onRetry,
}: {
  state: FourMonthCardState;
  /** Built from the same answer as the hero; null while no answer is in. */
  spend: FourMonthSpend | null;
  /** The home's own business day (never a second read of the clock). */
  referenceDate: Date;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const large = useLargeText();
  const sheet = useRef<BottomSheetModal>(null);
  const shown =
    (state.kind === "ready" || state.kind === "weak") && spend ? spend : null;
  const withTable = Boolean(shown && !shown.empty);
  const weakLine =
    state.kind === "weak"
      ? t("s3mob14FourMonths.weak", { time: clockTime(state.loadedAt) })
      : null;
  const period = shown
    ? t("s3mob14FourMonths.period", {
        from: monthSlashYear(shown.columns[0].key),
        to: formatDate(toIsoDate(referenceDate)),
      })
    : null;
  const totalLabel = shown?.equalsSpent
    ? t("s3mob14FourMonths.totalEqualsSpent")
    : t("s3mob14FourMonths.total");
  const totalAmount = shown
    ? formatMoney(shown.equalsSpent ? shown.spent : shown.total)
    : "";
  const tickOf = (key: string, current: boolean) =>
    current && shown
      ? t("s3mob14FourMonths.currentTick", {
          tick: monthTick(key),
          day: shown.throughDay,
          month: Number(key.slice(5, 7)),
        })
      : monthTick(key);

  const title = (
    <Text
      style={{
        fontFamily: "Inter_600SemiBold",
        fontSize: 16,
        lineHeight: 22,
        color: tokens.ink,
        flexShrink: 1,
      }}
    >
      {t("s3mob14FourMonths.title")}
    </Text>
  );

  return (
    <Card radius={20} elevated testID="home-four-months">
      {withTable ? (
        <Pressable
          testID="home-four-months-header"
          accessibilityRole="button"
          accessibilityLabel={`${t("s3mob14FourMonths.title")}, ${t("s3mob14FourMonths.viewTable")}`}
          onPress={() => sheet.current?.present()}
          className="active:opacity-60"
          style={{
            minHeight: 48,
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            columnGap: 12,
          }}
        >
          {title}
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text
              style={{
                fontFamily: "Inter_500Medium",
                fontSize: 15,
                lineHeight: 20,
                color: tokens.accentInk,
              }}
            >
              {t("s3mob14FourMonths.viewTable")}
            </Text>
            <Icon name="chevron-right" size={18} color={tokens.accentInk} />
          </View>
        </Pressable>
      ) : (
        <View
          testID="home-four-months-header"
          style={{ minHeight: 48, justifyContent: "center" }}
        >
          {title}
        </View>
      )}

      {state.kind === "loading" ? (
        <FourMonthSkeleton />
      ) : state.kind === "offline" || state.kind === "error" ? (
        <ErrorState
          message={t(
            state.kind === "offline"
              ? "s3mob14FourMonths.offline"
              : "s3mob14FourMonths.error",
          )}
          retryLabel={t("common.retry")}
          onRetry={onRetry}
        />
      ) : shown?.empty ? (
        <Text
          testID="home-four-months-empty"
          style={{
            fontFamily: "Inter_400Regular",
            fontSize: 15,
            lineHeight: 20,
            color: tokens.muted,
          }}
        >
          {t("s3mob14FourMonths.empty")}
        </Text>
      ) : shown ? (
        <>
          <Text
            testID="home-four-months-period"
            style={{
              fontFamily: "Inter_400Regular",
              fontSize: 13,
              lineHeight: 18,
              color: tokens.muted,
            }}
          >
            {period}
          </Text>
          {weakLine ? (
            <View style={{ marginTop: 12 }}>
              <OfflineNote
                testID="home-four-months-weak"
                message={weakLine}
                onRetry={onRetry}
              />
            </View>
          ) : null}
          <FourMonthColumns spend={shown} large={large} tickOf={tickOf} />
          <View
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: tokens.line,
              gap: 10,
            }}
          >
            {shown.byType.map(({ type, total }) => (
              <View
                key={type}
                testID={`home-four-months-legend-${type}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  columnGap: 10,
                }}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    backgroundColor: expenseTypeColor(tokens)[type],
                  }}
                />
                <Text
                  style={{
                    flex: 1,
                    fontFamily: "Inter_400Regular",
                    fontSize: 15,
                    lineHeight: 20,
                    color: tokens.ink,
                  }}
                >
                  {t(`invoices.types.${type}`)}
                </Text>
                <Text className="font-mono-semibold text-[15px] leading-[20px] text-ink">
                  {formatMoney(total)}
                </Text>
              </View>
            ))}
          </View>
          <TotalLine
            label={totalLabel}
            amount={totalAmount}
            testID="home-four-months-total"
          />
          <Sheet ref={sheet} title={t("s3mob14FourMonths.title")}>
            {/* The sheet gives its children no inset (as every other sheet, `p-4`): without
                it the months and amounts touched both edges of the screen. */}
            <View
              testID="home-four-months-table"
              style={{ gap: 16, padding: 16 }}
            >
              <Text
                style={{
                  fontFamily: "Inter_400Regular",
                  fontSize: 13,
                  lineHeight: 18,
                  color: tokens.muted,
                }}
              >
                {period}
              </Text>
              {weakLine ? (
                <Text
                  testID="home-four-months-table-weak"
                  style={{
                    fontFamily: "Inter_500Medium",
                    fontSize: 13,
                    lineHeight: 18,
                    color: tokens.warningInk,
                  }}
                >
                  {weakLine}
                </Text>
              ) : null}
              {shown.columns.map((column, i) => (
                <View
                  key={column.key}
                  testID={`home-four-months-table-${column.key}`}
                  style={{ gap: 6 }}
                >
                  <TableRow
                    label={
                      i === shown.columns.length - 1
                        ? `${monthSlashYear(column.key)} · 1–${shown.throughDay}/${Number(column.key.slice(5, 7))}`
                        : monthSlashYear(column.key)
                    }
                    amount={formatMoney(column.total)}
                    strong
                  />
                  {STACK.map((type) => (
                    <TableRow
                      key={type}
                      label={t(`invoices.types.${type}`)}
                      amount={formatMoney(column.byType[type])}
                    />
                  ))}
                </View>
              ))}
              <TotalLine label={totalLabel} amount={totalAmount} />
            </View>
          </Sheet>
        </>
      ) : null}
    </Card>
  );
}

/** The last line of the card and of "Xem bảng": the amount goes under its label when both do not fit. */
function TotalLine({
  label,
  amount,
  testID,
}: {
  label: string;
  amount: string;
  testID?: string;
}) {
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      style={{
        marginTop: 12,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: tokens.line,
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "baseline",
        columnGap: 12,
      }}
    >
      <Text
        style={{
          fontFamily: "Inter_600SemiBold",
          fontSize: 15,
          lineHeight: 20,
          color: tokens.ink,
        }}
      >
        {label}
      </Text>
      <Text
        className="font-mono-semibold text-[15px] leading-[20px] text-ink"
        style={{ marginLeft: "auto" }}
      >
        {amount}
      </Text>
    </View>
  );
}

function TableRow({
  label,
  amount,
  strong = false,
}: {
  label: string;
  amount: string;
  strong?: boolean;
}) {
  const tokens = useTokens();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "baseline",
        columnGap: 12,
      }}
    >
      <Text
        style={{
          fontFamily: strong ? "Inter_600SemiBold" : "Inter_400Regular",
          fontSize: 15,
          lineHeight: 20,
          color: tokens.ink,
        }}
      >
        {label}
      </Text>
      <Text
        className={`${strong ? "font-mono-semibold" : "font-mono"} text-[15px] leading-[20px] text-ink`}
        style={{ marginLeft: "auto" }}
      >
        {amount}
      </Text>
    </View>
  );
}

/**
 * Four columns, one scale. Each label is the month's net spend in k€ over its bar; from text size
 * 1.3 the number takes one line and "k€" the next (W3-4), never a cap and never a broken number.
 * Each column reads the month and its full amount to a screen reader.
 */
function FourMonthColumns({
  spend,
  large,
  tickOf,
}: {
  spend: FourMonthSpend;
  large: boolean;
  tickOf: (key: string, current: boolean) => string;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const colors = expenseTypeColor(tokens);
  const max = Math.max(0, ...spend.columns.map((c) => c.total));
  const last = spend.columns.length - 1;
  const labelStyle = {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    lineHeight: 18,
    color: tokens.ink,
    textAlign: "center" as const,
  };
  return (
    <View style={{ marginTop: 12 }}>
      <View
        testID="home-four-months-chart"
        style={{ flexDirection: "row", alignItems: "flex-end" }}
      >
        {spend.columns.map((column) => {
          const parts = formatMoneyKiloParts(Math.max(0, column.total));
          const segments = STACK.map((type) => ({
            type,
            height:
              max > 0
                ? Math.round(
                    (Math.max(0, column.byType[type]) / max) *
                      FOUR_MONTH_BAR_MAX,
                  )
                : 0,
          })).filter((s) => s.height > 0);
          return (
            <View
              key={column.key}
              testID={`home-four-months-col-${column.key}`}
              accessible
              accessibilityLabel={t("s3mob14FourMonths.column", {
                month: monthSlashYear(column.key),
                amount: formatMoney(column.total),
              })}
              style={{ flex: 1, alignItems: "center" }}
            >
              {large && parts ? (
                <View testID={`home-four-months-label-${column.key}`}>
                  <Text style={labelStyle}>{parts.number}</Text>
                  <Text style={labelStyle}>{parts.unit}</Text>
                </View>
              ) : (
                <Text
                  testID={`home-four-months-label-${column.key}`}
                  style={labelStyle}
                >
                  {parts ? `${parts.number}${UNIT_SPACE}${parts.unit}` : ""}
                </Text>
              )}
              <View
                style={{
                  marginTop: 6,
                  width: BAR_WIDTH,
                  flexDirection: "column-reverse",
                  gap: 2,
                }}
              >
                {segments.map((s) => (
                  <View
                    key={s.type}
                    style={{
                      height: s.height,
                      borderRadius: 2,
                      backgroundColor: colors[s.type],
                    }}
                  />
                ))}
              </View>
            </View>
          );
        })}
      </View>
      <View
        style={{
          flexDirection: "row",
          marginTop: 6,
        }}
      >
        {spend.columns.map((column, i) => (
          <Text
            key={column.key}
            testID={`home-four-months-tick-${column.key}`}
            style={{
              flex: 1,
              textAlign: "center",
              fontFamily: i === last ? "Inter_600SemiBold" : "Inter_400Regular",
              fontSize: 13,
              lineHeight: 18,
              color: i === last ? tokens.ink : tokens.muted,
            }}
          >
            {tickOf(column.key, i === last)}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Grey blocks in the card's final layout: no figure, no "0,0 k€", "Xem bảng" hidden. */
function FourMonthSkeleton() {
  const bars = [140, 132, 88, 24];
  return (
    <View testID="home-four-months-loading" accessibilityState={{ busy: true }}>
      <Skeleton width="80%" height={14} />
      <View
        style={{ marginTop: 12, flexDirection: "row", alignItems: "flex-end" }}
      >
        {bars.map((h, i) => (
          <View key={i} style={{ flex: 1, alignItems: "center", gap: 6 }}>
            <Skeleton width={44} height={14} />
            <Skeleton width={BAR_WIDTH} height={h} radius={2} />
          </View>
        ))}
      </View>
      <View style={{ marginTop: 24, gap: 10 }}>
        <Skeleton width="100%" height={16} />
        <Skeleton width="100%" height={16} />
        <Skeleton width="100%" height={16} />
        <Skeleton width="100%" height={18} style={{ marginTop: 12 }} />
      </View>
    </View>
  );
}
