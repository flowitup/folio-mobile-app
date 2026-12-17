/**
 * The week at a glance: how many tasks, how they were rated, how many are late or over plan,
 * planned against done unit by unit, and one tile per day with that day's totals. Different
 * units are never added together. All counted here from the tasks: the API has no summary.
 */

import { useTranslation } from "react-i18next";
import { Text, View, useWindowDimensions } from "react-native";

import { Icon } from "@/components/ui/icon";
import { Card } from "@/components/ui/primitives";
import { formatDayMonth } from "@/lib/format/date";
import {
  dayRel,
  dayUnitTotals,
  dowKey,
  weekSummary,
} from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import {
  Bar,
  Cap,
  STATUS_ICON,
  STATUS_TONE,
  Stamp,
  StarIcon,
  qtyLabel,
  toneLook,
} from "./week-plan-parts";
import type { WeekPlanStatus } from "./week-plan-types";

const RATING_ORDER: WeekPlanStatus[] = [
  "achieved",
  "acceptable",
  "not_achieved",
  "skipped",
  "unrated",
];

/** Above this text size the day tiles go two on a row instead of three. */
const TWO_TILES_FROM_FONT_SCALE = 1.2;

export function WeekSummary() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { fontScale } = useWindowDimensions();
  const { today, weekNumber, days, siteTasks, ownerTasks, attendance } =
    useWeekPlanContext();
  const summary = weekSummary([...siteTasks, ...ownerTasks], days, today);
  const perRow = fontScale > TWO_TILES_FROM_FONT_SCALE ? 2 : 3;

  return (
    <Card radius={16} elevated className="gap-3.5" testID="wp-summary">
      <View>
        <Cap>{t("labor.weekPlan.summary.title", { week: weekNumber })}</Cap>
        <View className="flex-row flex-wrap items-baseline gap-x-2">
          <Text
            testID="wp-task-total"
            className="font-serif-medium text-[30px] leading-[36px] text-ink"
          >
            {summary.tasks}
          </Text>
          <Text className="shrink font-sans text-[14px] leading-[20px] text-ink">
            {t("labor.weekPlan.summary.tasks", { count: summary.tasks })}
          </Text>
        </View>
      </View>

      <View
        accessibilityLabel={t("labor.weekPlan.summary.ratingsTitle")}
        className="flex-row flex-wrap gap-1.5"
      >
        {RATING_ORDER.map((status) => {
          const look = toneLook(STATUS_TONE[status], tokens);
          return (
            <View
              key={status}
              testID={`wp-count-${status}`}
              accessible
              accessibilityLabel={`${t(`labor.weekPlan.status.${status}`)}: ${summary.ratings[status]}`}
              className={`flex-row items-center gap-1.5 rounded-full px-2.5 py-1 ${look.box}`}
            >
              <Icon name={STATUS_ICON[status]} size={13} color={look.ink} />
              <Text
                className={`font-mono text-[13px] leading-[18px] ${look.text}`}
              >
                {summary.ratings[status]}
              </Text>
              <Text
                className={`shrink font-sans-medium text-[12.5px] leading-[17px] ${look.text}`}
              >
                {t(`labor.weekPlan.status.${status}`)}
              </Text>
            </View>
          );
        })}
      </View>

      <View className="gap-1.5">
        <View testID="wp-count-delayed" className="flex-row items-start gap-2">
          <View className="pt-[2px]">
            <Icon
              name="alert-triangle"
              size={15}
              color={summary.delayed > 0 ? tokens.warningInk : tokens.muted}
            />
          </View>
          <Text
            className={`min-w-0 flex-1 text-[13.5px] leading-[19px] ${summary.delayed > 0 ? "font-sans-semibold text-ink" : "font-sans text-muted"}`}
          >
            {summary.delayed > 0
              ? t("labor.weekPlan.summary.delayed", { count: summary.delayed })
              : t("labor.weekPlan.summary.delayedNone")}
          </Text>
        </View>
        {summary.stars > 0 ? (
          <View
            testID="wp-count-stars"
            className="flex-row items-center gap-1.5"
          >
            <StarIcon size={18} />
            <Text className="min-w-0 flex-1 font-sans-medium text-[13.5px] leading-[19px] text-ink">
              {t("labor.weekPlan.summary.stars", { count: summary.stars })}
            </Text>
          </View>
        ) : null}
        {summary.owner.total > 0 ? (
          <Text
            testID="wp-count-owner"
            className="font-sans text-[13.5px] leading-[19px] text-ink"
          >
            {t("labor.weekPlan.summary.owner", {
              done: summary.owner.done,
              total: summary.owner.total,
            })}
          </Text>
        ) : null}
      </View>

      <View className="gap-2 border-t border-line pt-3">
        <Cap>{t("labor.weekPlan.summary.unitsTitle")}</Cap>
        {summary.units.length > 0 ? (
          summary.units.map((row) => {
            const ratio =
              row.planned > 0
                ? Math.min(1, row.actual / row.planned)
                : row.actual > 0
                  ? 1
                  : 0;
            const unit = row.unit || t("labor.weekPlan.summary.noUnit");
            const actual = qtyLabel(row.actual, null, null);
            const planned = qtyLabel(row.planned, null, null);
            return (
              <View
                key={row.unit}
                testID={`wp-unit-row-${row.unit}`}
                accessible
                accessibilityLabel={t("labor.weekPlan.summary.unitAria", {
                  unit,
                  actual,
                  planned,
                })}
                className="gap-1"
              >
                <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
                  <Text className="shrink font-sans-semibold text-[14px] leading-[20px] text-ink">
                    {unit}
                  </Text>
                  <Text className="font-sans text-[13px] leading-[18px] text-muted">
                    {t("labor.weekPlan.summary.actual")}{" "}
                    <Text className="font-mono text-ink">{actual}</Text> /{" "}
                    {t("labor.weekPlan.summary.planned")}{" "}
                    <Text className="font-mono text-ink">{planned}</Text>
                  </Text>
                </View>
                <Bar ratio={ratio} />
              </View>
            );
          })
        ) : (
          <Text
            testID="wp-no-quantities"
            className="font-sans text-[13.5px] leading-[19px] text-muted"
          >
            {t("labor.weekPlan.summary.noQuantities")}
          </Text>
        )}
      </View>

      <View className="gap-2 border-t border-line pt-3">
        <Cap>{t("labor.weekPlan.days.title")}</Cap>
        <View className="flex-row flex-wrap" style={{ margin: -3 }}>
          {days.map((day) => {
            const rel = dayRel(day, today);
            const onDay = siteTasks.filter((item) =>
              item.entries.some((entry) => entry.date === day),
            );
            const totals = dayUnitTotals(onDay, day);
            const present = attendance[day];
            return (
              <View
                key={day}
                style={{ width: `${100 / perRow}%`, padding: 3 }}
                testID={`wp-day-slot-${day}`}
              >
                <View
                  testID={`wp-day-${day}`}
                  accessible
                  className="grow gap-0.5 rounded-[12px] border bg-paper-2 px-2.5 py-2"
                  style={{
                    borderColor: rel === "today" ? tokens.ink : tokens.line2,
                    borderTopWidth: rel === "today" ? 3 : 1,
                  }}
                >
                  <Text className="text-[12.5px] leading-[17px] text-muted">
                    <Text className="font-sans-semibold text-ink">
                      {t(`labor.weekPlan.dow.short.${dowKey(day)}`)}
                    </Text>{" "}
                    <Text className="font-mono-regular">
                      {formatDayMonth(day)}
                    </Text>
                  </Text>
                  {rel === "today" ? (
                    <Stamp
                      testID="wp-day-today"
                      tone="accent"
                      label={t("labor.weekPlan.days.today")}
                    />
                  ) : null}
                  <Text className="font-sans text-[12.5px] leading-[17px] text-muted">
                    {onDay.length > 0
                      ? t("labor.weekPlan.days.tasks", { count: onDay.length })
                      : t("labor.weekPlan.days.noTasks")}
                  </Text>
                  {/* One figure per unit: 3 cửa and 12 m² are never added together. */}
                  {totals.length > 0 ? (
                    <View testID={`wp-day-totals-${day}`}>
                      {totals.map((row) => (
                        <Text
                          key={row.unit}
                          className="font-mono text-[13px] leading-[18px] text-ink"
                        >
                          {qtyLabel(row.actual, null, row.unit || null)}
                        </Text>
                      ))}
                    </View>
                  ) : onDay.length > 0 && rel !== "future" ? (
                    <Text
                      testID={`wp-day-noqty-${day}`}
                      className="font-sans text-[12px] leading-[16px] text-muted"
                    >
                      {t("labor.weekPlan.days.noQty")}
                    </Text>
                  ) : null}
                  {present ? (
                    <View
                      testID={`wp-day-attendance-${day}`}
                      className="flex-row items-center gap-1"
                    >
                      <Icon name="users" size={12} color={tokens.muted} />
                      <Text className="shrink font-sans text-[12px] leading-[16px] text-muted">
                        {t("labor.weekPlan.attendance.present", {
                          count: present.length,
                        })}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </Card>
  );
}
