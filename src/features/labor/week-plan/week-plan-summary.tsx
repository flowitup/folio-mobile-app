/**
 * The week at a glance, on one line: a row of chips that scrolls sideways (how many tasks, how
 * they were rated, how many are late or over plan, planned against done unit by unit).
 * Different units are never added together. All counted here from the tasks: the API has no
 * summary.
 *
 * A rating, the late chip and a unit are buttons: one tap lists the week's tasks that match,
 * a second tap takes the choice off.
 */

import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { unitKey, weekSummary } from "@/lib/labor/week-plan";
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
  const { today, days, weekNumber, siteTasks, filter, toggleFilter } =
    useWeekPlanContext();
  const summary = weekSummary(siteTasks, days, today);
  const lateButton = summary.delayed > 0 || filter.late;

  return (
    <View testID="wp-summary">
      <ScrollView
        horizontal
        testID="wp-summary-chips"
        accessibilityLabel={t("labor.weekPlan.summary.title", {
          week: weekNumber,
        })}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        // The row runs to both edges of the screen; its first chip lines up with the cards.
        style={{ marginHorizontal: -16 }}
        contentContainerStyle={{
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 16,
        }}
      >
        <View className="mr-1 flex-row items-baseline gap-1">
          <Text
            testID="wp-task-total"
            className="font-serif-medium text-[22px] leading-[28px] text-ink"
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
              className="justify-center active:opacity-70"
              style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
            >
              <View
                className={`flex-row items-center gap-1.5 rounded-full border-2 px-2.5 py-1 ${look.box}`}
                // Chosen: ringed in ink and set in bold, never by colour alone.
                style={{ borderColor: chosen ? tokens.ink : "transparent" }}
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
              </View>
            </Pressable>
          );
        })}

        <Pressable
          testID="wp-count-delayed"
          accessibilityRole={lateButton ? "button" : undefined}
          accessibilityState={
            lateButton ? { selected: filter.late } : undefined
          }
          // Nothing is late: there is nothing to list, so the chip is not a button.
          disabled={!lateButton}
          onPress={() => toggleFilter({ late: true })}
          className="justify-center active:opacity-70"
          style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
        >
          <View
            className={`flex-row items-center gap-1.5 rounded-full border-2 px-2.5 py-1 ${summary.delayed > 0 ? "bg-warning-tint" : "bg-paper-2"}`}
            style={{ borderColor: filter.late ? tokens.ink : "transparent" }}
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
                ? t("labor.weekPlan.summary.delayed", {
                    count: summary.delayed,
                  })
                : t("labor.weekPlan.summary.delayedNone")}
            </Text>
          </View>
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
              className="justify-center active:opacity-70"
              style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
            >
              <View
                className={`flex-row items-center gap-1 rounded-[10px] px-2.5 py-1 ${chosen ? "bg-paper-2" : "bg-card"}`}
                style={{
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
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
