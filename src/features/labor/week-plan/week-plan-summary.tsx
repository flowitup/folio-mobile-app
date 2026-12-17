/**
 * The week at a glance, kept short so the tasks start high on the screen: one row of chips
 * that scrolls sideways (how many tasks, how they were rated, how many are late or over plan,
 * planned against done unit by unit), then the days of the week on one line, then what was
 * done on one day (the day chosen, or today). Different units are never added together. All
 * counted here from the tasks: the API has no summary.
 *
 * Every figure is a button: a rating, the late chip or a unit narrows the list of tasks under
 * it; a day points at that day's tasks. Tapping again takes the choice off.
 */

import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";

import { Icon } from "@/components/ui/icon";
import { Card } from "@/components/ui/primitives";
import { formatDayMonth } from "@/lib/format/date";
import {
  dayRel,
  dayUnitTotals,
  dowKey,
  unitKey,
  weekSummary,
} from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import {
  STATUS_ICON,
  STATUS_TONE,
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

export function WeekSummary() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const {
    today,
    days,
    siteTasks,
    ownerTasks,
    attendance,
    filter,
    toggleFilter,
  } = useWeekPlanContext();
  const summary = weekSummary([...siteTasks, ...ownerTasks], days, today);
  const lateButton = summary.delayed > 0 || filter.late;
  const tasksOn = (day: string) =>
    siteTasks.filter((item) =>
      item.entries.some((entry) => entry.date === day),
    );

  // The day whose figures are spelled out: the one chosen, or today when it is in the week.
  const lineDay = filter.day ?? (days.includes(today) ? today : null);
  const lineTasks = lineDay ? tasksOn(lineDay) : [];
  const lineTotals = lineDay ? dayUnitTotals(lineTasks, lineDay) : [];
  const linePresent = lineDay ? attendance[lineDay] : undefined;

  return (
    <Card
      radius={16}
      elevated
      padded={false}
      className="gap-2.5 py-3"
      testID="wp-summary"
    >
      <ScrollView
        horizontal
        testID="wp-summary-chips"
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 12,
        }}
      >
        <View className="mr-1 flex-row items-baseline gap-1.5">
          <Text
            testID="wp-task-total"
            className="font-serif-medium text-[24px] leading-[30px] text-ink"
          >
            {summary.tasks}
          </Text>
          <Text className="font-sans text-[13px] leading-[18px] text-ink">
            {t("labor.weekPlan.summary.tasks", { count: summary.tasks })}
          </Text>
        </View>

        {RATING_ORDER.map((status) => {
          const look = toneLook(STATUS_TONE[status], tokens);
          const chosen = filter.rating === status;
          return (
            <Pressable
              key={status}
              testID={`wp-count-${status}`}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              accessibilityLabel={`${t(`labor.weekPlan.status.${status}`)}: ${summary.ratings[status]}`}
              onPress={() => toggleFilter({ rating: status })}
              className={`flex-row items-center gap-1.5 rounded-full border-2 px-3 py-1 active:opacity-70 ${look.box}`}
              // Chosen: ringed in ink and set in bold, never by colour alone.
              style={{
                minHeight: BUTTON_MIN_HEIGHT.sm,
                borderColor: chosen ? tokens.ink : "transparent",
              }}
            >
              <Icon name={STATUS_ICON[status]} size={13} color={look.ink} />
              <Text
                className={`font-mono text-[13px] leading-[18px] ${look.text}`}
              >
                {summary.ratings[status]}
              </Text>
              <Text
                className={`text-[12.5px] leading-[17px] ${chosen ? "font-sans-semibold" : "font-sans-medium"} ${look.text}`}
              >
                {t(`labor.weekPlan.status.${status}`)}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          testID="wp-count-delayed"
          accessibilityRole={lateButton ? "button" : undefined}
          accessibilityState={
            lateButton ? { selected: filter.late } : undefined
          }
          // Nothing is late: there is nothing to show, so the chip is not a button.
          disabled={!lateButton}
          onPress={() => toggleFilter({ late: true })}
          className={`flex-row items-center gap-1.5 rounded-full border-2 px-3 py-1 active:opacity-70 ${summary.delayed > 0 ? "bg-warning-tint" : "bg-paper-2"}`}
          style={{
            minHeight: BUTTON_MIN_HEIGHT.sm,
            borderColor: filter.late ? tokens.ink : "transparent",
          }}
        >
          <Icon
            name="alert-triangle"
            size={14}
            color={summary.delayed > 0 ? tokens.warningInk : tokens.muted}
          />
          <Text
            className={`text-[12.5px] leading-[17px] ${summary.delayed > 0 ? "font-sans-semibold text-ink" : "font-sans text-muted"}`}
          >
            {summary.delayed > 0
              ? t("labor.weekPlan.summary.delayed", { count: summary.delayed })
              : t("labor.weekPlan.summary.delayedNone")}
          </Text>
        </Pressable>

        {summary.stars > 0 ? (
          <View
            testID="wp-count-stars"
            className="flex-row items-center gap-1.5 px-1"
          >
            <StarIcon size={18} />
            <Text className="font-sans-medium text-[12.5px] leading-[17px] text-ink">
              {t("labor.weekPlan.summary.stars", { count: summary.stars })}
            </Text>
          </View>
        ) : null}

        {/* Planned against done, one chip per unit: 3/5 cửa and 46/40 m² are never added together. */}
        {summary.units.map((row) => {
          const unit = row.unit || t("labor.weekPlan.summary.noUnit");
          const chosen = filter.unit === unitKey(row.unit);
          return (
            <Pressable
              key={row.unit}
              testID={`wp-unit-row-${row.unit}`}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              accessibilityLabel={t("labor.weekPlan.summary.unitAria", {
                unit,
                actual: qtyLabel(row.actual, null, null),
                planned: qtyLabel(row.planned, null, null),
              })}
              onPress={() => toggleFilter({ unit: row.unit })}
              className={`flex-row items-center gap-1 rounded-[10px] border px-3 py-1 active:opacity-70 ${chosen ? "bg-paper-2" : "bg-card"}`}
              style={{
                minHeight: BUTTON_MIN_HEIGHT.sm,
                borderColor: chosen ? tokens.ink : tokens.line2,
                borderWidth: chosen ? 2 : 1,
              }}
            >
              <Text className="font-mono text-[13px] leading-[18px] text-ink">
                {qtyLabel(row.actual, row.planned, null)}
              </Text>
              <Text
                className={`text-[12.5px] leading-[17px] text-ink ${chosen ? "font-sans-semibold" : "font-sans"}`}
              >
                {unit}
              </Text>
            </Pressable>
          );
        })}

        {summary.owner.total > 0 ? (
          <Text
            testID="wp-count-owner"
            className="px-1 font-sans text-[12.5px] leading-[17px] text-muted"
          >
            {t("labor.weekPlan.summary.owner", {
              done: summary.owner.done,
              total: summary.owner.total,
            })}
          </Text>
        ) : null}
      </ScrollView>

      {/* The days of the week on one line: a day points at its tasks. */}
      <View
        accessibilityLabel={t("labor.weekPlan.days.title")}
        className="flex-row gap-1 px-3"
      >
        {days.map((day) => {
          const rel = dayRel(day, today);
          const count = tasksOn(day).length;
          const chosen = filter.day === day;
          return (
            <Pressable
              key={day}
              testID={`wp-day-${day}`}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              accessibilityLabel={[
                `${t(`labor.weekPlan.dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`,
                rel === "today" ? t("labor.weekPlan.days.today") : null,
                count > 0
                  ? t("labor.weekPlan.days.tasks", { count })
                  : t("labor.weekPlan.days.noTasks"),
              ]
                .filter(Boolean)
                .join(", ")}
              onPress={() => toggleFilter({ day })}
              className={`min-w-0 flex-1 items-center justify-center rounded-[10px] px-0.5 py-1 active:opacity-70 ${chosen ? "bg-card" : rel === "today" ? "bg-accent-tint" : "bg-paper-2"}`}
              // Chosen: ringed in ink all round. Today keeps its thicker top edge, so it shows without colour.
              style={{
                minHeight: BUTTON_MIN_HEIGHT.sm,
                borderColor:
                  chosen || rel === "today" ? tokens.ink : tokens.line2,
                borderWidth: chosen ? 2 : 1,
                borderTopWidth: rel === "today" ? 3 : chosen ? 2 : 1,
                opacity: count === 0 && !chosen ? 0.6 : 1,
              }}
            >
              <Text className="font-sans-semibold text-[12.5px] leading-[17px] text-ink">
                {t(`labor.weekPlan.dow.short.${dowKey(day)}`)}
              </Text>
              <Text className="font-mono-regular text-[12px] leading-[16px] text-muted">
                {formatDayMonth(day).split("/")[0]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {lineDay ? (
        <View
          testID="wp-day-line"
          className="flex-row flex-wrap items-center gap-x-2 gap-y-0.5 px-3"
        >
          <Text className="font-sans-semibold text-[12.5px] leading-[17px] text-ink">
            {lineDay === today
              ? `${t("labor.weekPlan.days.today")} · ${t(`labor.weekPlan.dow.short.${dowKey(lineDay)}`)} ${formatDayMonth(lineDay)}`
              : `${t(`labor.weekPlan.dow.short.${dowKey(lineDay)}`)} ${formatDayMonth(lineDay)}`}
          </Text>
          <Text className="font-sans text-[12.5px] leading-[17px] text-muted">
            {lineTasks.length > 0
              ? t("labor.weekPlan.days.tasks", { count: lineTasks.length })
              : t("labor.weekPlan.days.noTasks")}
          </Text>
          {/* One figure per unit: 3 cửa and 12 m² are never added together. */}
          {lineTotals.length > 0 ? (
            <View
              testID={`wp-day-totals-${lineDay}`}
              className="flex-row flex-wrap gap-x-2"
            >
              {lineTotals.map((row) => (
                <Text
                  key={row.unit}
                  className="font-mono text-[12.5px] leading-[17px] text-ink"
                >
                  {qtyLabel(row.actual, null, row.unit || null)}
                </Text>
              ))}
            </View>
          ) : lineTasks.length > 0 && dayRel(lineDay, today) !== "future" ? (
            <Text
              testID={`wp-day-noqty-${lineDay}`}
              className="font-sans text-[12px] leading-[16px] text-muted"
            >
              {t("labor.weekPlan.days.noQty")}
            </Text>
          ) : null}
          {linePresent ? (
            <View
              testID={`wp-day-attendance-${lineDay}`}
              className="flex-row items-center gap-1"
            >
              <Icon name="users" size={12} color={tokens.muted} />
              <Text className="font-sans text-[12px] leading-[16px] text-muted">
                {t("labor.weekPlan.attendance.present", {
                  count: linePresent.length,
                })}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
