import { Pressable, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
  capitalizeFirst,
  formatMonth,
  formatMonthShort,
  shiftMonth,
} from "@/lib/format/date";
import { INK_BLOCK, useTokens } from "@/theme/tokens";

type Props = {
  /** `YYYY-MM`. */
  value: string;
  onChange: (month: string) => void;
  testID?: string;
  /** Short "Thg 9" label inside a pill (screen headers) instead of the full month name. */
  compact?: boolean;
  /** `ink`: outlined pill on the 1b ink block (ink-block line, on-ink label). */
  tone?: "paper" | "ink";
  /** Accessibility labels of the arrows. */
  prevLabel?: string;
  nextLabel?: string;
  /** Inclusive `YYYY-MM` bounds: the arrow past a bound is dimmed and inert. */
  min?: string;
  max?: string;
};

/**
 * J2-004: each arrow is drawn at least the platform's touch minimum (44 pt iOS, 48 dp Android and
 * the web build), not a 32 pt box widened by a hit slop.
 *
 * Wave 7, item 8 (Tech Lead, 17:25Z, answer B): the app has no month chooser, so the month
 * between the arrows is plain text and must not look like a button. The outline and the fill sit
 * on each round arrow, never around the month: tapping "Tháng 12" did nothing on the iPhone
 * because nothing is there to open.
 */
const ARROW_TARGET = {
  minWidth: BUTTON_MIN_HEIGHT.sm,
  minHeight: BUTTON_MIN_HEIGHT.sm,
};

/** Month stepper (two round outlined touch-size arrows, the month as plain text between them) used by labor and invoice month views. */
export function MonthPicker({
  value,
  onChange,
  testID,
  compact = false,
  tone = "paper",
  prevLabel,
  nextLabel,
  min,
  max,
}: Props) {
  const tokens = useTokens();
  const ink = tone === "ink";
  const arrow = ink ? INK_BLOCK.muted : tokens.muted;
  const prevDisabled = min !== undefined && value <= min;
  const nextDisabled = max !== undefined && value >= max;
  // The 1 px line and the fill of the old pill, now on each arrow only (item 8, answer B).
  const outline = ink
    ? "border-ink-block-line bg-transparent"
    : "border-line bg-card";
  return (
    <View
      className={`flex-row items-center self-start ${compact ? "" : "mb-3 justify-between self-stretch"}`}
      testID={testID}
    >
      <Pressable
        onPress={() => onChange(shiftMonth(value, -1))}
        disabled={prevDisabled}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={prevLabel}
        accessibilityState={{ disabled: prevDisabled }}
        className={`items-center justify-center rounded-full border active:opacity-70 ${outline} ${prevDisabled ? "opacity-30" : ""}`}
        style={ARROW_TARGET}
        testID={testID ? `${testID}-prev` : undefined}
      >
        <Icon name="chevron-left" size={16} color={arrow} />
      </Pressable>
      <Text
        testID={testID ? `${testID}-label` : undefined}
        className={`px-1.5 font-sans-semibold text-[13px] ${ink ? "text-on-ink-block" : "text-ink"}`}
      >
        {capitalizeFirst(compact ? shortMonthLabel(value) : formatMonth(value))}
      </Text>
      <Pressable
        onPress={() => onChange(shiftMonth(value, 1))}
        disabled={nextDisabled}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={nextLabel}
        accessibilityState={{ disabled: nextDisabled }}
        className={`items-center justify-center rounded-full border active:opacity-70 ${outline} ${nextDisabled ? "opacity-30" : ""}`}
        style={ARROW_TARGET}
        testID={testID ? `${testID}-next` : undefined}
      >
        <Icon name="chevron-right" size={16} color={arrow} />
      </Pressable>
    </View>
  );
}

/** `YYYY-MM` → short month in the active locale (`Thg 9`, `sept.`, `Sep`). */
export function shortMonthLabel(month: string): string {
  return formatMonthShort(month);
}
