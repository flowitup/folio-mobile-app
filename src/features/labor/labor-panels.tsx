import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/ui/avatar";
import { Icon } from "@/components/ui/icon";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import { FitFigure } from "@/features/dashboard/fit-figure";
import { KpiRow } from "@/features/labor/kpi-row";
import type { LaborEntry, Worker } from "@/features/labor/labor-types";
import { kpiCardWidth } from "@/lib/dashboard/fit-figure";
import { formatMonthName, formatNearDay } from "@/lib/format/date";
import { formatMoney, formatNumber } from "@/lib/format/money";
import { dayCount } from "@/lib/labor/day-count";
import { useTokens } from "@/theme/tokens";
import { workerRoleLabel } from "@/lib/labor/labor-role-label";

/** Colored worker used by every panel: the worker plus its avatar color. */
export type ColoredWorker = { worker: Worker; color: string };

/** "Thứ Năm 4/9" — locale weekday plus day/month, for the day card title. */
export function dayCardTitle(iso: string, localeTag: string): string {
  return formatNearDay(iso, localeTag);
}

/** Shift badge label + tone for an entry; shared with the attendance list view. */
export function shiftChip(entry: LaborEntry, t: (key: string) => string) {
  // Supplement hours logged on top of a shift are shown next to it, as on the web.
  const extra =
    entry.supplement_hours > 0 ? ` + ${entry.supplement_hours} h` : "";
  if (entry.shift_type === "full")
    return {
      label: `${t("labor.shift.full")}${extra}`,
      tone: "success" as const,
    };
  if (entry.shift_type === "half")
    return {
      label: `${t("labor.shift.half")}${extra}`,
      tone: "warning" as const,
    };
  if (entry.shift_type === "overtime")
    return {
      label: `${t("labor.shift.overtime")}${extra}`,
      tone: "accent" as const,
    };
  return { label: `+${entry.supplement_hours} h`, tone: "accent" as const };
}

type KpiProps = {
  days: number;
  cost: number;
  unpaid: number;
  /** Without `project:view_pay` only the day count is shown. */
  showPay?: boolean;
  /**
   * The reads behind the figures are not in yet (slow network, or paused offline): each card
   * shows a block where its figure goes, never "0" or "0,00 €" as a fact (J2-006, L12).
   */
  loading?: boolean;
  /** `YYYY-MM` the figures are for: the unpaid caption names it, "Chưa trả · tháng 12" (J2-012). */
  month?: string;
};

/** A block as high as a 20 sp figure, where the figure will be (design spec §2.6). */
function KpiFigureLoading({
  testID,
  width,
}: {
  testID: string;
  width: number;
}) {
  return (
    <Skeleton
      testID={testID}
      width={width}
      height={18}
      style={{ marginTop: 5 }}
    />
  );
}

/** `text-xl`, the size the attendance KPI figures are set in. */
const LABOR_KPI_SIZE = 20;

