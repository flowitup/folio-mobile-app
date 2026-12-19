/**
 * The top of the weekly plan, the only part that stays on screen while the page scrolls: one
 * row for the week (‹ Tuần 51 ›, saved or read only, then the week's summary chips, all on one
 * line that scrolls sideways) and, under it, the day strip.
 *
 * The plan is drawn inside the labor tab's scroller, and a scroller only pins its own direct
 * children. So the screen mounts `WeekPlanBar` as a child of its scroller (in a view styled by
 * `weekPlanBarFrame`, listed in `stickyHeaderIndices`), and the plan says through
 * `useWeekPlanBar` what the bar shows, as the floating chip does (`week-plan-dock`). One plan
 * is on screen at a time, so one module-level value is enough. A plan drawn without a screen
 * that pins it (`barHosted` false) draws the bar itself, in the flow.
 */

import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { ViewStyle } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { formatWeekRange } from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";
import type { Tokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import { DayStrip } from "./week-plan-day-strip";
import { Stamp } from "./week-plan-parts";
import { WeekSummary } from "./week-plan-summary";

/** The page's side padding: the bar's rows run to both edges of the screen. */
const PAGE_PADDING = 16;
/** Air over the bar and under it; the page's own gap follows. */
const BAR_PADDING = 6;

/**
 * The style of the view the screen pins. It covers the page from edge to edge, so the cards
 * that scroll under it do not show through, and it takes back part of the page's gap over and
 * under it: the bar has its own air.
 */
export function weekPlanBarFrame(tokens: Tokens): ViewStyle {
  return {
    marginHorizontal: -PAGE_PADDING,
    paddingHorizontal: PAGE_PADDING,
    marginTop: -BAR_PADDING,
    marginBottom: -8,
    backgroundColor: tokens.paper,
  };
}

/**
 * `stickyHeaderIndices` of the two labor screens: the bar is the third child of their
 * scroller, after the title and the segments (children that draw nothing are not counted).
 */
export const WEEK_PLAN_BAR_STICKY = [2];

let current: ReactNode = null;
const listeners = new Set<() => void>();

function publish(node: ReactNode) {
  current = node;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Called by the plan on every render: what the pinned bar shows, or null when the plan draws
 * its bar itself. Published before the screen is painted, so the bar never lags a frame
 * behind the list under it. The bar goes with the plan.
 */
export function useWeekPlanBar(node: ReactNode): void {
  useLayoutEffect(() => {
    publish(node);
  });
  useEffect(() => () => publish(null), []);
}

/** Mounted by the screen, inside the view its scroller pins. Empty while no plan is shown. */
export function WeekPlanBar() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

export interface WeekBarProps {
  /** The week's tasks have been read: the summary and the days can be drawn. */
  ready: boolean;
  saving: boolean;
  /** The week shown is the one of today. */
  isThisWeek: boolean;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
  onThisWeek: () => void;
  /** The day whose tasks are listed; null while the list shows the whole week. */
  selectedDay: string | null;
  onSelectDay: (day: string) => void;
}

/** The bar itself. Reads the plan's context: the plan wraps it in its provider. */
export function WeekBar({
  ready,
  saving,
  isThisWeek,
  onPreviousWeek,
  onNextWeek,
  onThisWeek,
  selectedDay,
  onSelectDay,
}: WeekBarProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { canEdit, weekNumber, days } = useWeekPlanContext();
  const weekLabel = t("labor.weekPlan.weekNumber", { week: weekNumber });

  return (
    <View
      testID="wp-bar"
      className="border-b border-line"
      style={{ gap: BAR_PADDING, paddingVertical: BAR_PADDING }}
    >
      <ScrollView
        horizontal
        testID="wp-summary-chips"
        accessibilityLabel={t("labor.weekPlan.summary.title", {
          week: weekNumber,
        })}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        // The row runs to both edges of the screen; its first button lines up with the cards.
        style={{ marginHorizontal: -PAGE_PADDING }}
        contentContainerStyle={{
          alignItems: "center",
          gap: 6,
          paddingHorizontal: PAGE_PADDING,
        }}
      >
        <WeekArrow
          testID="wp-prev-week"
          icon="chevron-left"
          label={t("labor.weekPlan.prevWeek")}
          onPress={onPreviousWeek}
        />
        <View
          testID="wp-week"
          className="px-1"
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={[
            weekLabel,
            formatWeekRange(days[0], days[days.length - 1]),
            isThisWeek ? t("labor.weekPlan.thisWeek") : null,
          ]
            .filter(Boolean)
            .join(", ")}
        >
          <Text
            testID="wp-week-number"
            className={`font-serif-medium text-[17px] leading-[22px] ${isThisWeek ? "text-accent-ink" : "text-ink"}`}
          >
            {weekLabel}
          </Text>
          <Text
            testID="wp-week-range"
            className="font-mono-regular text-[12px] leading-[16px] text-muted"
          >
            {formatWeekRange(days[0], days[days.length - 1])}
          </Text>
        </View>
        <WeekArrow
          testID="wp-next-week"
          icon="chevron-right"
          label={t("labor.weekPlan.nextWeek")}
          onPress={onNextWeek}
        />
        {isThisWeek ? null : (
          <Pressable
            testID="wp-back-to-this-week"
            accessibilityRole="button"
            onPress={onThisWeek}
            hitSlop={8}
            className="justify-center px-1 active:opacity-70"
            style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
          >
            <Text className="font-sans-medium text-[13.5px] leading-[19px] text-accent-ink underline">
              {t("labor.weekPlan.backToThisWeek")}
            </Text>
          </Pressable>
        )}
        {canEdit ? (
          // Every change is saved as it is made: this mark says so, there is no "save the
          // plan" button to press. A mark only, so the chips after it do not move while a
          // save runs; a screen reader hears "Đã lưu" or "Đang lưu…".
          <View
            testID="wp-save-state"
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={
              saving
                ? t("labor.weekPlan.saving.saving")
                : t("labor.weekPlan.saving.saved")
            }
            className={`items-center justify-center rounded-full ${saving ? "bg-warning-tint" : "bg-positive-tint"}`}
            style={{ width: 26, height: 26 }}
          >
            <Icon
              name={saving ? "refresh-cw" : "check"}
              size={14}
              color={saving ? tokens.warningInk : tokens.positiveInk}
            />
          </View>
        ) : (
          <Stamp
            testID="wp-read-only"
            tone="muted"
            icon="lock"
            label={t("labor.weekPlan.readOnly")}
          />
        )}
        {ready ? <WeekSummary /> : null}
      </ScrollView>
      {ready ? (
        <DayStrip selected={selectedDay} onSelect={onSelectDay} />
      ) : null}
    </View>
  );
}

function WeekArrow({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: "chevron-left" | "chevron-right";
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="items-center justify-center rounded-xl border border-line-strong bg-card active:opacity-70"
      style={{
        minWidth: BUTTON_MIN_HEIGHT.sm,
        minHeight: BUTTON_MIN_HEIGHT.sm,
      }}
    >
      <Icon name={icon} size={18} color={tokens.ink} />
    </Pressable>
  );
}
