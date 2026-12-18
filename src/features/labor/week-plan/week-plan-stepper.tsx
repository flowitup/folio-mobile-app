/**
 * A day's quantity as a stepper: a big − and + around the figure. A press moves it by one;
 * holding a button keeps counting. The figure itself is a field: a tap on it brings the
 * decimal keypad, for 2,5 m² or a large number.
 */

import { useEffect, useRef } from "react";
import {
  Keyboard,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";

import { Icon } from "@/components/ui/icon";
import { stepQty } from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { QtyField } from "./week-plan-parts";

/** The side of the − and + buttons: above the 44 / 48 pt touch target on both platforms. */
export const STEPPER_BUTTON = 48;
/** While a button is held, the quantity moves this often. */
export const STEPPER_REPEAT_MS = 110;

interface QtyStepperProps {
  value: number | null;
  unit: string | null;
  /** − or + moved the quantity: on screen at once, saved after a short pause. */
  onStep: (value: number | null) => void;
  /** A quantity typed in the field. */
  onType: (value: number | null) => void;
  /** The field was left: save now. */
  onCommit: () => void;
  /** What the field and the two buttons are called, e.g. "Số lượng Thứ 4: Lắp cửa". */
  label: string;
  decreaseLabel: string;
  increaseLabel: string;
  /** Ends the test ids of the row: `wp-stepper-`, `wp-minus-`, `wp-qty-` (the field), `wp-plus-`. */
  id: string;
}

export function QtyStepper({
  value,
  unit,
  onStep,
  onType,
  onCommit,
  label,
  decreaseLabel,
  increaseLabel,
  id,
}: QtyStepperProps) {
  const { fontScale } = useWindowDimensions();
  // What a held button counts from: the last quantity stepped to, before it is drawn again.
  const latest = useRef(value);
  const step = useRef(onStep);
  useEffect(() => {
    latest.current = value;
    step.current = onStep;
  });
  const repeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (repeat.current) clearInterval(repeat.current);
    repeat.current = null;
  };
  useEffect(() => stop, []);

  const move = (delta: 1 | -1) => {
    const next = stepQty(latest.current, delta);
    if (next === latest.current) return false;
    latest.current = next;
    step.current(next);
    return true;
  };
  const press = (delta: 1 | -1) => {
    // A figure being typed is done with: the field shows the quantity stepped to.
    Keyboard.dismiss();
    move(delta);
  };
  const hold = (delta: 1 | -1) => {
    stop();
    repeat.current = setInterval(() => {
      // Down at 0: nothing left to count.
      if (!move(delta)) stop();
    }, STEPPER_REPEAT_MS);
  };
  const atFloor = value === null || value <= 0;

  return (
    <View testID={`wp-stepper-${id}`} className="flex-row items-center gap-1.5">
      <StepButton
        testID={`wp-minus-${id}`}
        icon="minus"
        label={decreaseLabel}
        disabled={atFloor}
        onPress={() => press(-1)}
        onHold={() => hold(-1)}
        onRelease={stop}
      />
      {/* Wide enough for "12,5" at any text size. */}
      <View style={{ width: Math.round(84 * Math.min(1.6, fontScale)) }}>
        <QtyField
          testID={`wp-qty-${id}`}
          value={value}
          onEdit={onType}
          onCommit={onCommit}
          placeholder="0"
          returnKeyType="done"
          accessibilityLabel={label}
          className="px-[6px]"
          style={{ fontSize: 22, textAlign: "center" }}
        />
      </View>
      <StepButton
        testID={`wp-plus-${id}`}
        icon="plus"
        label={increaseLabel}
        onPress={() => press(1)}
        onHold={() => hold(1)}
        onRelease={stop}
      />
      {unit ? (
        <Text className="shrink font-sans text-[13px] leading-[18px] text-muted">
          {unit}
        </Text>
      ) : null}
    </View>
  );
}

function StepButton({
  icon,
  label,
  disabled = false,
  onPress,
  onHold,
  onRelease,
  testID,
}: {
  icon: "minus" | "plus";
  label: string;
  disabled?: boolean;
  onPress: () => void;
  onHold: () => void;
  onRelease: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onHold}
      onPressOut={onRelease}
      delayLongPress={350}
      className={`items-center justify-center rounded-full border active:opacity-70 ${disabled ? "border-line bg-paper-2" : "border-line-strong bg-card"}`}
      style={{ width: STEPPER_BUTTON, height: STEPPER_BUTTON }}
    >
      <Icon
        name={icon}
        size={22}
        color={disabled ? tokens.muted : tokens.ink}
      />
    </Pressable>
  );
}
