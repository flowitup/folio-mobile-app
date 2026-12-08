import { useColorScheme } from "nativewind";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import type { Ref } from "react";

import { useTokens } from "@/theme/tokens";
import type { Tokens } from "@/theme/tokens";

type Variant = "primary" | "secondary" | "danger" | "ghost";
type Size = "lg" | "md" | "sm";

type Props = Omit<PressableProps, "children" | "style"> & {
  label: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  /** The pressable itself, e.g. to move the screen-reader focus onto it (B11 dialogs). */
  ref?: Ref<View>;
};

/**
 * Minimum drawn heights (design spec §1.4 and §2.1, L8, T-38). Never a fixed height: a label
 * that wraps at font 150 % makes the button taller instead of being cut. `lg` is the sheet
 * footer button (52); `sm` is the platform's touch minimum (44 pt iOS, 48 dp Android), no
 * longer a 35 dp box.
 */
export const BUTTON_MIN_HEIGHT: Record<Size, number> = {
  lg: 52,
  md: 48,
  sm: Platform.OS === "ios" ? 44 : 48,
};

/** App buttons are Inter 600: 16 / 22 (type step 3); `lg` 18 / 24, `sm` 13 / 18. */
const LABEL_SIZE: Record<Size, { fontSize: number; lineHeight: number }> = {
  lg: { fontSize: 18, lineHeight: 24 },
  md: { fontSize: 16, lineHeight: 22 },
  sm: { fontSize: 13, lineHeight: 18 },
};

type Look = { fill: string; edge?: string; label: string };

/**
 * Design spec §2.1: primary = `accent` fill with an `onAccent` label (orange with ink text,
 * L1); secondary = outline (`surface` fill, 1 px `lineStrong` edge, `ink` label); danger = the
 * same outline in the danger colours; ghost = the label only. Disabled: `surface2` fill and a
 * `muted` label.
 */
function look(variant: Variant, tokens: Tokens, disabled: boolean): Look {
  if (disabled) {
    if (variant === "ghost")
      return { fill: "transparent", label: tokens.muted };
    return {
      fill: tokens.paper2,
      edge: variant === "primary" ? undefined : tokens.line,
      label: tokens.muted,
    };
  }
  switch (variant) {
    case "primary":
      return { fill: tokens.accent, label: tokens.onAccent };
    case "secondary":
      return { fill: tokens.card, edge: tokens.lineStrong, label: tokens.ink };
    case "danger":
      return {
        fill: tokens.card,
        edge: tokens.negative,
        label: tokens.negativeInk,
      };
    case "ghost":
      return { fill: "transparent", label: tokens.ink };
  }
}

/** Android presses with a ripple (design spec §1.4); iOS and the web dim to 0.7. */
const RIPPLE = {
  light: "rgba(26,26,26,0.08)",
  dark: "rgba(241,236,227,0.10)",
};

/**
 * The app's button. Busy (design spec §2.1): the label stays, a 16 px spinner sits before it,
 * and a second press does nothing.
 *
 * R2 / J2-035 ("Đăng" for "Đăng nhập" / "Đăng xuất" on Android, intermittent, Vietnamese):
 * Android drew the label a hair wider than it had measured it, so a label box sized to its
 * text wrapped the last word onto a second line that the one-line box hid. At rest the label
 * spans the whole button and is centred, so it is laid out far wider than its text; a label
 * that really is too long wraps and the button grows (minimum heights only, here and at the
 * call sites). Android also uses the simple line breaker for it.
 *
 * Wave 7 (native-rootcause.md, cause 2): the label spans the button because the button is a
 * column whose children stretch across it, never through `flexGrow` on the label. React
 * Native's Yoga keeps the StretchFlexBasis erratum, so a growing label stretched the button
 * itself to the whole row on the phone (Ghi chú "+", the devis-detail gap) and, in a `flex: 1`
 * button, was measured at width 0 (Android: one character per line, ~380 dp buttons).
 */
export function Button({
  ref,
  label,
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className,
  style,
  ...rest
}: Props & { className?: string }) {
  const tokens = useTokens();
  const scheme = useColorScheme().colorScheme === "dark" ? "dark" : "light";
  const inactive = Boolean(disabled) || loading;
  const colors = look(variant, tokens, Boolean(disabled) && !loading);
  const android = Platform.OS === "android";
  const { testID } = rest;
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      android_ripple={
        android && !inactive
          ? { color: RIPPLE[scheme], foreground: true }
          : undefined
      }
      className={`${!android && !inactive ? "active:opacity-70" : ""} ${className ?? ""}`}
      style={[
        {
          // At rest a column: the label stretches across (R2) without growing (cause 2 above).
          // Busy: the spinner, then the label, side by side and centred.
          flexDirection: loading ? "row" : "column",
          alignItems: loading ? "center" : "stretch",
          justifyContent: "center",
          gap: 8,
          minHeight: BUTTON_MIN_HEIGHT[size],
          paddingHorizontal: size === "sm" ? 12 : 14,
          paddingVertical: 6,
          borderRadius: 12,
          backgroundColor: colors.fill,
          // Keeps the ripple inside the rounded corners.
          overflow: android ? "hidden" : undefined,
        },
        colors.edge ? { borderWidth: 1, borderColor: colors.edge } : null,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <View
          testID={testID ? `${testID}-spinner` : undefined}
          style={{
            width: 16,
            height: 16,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ActivityIndicator
            size="small"
            color={colors.label}
            style={{ transform: [{ scale: 0.8 }] }}
          />
        </View>
      ) : null}
      <Text
        testID={testID ? `${testID}-label` : undefined}
        textBreakStrategy="simple"
        style={{
          ...LABEL_SIZE[size],
          fontFamily: "Inter_600SemiBold",
          color: colors.label,
          textAlign: "center",
          // Never flexGrow (cause 2 above). Busy, in the row, it may wrap next to the spinner;
          // at rest, in the column, its height is never squeezed.
          flexShrink: loading ? 1 : 0,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