/** Three KPI cards: Ngày công · Chi phí · Chưa trả (warning tint); two columns when narrow. */
export function LaborKpis({
  days,
  cost,
  unpaid,
  showPay = true,
  loading = false,
  month,
}: KpiProps) {
  const { t } = useTranslation();
  // "Chưa trả · tháng 12" (po.md §7.2); fr and en name the month ("Impayé · décembre").
  const unpaidLabel = month
    ? t("labor.kpi.unpaidMonth", {
        month: String(Number(month.slice(5, 7))),
        monthName: formatMonthName(month),
      })
    : t("labor.kpi.unpaid");
  const daysText = formatNumber(days, 2) || "0";
  const figures = showPay
    ? [daysText, formatMoney(cost), formatMoney(unpaid)]
    : [daysText];
  return (
    <KpiRow
      testID="labor-kpis"
      minCardWidth={kpiCardWidth(figures, LABOR_KPI_SIZE)}
    >
      <Card radius={14} elevated className="flex-1 p-3">
        <Text className="font-sans text-[11.5px] text-muted">
          {t("labor.summary.days")}
        </Text>
        {loading ? (
          <KpiFigureLoading testID="labor-kpi-days-loading" width={48} />
        ) : (
          <FitFigure
            className="mt-0.5 font-mono text-ink"
            testID="labor-kpi-days"
            text={daysText}
            size={LABOR_KPI_SIZE}
          />
        )}
      </Card>
      {showPay ? (
        <Card radius={14} elevated className="flex-1 p-3">
          <Text className="font-sans text-[11.5px] text-muted">
            {t("labor.kpi.cost")}
          </Text>
          {loading ? (
            <KpiFigureLoading testID="labor-kpi-cost-loading" width={88} />
          ) : (
            <FitFigure
              className="mt-0.5 font-mono text-ink"
              testID="labor-kpi-cost"
              text={formatMoney(cost)}
              size={LABOR_KPI_SIZE}
            />
          )}
        </Card>
      ) : null}
      {showPay ? (
        <View className="flex-1 rounded-[14px] border border-line bg-warning-tint p-3">
          <Text
            className="font-sans text-[11.5px] text-ink"
            testID="labor-kpi-unpaid-label"
          >
            {unpaidLabel}
          </Text>
          {loading ? (
            <KpiFigureLoading testID="labor-kpi-unpaid-loading" width={88} />
          ) : (
            <FitFigure
              className="mt-0.5 font-mono text-ink"
              testID="labor-kpi-unpaid"
              text={formatMoney(unpaid)}
              size={LABOR_KPI_SIZE}
            />
          )}
        </View>
      ) : null}
    </KpiRow>
  );
}

type EntryRowProps = {
  entry: LaborEntry;
  color: string;
  role: string | null;
  /** Omitted for read-only viewers: the row is then plain text, not a button. */
  onPress?: (entry: LaborEntry) => void;
  testID?: string;
  size?: 32 | 36;
};

/** One attendance entry: avatar, name, role · cost, shift badge. Shared by the day card and the list view. */
export function LaborEntryRow({
  entry,
  color,
  role,
  onPress,
  testID,
  size = 36,
}: EntryRowProps) {
  const { t } = useTranslation();
  const chip = shiftChip(entry, t);
  // A self-logged day is unpriced until a manager validates it: the backend sends 0, which
  // reads as "worked for free" next to the other rows.
  const pending = entry.status === "pending";
  const content = (
    <>
      <Avatar name={entry.worker_name} size={size} color={color} />
      <View className="min-w-0 flex-1">
        <Text
          className="font-sans-medium text-[14px] text-ink"
          numberOfLines={1}
        >
          {entry.worker_name}
        </Text>
        <Text className="font-sans text-[11.5px] text-muted" numberOfLines={1}>
          {role ?? "—"} ·{" "}
          <Text className="font-mono-regular">
            {pending ? "—" : formatMoney(entry.effective_cost)}
          </Text>
        </Text>
      </View>
      {pending ? (
        <Badge
          testID="entry-pending-badge"
          label={t("worker.status.pending")}
          tone="warning"
        />
      ) : null}
      {entry.change_requested_at ? (
        <Badge
          testID="entry-change-requested"
          label={t("worker.changeRequested")}
          tone="warning"
        />
      ) : null}
      <Badge label={chip.label} tone={chip.tone} />
    </>
  );
  if (!onPress)
    return (
      <View testID={testID} className="flex-row items-center gap-3">
        {content}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={() => onPress(entry)}
      className="flex-row items-center gap-3 active:opacity-70"
    >
      {content}
    </Pressable>
  );
}

type DayCardProps = {
  /** Without `project:manage_labor` the card is read-only: no logging, no entry editing. */
  canManage?: boolean;
  title: string;
  /** Secondary line under the title, e.g. the public-holiday name. */
  subtitle?: string | null;
  entries: LaborEntry[];
  colorOf: (workerId: string) => string;
  roleOf: (workerId: string) => string | null;
  onEntry: (entry: LaborEntry) => void;
  onLog: () => void;
  onDetails: () => void;
};

