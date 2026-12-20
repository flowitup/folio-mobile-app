/**
 * The days of the week on one line, Monday to Saturday (and Sunday when the week works on it).
 * A day is a button: it lists that day's tasks under the strip. Today stands out, the day
 * chosen is filled, and each day says how many tasks it has (one dot per task, a figure from
 * five on).
 *
 * The tiles share the width of the screen; at a larger text size they keep their width and the
 * strip scrolls sideways instead.
 */

import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { formatDayMonth } from "@/lib/format/date";
import { dayRel, dowKey, tasksOnDay } from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";

/** A day shows one dot per task up to this many; more is written as a figure. */
export const DAY_DOTS_MAX = 4;

interface DayStripProps {
  /** The day whose tasks are listed; null while the list shows the whole week. */
  selected: string | null;
  onSelect: (day: string) => void;
}

export function DayStrip({ selected, onSelect }: DayStripProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { fontScale } = useWindowDimensions();
  const { today, days, siteTasks } = useWeekPlanContext();
  // A tile is never narrower than a touch target, and grows with the text.
  const tileWidth = Math.round(BUTTON_MIN_HEIGHT.sm * Math.max(1, fontScale));

  return (
    <ScrollView
      horizontal
      testID="wp-day-strip"
      accessibilityLabel={t("labor.weekPlan.days.title")}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -16 }}
      contentContainerStyle={{ flexGrow: 1, gap: 4, paddingHorizontal: 16 }}
    >
      {days.map((day) => {
        const rel = dayRel(day, today);
        const count = tasksOnDay(siteTasks, day).length;
        const chosen = selected === day;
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
            onPress={() => onSelect(day)}
            className={`items-center justify-center rounded-[12px] px-0.5 py-1 active:opacity-70 ${chosen ? "bg-ink" : rel === "today" ? "bg-accent-tint" : "bg-card"}`}
            // Chosen: filled in ink. Today keeps a thick top edge, so it shows without colour.
            style={{
              flexGrow: 1,
              minWidth: tileWidth,
              minHeight: BUTTON_MIN_HEIGHT.sm,
              borderColor:
                chosen || rel === "today" ? tokens.ink : tokens.line2,
              borderWidth: 1,
              borderTopWidth: rel === "today" ? 3 : 1,
            }}
          >
            <Text
              className={`font-sans-semibold text-[12.5px] leading-[17px] ${chosen ? "text-on-ink" : "text-ink"}`}
            >
              {t(`labor.weekPlan.dow.short.${dowKey(day)}`)}
            </Text>
            <Text
              className={`font-mono-regular text-[12px] leading-[16px] ${chosen ? "text-on-ink" : "text-muted"}`}
            >
              {formatDayMonth(day).split("/")[0]}
            </Text>
            {/* How many tasks: read out by the tile's label, drawn as dots. */}
            <View
              testID={`wp-day-count-${day}`}
              className="flex-row items-center justify-center gap-[3px]"
              style={{ minHeight: 8 }}
            >
              {count > DAY_DOTS_MAX ? (
                <Text
                  className={`font-mono text-[10px] leading-[12px] ${chosen ? "text-on-ink" : "text-ink"}`}
                >
                  {count}
                </Text>
              ) : (
                Array.from({ length: count }, (_, index) => (
                  <View
                    key={index}
                    testID={`wp-day-dot-${day}`}
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: 2.5,
                      backgroundColor: chosen ? tokens.onInk : tokens.ink,
                    }}
                  />
                ))
              )}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
