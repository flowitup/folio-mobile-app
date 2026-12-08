import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform } from "react-native";
import type { DimensionValue, StyleProp, ViewStyle } from "react-native";

import { useTokens } from "@/theme/tokens";

/**
 * Whether the system asks for less motion; follows the switch while mounted. `null` until the
 * system has answered, so nothing starts moving before it is known.
 */
export function useReduceMotion(): boolean | null {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (alive) setReduce(value);
    });
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduce,
    );
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  return reduce;
}

/** One pulse, 1 → 0.55 → 1, takes 1.2 s (design spec §2.6). */
export const SKELETON_PULSE_MS = 1200;
export const SKELETON_MIN_OPACITY = 0.55;

/**
 * A loading block (design spec §2.6, L12): `surface2`, radius 8, as high as the text it stands
 * for (a 34 sp figure → 28 × 140), in the same layout as the loaded card. Never "0,00 €" or an
 * empty chart while a figure loads. Still when "reduce motion" is on. Hidden from screen
 * readers: the screen says it is loading once, not once per block.
 */
export function Skeleton({
  width,
  height,
  radius = 8,
  style,
  testID,
}: {
  width: DimensionValue;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const tokens = useTokens();
  const reduceMotion = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    opacity.setValue(1);
    if (reduceMotion !== false) return;
    const half = {
      duration: SKELETON_PULSE_MS / 2,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: Platform.OS !== "web",
    };
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { ...half, toValue: SKELETON_MIN_OPACITY }),
        Animated.timing(opacity, { ...half, toValue: 1 }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [reduceMotion, opacity]);

  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: tokens.paper2,
          opacity,
        },
        style,
      ]}
    />
  );
}