/** Selected-day card: title + mono total, worker rows with shift chips, "✓ Chấm công ngày này" CTA. */
export function LaborDayCard({
  title,
  subtitle,
  entries,
  colorOf,
  roleOf,
  onEntry,
  onLog,
  onDetails,
  canManage = true,
}: DayCardProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const total = entries.reduce((sum, entry) => sum + entry.effective_cost, 0);
  return (
    <Card radius={16} elevated testID="labor-day-card">
      <View className="flex-row items-center justify-between">
        <View className="min-w-0 flex-1">
          <Text className="font-sans-semibold text-[15px] text-ink">
            {title}
          </Text>
          {subtitle ? (
            <Text
              className="font-sans text-[11.5px] text-accent-ink"
              testID="labor-day-holiday"
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Text
          className="font-mono text-[13px] text-muted"
          testID="labor-day-total"
        >
          {entries.length > 0 ? formatMoney(total) : t("labor.calendar.empty")}
        </Text>
      </View>
      <View className="mt-3 gap-2.5">
        {entries.map((entry) => (
          <LaborEntryRow
            key={entry.id}
            entry={entry}
            color={colorOf(entry.worker_id)}
            role={roleOf(entry.worker_id)}
            onPress={canManage ? onEntry : undefined}
            testID={`day-entry-${entry.id}`}
          />
        ))}
      </View>
      {canManage ? (
        <Pressable
          testID="day-log"
          accessibilityRole="button"
          onPress={onLog}
          className="mt-3.5 min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-ink px-3 py-2 active:opacity-70"
        >
          <Icon name="check" size={15} color={tokens.onInk} />
          <Text className="shrink text-center font-sans-semibold text-[14px] text-on-ink">
            {t("labor.calendar.logDay")}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        testID="day-details"
        accessibilityRole="button"
        onPress={onDetails}
        className="mt-2.5 items-center active:opacity-70"
      >
        <Text className="font-sans text-xs text-accent-ink">
          {t("labor.calendar.details")} ›
        </Text>
      </Pressable>
    </Card>
  );
}

type WorkersPanelProps = {
  /** Without `project:manage_labor` the roster is read-only: no adding, no worker actions. */
  canManage?: boolean;
  workers: ColoredWorker[];
  daysOf: (workerId: string) => number;
  onWorker: (worker: Worker) => void;
  onAdd: () => void;
};

/** Worker cards: 40px avatar, name, role · phone, mono daily rate + "mỗi ngày · N ngày"; dashed add card. */
export function WorkersPanel({
  workers,
  daysOf,
  onWorker,
  onAdd,
  canManage = true,
}: WorkersPanelProps) {
  const { t } = useTranslation();
  return (
    <View className="gap-2">
      {workers.length === 0 ? (
        <EmptyState message={t("labor.workers.none")} />
      ) : null}
      {/* Deactivated workers last: still listed, as they can be owed wages or reactivated. */}
      {[...workers]
        .sort(
          (a, b) => Number(!a.worker.is_active) - Number(!b.worker.is_active),
        )
        .map(({ worker, color }) => (
          <Pressable
            key={worker.id}
            testID={`worker-card-${worker.id}`}
            // Edit, rates and deactivate all need project:manage_labor.
            accessibilityRole={canManage ? "button" : undefined}
            disabled={!canManage}
            onPress={() => onWorker(worker)}
            className="active:opacity-70"
          >
            <Card
              radius={14}
              elevated
              className="flex-row items-center gap-3 px-3.5 py-3"
            >
              <Avatar name={worker.name} size={40} color={color} />
              <View className="min-w-0 flex-1">
                <View className="flex-row items-center gap-2">
                  <Text
                    className="font-sans-medium text-[15px] text-ink"
                    numberOfLines={1}
                  >
                    {worker.name}
                  </Text>
                  {!worker.is_active ? (
                    <Badge label={t("labor.workers.inactive")} tone="warning" />
                  ) : null}
                </View>
                <Text
                  className="font-sans text-xs text-muted"
                  numberOfLines={1}
                >
                  {[workerRoleLabel(worker, t) ?? "—", worker.phone]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              <View className="items-end">
                <Text className="font-mono text-[14px] text-ink">
                  {formatMoney(worker.current_daily_rate ?? worker.daily_rate)}
                </Text>
                <Text className="font-sans text-[10.5px] text-muted">
                  {t("labor.workers.perDay", {
                    count: dayCount(daysOf(worker.id)),
                    value: formatNumber(daysOf(worker.id), 2) || "0",
                  })}
                </Text>
              </View>
            </Card>
          </Pressable>
        ))}
      {canManage ? (
        <Pressable
          testID="worker-add"
          accessibilityRole="button"
          onPress={onAdd}
          className="min-h-[46px] items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-line-2 px-3 py-2 active:opacity-70"
        >
          <Text className="text-center font-sans-medium text-[14px] text-accent-ink">
            + {t("labor.workers.add")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export type PaymentRow = {
  worker: Worker;
  color: string;
  owed: number;
  paid: number;
};

/** What is still to pay on a row, after this month's payments. */
export function rowDue(row: PaymentRow): number {
  return Math.max(0, row.owed - row.paid);
}

type PaymentsPanelProps = {
  rows: PaymentRow[];
  onRow: (row: PaymentRow) => void;
  onRecord: () => void;
  canRecord: boolean;
};

/** Payment cards per worker: state chip, positive paid bar, "Đã trả X · Còn Y"; ink CTA with the total due. */
export function PaymentsPanel({
  rows,
  onRow,
  onRecord,
  canRecord,
}: PaymentsPanelProps) {
  const { t } = useTranslation();
  const totalDue = rows.reduce((sum, row) => sum + rowDue(row), 0);
  return (
    <View className="gap-2">
      {rows.length === 0 ? (
        <EmptyState message={t("labor.payments.none")} />
      ) : null}
      {rows.map((row) => {
        const due = rowDue(row);
        const pct =
          row.owed > 0
            ? Math.min(100, Math.round((row.paid / row.owed) * 100))
            : 100;
        return (
          <Pressable
            key={row.worker.id}
            testID={`payment-record-${row.worker.id}`}
            accessibilityRole="button"
            onPress={() => onRow(row)}
            disabled={!canRecord}
            className="active:opacity-70"
          >
            <Card radius={14} elevated className="p-3.5">
              <View className="flex-row items-center gap-2.5">
                <Avatar name={row.worker.name} size={32} color={row.color} />
                <Text
                  className="flex-1 font-sans-medium text-[15px] text-ink"
                  numberOfLines={1}
                >
                  {row.worker.name}
                </Text>
                {!row.worker.is_active ? (
                  <Badge label={t("labor.workers.inactive")} tone="neutral" />
                ) : null}
                <Badge
                  label={
                    due > 0
                      ? t("labor.payments.due")
                      : t("labor.payments.settled")
                  }
                  tone={due > 0 ? "warning" : "success"}
                />
              </View>
              <View className="mt-3 h-1.5 overflow-hidden rounded-[3px] bg-paper-2">
                <View
                  className="h-1.5 rounded-[3px] bg-positive"
                  style={{ width: `${pct}%` }}
                />
              </View>
              <View className="mt-1.5 flex-row justify-between">
                <Text className="font-mono-regular text-xs text-muted">
                  {t("labor.payments.paidShort")} {formatMoney(row.paid)}
                </Text>
                <Text className="font-mono-regular text-xs text-muted">
                  {t("labor.payments.dueShort")}{" "}
                  <Text
                    className={
                      due > 0
                        ? "font-mono-bold text-warning-ink"
                        : "font-mono-bold text-muted"
                    }
                  >
                    {due > 0 ? formatMoney(due) : "—"}
                  </Text>
                </Text>
              </View>
            </Card>
          </Pressable>
        );
      })}
      {canRecord && rows.length > 0 ? (
        <Pressable
          testID="payment-record-all"
          accessibilityRole="button"
          onPress={onRecord}
          className="min-h-12 items-center justify-center rounded-[14px] bg-ink px-3 py-2 active:opacity-70"
        >
          <Text className="text-center font-sans-semibold text-[15px] text-on-ink">
            {t("labor.payments.record")} · {formatMoney(totalDue)}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
