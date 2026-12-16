/**
 * The week at a glance: how many jobs went as planned, the four figures (on plan, off plan,
 * blocked, left), the progress bar and one tile per day. All counted here from the items: the
 * API has no summary.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View, useWindowDimensions } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { formatDayMonth } from "@/lib/format/date";
import { countItems, dayRel, dowKey } from "@/lib/labor/week-plan";
import type { StatusKey } from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import { Cap, DayTicks, statusFill } from "./week-plan-parts";

const TILE_GAP = 6;
/** Above this text size the day tiles go on two rows: one row would cut "T5 17". */
const TWO_ROWS_FROM_FONT_SCALE = 1.2;

const KPIS: { key: StatusKey; label: string }[] = [
  { key: "done", label: "onPlan" },
  { key: "partial", label: "off" },
  { key: "skipped", label: "blocked" },
  { key: "todo", label: "remaining" },
];

export function WeekStrip({ onGoToDay }: { onGoToDay: (day: string) => void }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { fontScale } = useWindowDimensions();
  const { today, weekNumber, days, byDay } = useWeekPlanContext();
  const counts = countItems(days.flatMap((day) => byDay[day] ?? []));
  const [rowWidth, setRowWidth] = useState(0);
  const columns =
    fontScale > TWO_ROWS_FROM_FONT_SCALE
      ? Math.ceil(days.length / 2)
      : days.length;
  const tileWidth =
    rowWidth > 0
      ? Math.floor((rowWidth - TILE_GAP * (columns - 1)) / columns)
      : 0;

  return (
    <Card radius={16} elevated className="gap-3" testID="wp-strip">
      <View>
        <Cap>{t("labor.weekPlan.strip.caption", { week: weekNumber })}</Cap>
        <View className="flex-row flex-wrap items-baseline gap-x-2">
          <Text
            testID="wp-done-total"
            className="font-serif-medium text-[30px] leading-[36px] text-ink"
          >
            {counts.done}/{counts.total}
          </Text>
          <Text className="shrink font-sans text-[14px] leading-[20px] text-ink">
            {t("labor.weekPlan.strip.doneOfTotal")}
          </Text>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-x-4 gap-y-1.5">
        {KPIS.map(({ key, label }) => (
          <View
            key={key}
            testID={`wp-kpi-${key}`}
            accessible
            accessibilityLabel={`${counts[key]} ${t(`labor.weekPlan.strip.kpi.${label}`)}, ${t(`labor.weekPlan.strip.kpi.${label}Hint`)}`}
            className="flex-row items-center gap-1.5"
          >
            <View
              style={{
                width: 9,
                height: 9,
                borderRadius: 3,
                ...(key === "todo"
                  ? { borderWidth: 1, borderColor: tokens.lineStrong }
                  : { backgroundColor: statusFill(key, tokens) }),
              }}
            />
            <Text className="font-sans-semibold text-[14px] leading-[20px] text-ink">
              {counts[key]}
            </Text>
            <Text className="font-sans text-[13.5px] leading-[20px] text-ink">
              {t(`labor.weekPlan.strip.kpi.${label}`)}
            </Text>
          </View>
        ))}
      </View>
      <View
        testID="wp-bar"
        accessible
        accessibilityRole="image"
        accessibilityLabel={t("labor.weekPlan.strip.barAria", {
          ...counts,
          count: counts.total,
        })}
        className="h-2 flex-row overflow-hidden rounded-full bg-paper-2"
      >
        {KPIS.map(({ key }) =>
          counts[key] > 0 ? (
            <View
              key={key}
              style={{
                flex: counts[key],
                backgroundColor:
                  key === "todo" ? "transparent" : statusFill(key, tokens),
              }}
            />
          ) : null,
        )}
      </View>
      <View
        className="flex-row flex-wrap"
        style={{ gap: TILE_GAP }}
        onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
      >
        {days.map((day) => {
          const items = byDay[day] ?? [];
          const rel = dayRel(day, today);
          const dayCounts = countItems(items);
          return (
            <Pressable
              key={day}
              testID={`wp-tile-${day}`}
              accessibilityRole="button"
              accessibilityLabel={t("labor.weekPlan.strip.dayAria", {
                day: t(`labor.weekPlan.dow.long.${dowKey(day)}`),
                date: formatDayMonth(day),
                total: dayCounts.total,
                count: dayCounts.total,
                done: dayCounts.done,
                partial: dayCounts.partial,
                skipped: dayCounts.skipped,
              })}
              onPress={() => onGoToDay(day)}
              className={`items-center gap-1 rounded-[12px] border px-1 py-1.5 active:opacity-70 ${
                rel === "today"
                  ? "border-accent bg-accent-tint"
                  : rel === "future"
                    ? "border-dashed border-line-2 bg-card"
                    : "border-line bg-paper"
              }`}
              style={[
                { minHeight: BUTTON_MIN_HEIGHT.sm },
                tileWidth > 0
                  ? { width: tileWidth }
                  : { flexGrow: 1, flexBasis: 0 },
              ]}
            >
              <Text className="font-sans-semibold text-[13px] leading-[17px] text-ink">
                {t(`labor.weekPlan.dow.short.${dowKey(day)}`)}
              </Text>
              <Text className="font-mono-regular text-[12.5px] leading-[16px] text-muted">
                {Number(day.slice(8, 10))}
              </Text>
              <DayTicks statuses={items.map((item) => item.status)} />
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}
