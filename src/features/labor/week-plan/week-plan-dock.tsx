/**
 * The chip that floats at the bottom of the weekly plan: "Việc của tôi", with how many of the
 * owner's tasks are still open. One tap opens their checklist.
 *
 * The plan is drawn inside the labor tab's scroller, and the chip must not scroll with it: the
 * screen mounts `WeekPlanDock` beside its scroller, and the plan says through `useWeekPlanDock`
 * what the chip shows. One plan is on screen at a time, so one module-level value is enough.
 */

import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useKeyboardShown } from "@/components/shell/use-keyboard-shown";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useAnySheetOpen } from "@/components/ui/sheet";
import { cardShadow, useTokens } from "@/theme/tokens";

/** Gap between the chip and the bottom of the screen (the top of the tab bar). */
const DOCK_GAP = 12;

/** Bottom padding the scroller under the chip needs, so its last card clears it. */
export const WEEK_PLAN_DOCK_RESERVE =
  DOCK_GAP + BUTTON_MIN_HEIGHT.sm + DOCK_GAP;

export interface WeekPlanDockValue {
  /** The owner's tasks of the week not done yet. */
  open: number;
  total: number;
  onPress: () => void;
}

let current: WeekPlanDockValue | null = null;
const listeners = new Set<() => void>();

function publish(value: WeekPlanDockValue | null) {
  current = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Called by the plan: what the chip shows, or null for no chip. The chip goes with the plan. */
export function useWeekPlanDock(
  open: number,
  total: number,
  onPress: (() => void) | null,
): void {
  useEffect(() => {
    publish(onPress ? { open, total, onPress } : null);
  }, [open, total, onPress]);
  useEffect(() => () => publish(null), []);
}

/** Mounted by the screen, after its scroller. Draws nothing while no plan asks for the chip. */
export function WeekPlanDock() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const value = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const sheetOpen = useAnySheetOpen();
  const keyboardShown = useKeyboardShown();
  // Under a sheet or the keyboard the chip is neither drawn nor announced.
  if (!value || sheetOpen || keyboardShown) return null;

  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 items-center"
      style={{ bottom: DOCK_GAP }}
    >
      <Pressable
        testID="wp-owner-chip"
        accessibilityRole="button"
        accessibilityLabel={
          value.open > 0
            ? t("labor.weekPlan.owner.chipOpenAria", { count: value.open })
            : value.total > 0
              ? t("labor.weekPlan.owner.chipDoneAria")
              : t("labor.weekPlan.owner.title")
        }
        onPress={value.onPress}
        className="flex-row items-center gap-2 rounded-full border border-line-strong bg-card px-4 active:opacity-80"
        style={[{ minHeight: BUTTON_MIN_HEIGHT.sm }, cardShadow(tokens)]}
      >
        <Icon name="list-checks" size={18} color={tokens.ink} />
        <Text className="font-sans-semibold text-[14px] leading-[20px] text-ink">
          {t("labor.weekPlan.owner.title")}
        </Text>
        {value.open > 0 ? (
          // How many are still to do: a figure, never colour alone.
          <View
            testID="wp-owner-chip-count"
            className="items-center justify-center rounded-full bg-ink px-1.5"
            style={{ minWidth: 22, minHeight: 22 }}
          >
            <Text className="font-mono text-[12.5px] leading-[17px] text-on-ink">
              {value.open}
            </Text>
          </View>
        ) : value.total > 0 ? (
          <Icon
            testID="wp-owner-chip-done"
            name="check"
            size={16}
            color={tokens.positiveInk}
          />
        ) : null}
      </Pressable>
    </View>
  );
}
