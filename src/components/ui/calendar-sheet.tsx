import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
  capitalizeFirst,
  formatMonth,
  localeTag,
  parseIsoDate,
  shiftMonth,
  toIsoDate,
} from "@/lib/format/date";
import { useTokens } from "@/theme/tokens";

/** The 44 x 44 day cell of the design spec (R5 fallback). */
const CELL = "h-[44px] w-[44px]";

/** The weeks of `YYYY-MM`, Monday first: seven ISO days per row, null outside the month. */
export function monthWeeks(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= days; day += 1) {
    cells.push(`${month}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Narrow weekday names from Monday in the UI language: `T2`…`CN`, `L`…`D`, `M`…`S`. */
export function weekdayInitials(tag: string = localeTag()): string[] {
  const format = new Intl.DateTimeFormat(tag, { weekday: "narrow" });
  // 1 January 2024 is a Monday.
  return Array.from({ length: 7 }, (_, i) =>
    format.format(new Date(2024, 0, 1 + i)),
  );
}

/** `initial` held inside the inclusive ISO bounds. */
function clampDay(initial: string, min?: string, max?: string): string {
  if (min !== undefined && initial < min) return min;
  if (max !== undefined && initial > max) return max;
  return initial;
}

type Props = {
  /** ISO `YYYY-MM-DD` shown as picked when the sheet opens. */
  initial: string;
  /** Inclusive ISO `YYYY-MM-DD` bounds: days past them are dimmed and inert. */
  minimumDate?: string;
  maximumDate?: string;
  onCancel: () => void;
  onChoose: (iso: string) => void;
  testID?: string;
};

/**
 * The app's own calendar (design spec, Android R5 fallback): the Android system dialog follows
 * the phone's language, never the app's (Vietnamese by default, whatever the phone says), and
 * `@react-native-community/datetimepicker` reads `locale` on iOS only. Month title 18 / 600,
 * week from Monday, 44 x 44 day cells, today ringed 1 px `lineStrong`, the picked day filled
 * `ink`; nothing changes until "Chọn".
 */
export function CalendarSheet({
  initial,
  minimumDate,
  maximumDate,
  onCancel,
  onChoose,
  testID = "calendar",
}: Props) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const [picked, setPicked] = useState(() =>
    clampDay(initial, minimumDate, maximumDate),
  );
  const [month, setMonth] = useState(() => picked.slice(0, 7));
  const today = toIsoDate(new Date());
  const prevDisabled =
    minimumDate !== undefined && month <= minimumDate.slice(0, 7);
  const nextDisabled =
    maximumDate !== undefined && month >= maximumDate.slice(0, 7);
  const spoken = new Intl.DateTimeFormat(localeTag(), {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    // The sheet's box (rounded top, paper fill, bottom space) is the caller's: one box, not two.
    <View testID={testID} className="px-4 pb-4 pt-3">
      <View className="flex-row items-center justify-between">
        <Pressable
          testID={`${testID}-prev`}
          onPress={() => setMonth(shiftMonth(month, -1))}
          disabled={prevDisabled}
          accessibilityRole="button"
          accessibilityLabel={t("shellSheets.prevMonth")}
          accessibilityState={{ disabled: prevDisabled }}
          className={`${CELL} items-center justify-center rounded-full active:opacity-70 ${prevDisabled ? "opacity-30" : ""}`}
        >
          <Icon name="chevron-left" size={20} color={tokens.ink} />
        </Pressable>
        <Text
          testID={`${testID}-month`}
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          className="flex-1 text-center font-sans-semibold text-[18px] leading-[24px] text-ink"
        >
          {capitalizeFirst(formatMonth(month))}
        </Text>
        <Pressable
          testID={`${testID}-next`}
          onPress={() => setMonth(shiftMonth(month, 1))}
          disabled={nextDisabled}
          accessibilityRole="button"
          accessibilityLabel={t("shellSheets.nextMonth")}
          accessibilityState={{ disabled: nextDisabled }}
          className={`${CELL} items-center justify-center rounded-full active:opacity-70 ${nextDisabled ? "opacity-30" : ""}`}
        >
          <Icon name="chevron-right" size={20} color={tokens.ink} />
        </Pressable>
      </View>

      <View
        className="mt-2 flex-row justify-between"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {weekdayInitials().map((name, i) => (
          <Text
            key={i}
            numberOfLines={1}
            className="w-[44px] text-center font-sans-medium text-[12px] leading-[16px] text-muted"
          >
            {name}
          </Text>
        ))}
      </View>

      {monthWeeks(month).map((week, row) => (
        <View key={row} className="flex-row justify-between">
          {week.map((iso, col) => {
            if (!iso) return <View key={col} className={CELL} />;
            const selected = iso === picked;
            const disabled =
              (minimumDate !== undefined && iso < minimumDate) ||
              (maximumDate !== undefined && iso > maximumDate);
            const ring = !selected && iso === today;
            const day = parseIsoDate(iso) ?? new Date();
            return (
              <Pressable
                key={iso}
                testID={`${testID}-day-${iso}`}
                onPress={() => setPicked(iso)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={capitalizeFirst(spoken.format(day))}
                accessibilityState={{ selected, disabled }}
                className={`${CELL} items-center justify-center rounded-full ${selected ? "bg-ink" : ""} ${ring ? "border border-line-strong" : ""} ${disabled ? "opacity-30" : "active:opacity-70"}`}
              >
                <Text
                  className={`text-[15px] leading-[20px] ${selected ? "font-sans-semibold text-on-ink" : "font-sans text-ink"}`}
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {day.getDate()}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}

      <View className="mt-3 flex-row flex-wrap justify-end gap-2">
        <Button
          testID={`${testID}-cancel`}
          variant="secondary"
          label={t("common.cancel")}
          onPress={onCancel}
        />
        <Button
          testID={`${testID}-choose`}
          label={t("shellSheets.choose")}
          onPress={() => onChoose(picked)}
        />
      </View>
    </View>
  );
}
