import type { PropsWithChildren, ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { RowChevron } from "@/components/ui/typography";
import { cardShadow, useTokens } from "@/theme/tokens";

// Small presentational primitives grouped in one file: Card, Badge, ListRow, Checkbox, EmptyState, ErrorState.

/**
 * White (card) panel, 1px line, r12 by default. `radius` picks the 2a variants: 12 (tables),
 * 14 / 16 (expense and labor cards, which also carry the card shadow when `elevated`), and the
 * 1b sheet cards at 18 / 20.
 */
export function Card({
  children,
  className,
  style,
  radius = 12,
  elevated = false,
  padded = true,
  testID,
}: PropsWithChildren<{
  className?: string;
  style?: StyleProp<ViewStyle>;
  radius?: 12 | 14 | 16 | 18 | 20;
  elevated?: boolean;
  padded?: boolean;
  testID?: string;
}>) {
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      className={`border border-line bg-card ${padded ? "p-4" : ""} ${className ?? ""}`}
      style={[
        { borderRadius: radius },
        elevated ? cardShadow(tokens) : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "accent";
// Text on the accent and warning tints is ink. Success and danger use the text tokens
// (`positiveInk`, `negativeInk`, AA on their tints): `positive` and `negative` are fills.
const BADGE_TONE: Record<BadgeTone, { box: string; text: string }> = {
  neutral: { box: "bg-paper-2", text: "text-muted" },
  success: { box: "bg-positive-tint", text: "text-positive-ink" },
  warning: { box: "bg-warning-tint", text: "text-ink" },
  danger: { box: "bg-negative-tint", text: "text-negative-ink" },
  accent: { box: "bg-accent-tint", text: "text-ink" },
};

/** Tinted pill chip (12 / 500, type step 1) — shift chips, payment states, statuses. */
export function Badge({
  label,
  tone = "neutral",
  testID,
}: {
  label: string;
  tone?: BadgeTone;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className={`self-start rounded-full px-2.5 py-1 ${BADGE_TONE[tone].box}`}
    >
      <Text
        className={`font-sans-medium text-[12px] leading-[16px] ${BADGE_TONE[tone].text}`}
      >
        {label}
      </Text>
    </View>
  );
}

type ListRowProps = {
  title: string;
  subtitle?: string | null;
  /** Small muted text before the chevron (value column of the settings list). */
  value?: string | null;
  right?: ReactNode;
  left?: ReactNode;
  onPress?: () => void;
  testID?: string;
  /** Rows inside a grouped Card: no own border/radius, 1px line below. */
  grouped?: boolean;
  chevron?: boolean;
};

/** A tappable row: the phone-side replacement for a web table row. */
export function ListRow({
  title,
  subtitle,
  value,
  right,
  left,
  onPress,
  testID,
  grouped = false,
  chevron = false,
}: ListRowProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      className={`flex-row items-center gap-3 ${grouped ? "border-b border-line px-3.5 py-[13px]" : "mb-2 rounded-xl border border-line bg-card px-3.5 py-3"} ${onPress ? "active:opacity-70" : ""}`}
    >
      {left}
      {/* Wave 7, item 6: at font 150 % the value took the row and cut the title to "Công t…",
          "Phương thức thanh toá…". Title and value now share the room by their own widths
          (basis auto, both shrink): the title wraps to a second line, the value ends in "…". */}
      <View
        className="shrink grow"
        testID={testID ? `${testID}-title-box` : undefined}
      >
        <Text
          className="font-sans-medium text-[14px] text-ink"
          numberOfLines={2}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            className="mt-px font-sans text-[11.5px] text-muted"
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text
          testID={testID ? `${testID}-value` : undefined}
          className="shrink text-right font-sans text-[13px] text-muted"
          numberOfLines={1}
        >
          {value}
        </Text>
      ) : null}
      {right}
      {chevron ? <RowChevron /> : null}
    </Pressable>
  );
}

type CheckboxProps = {
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
  testID?: string;
};

export function Checkbox({ label, value, onChange, testID }: CheckboxProps) {
  const tokens = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      className="mb-3 flex-row items-center"
    >
      <View
        className={`mr-3 h-5 w-5 items-center justify-center rounded-[5px] border-[1.5px] ${value ? "border-ink bg-ink" : "border-line-2 bg-card"}`}
      >
        {value ? <Icon name="check" size={12} color={tokens.onInk} /> : null}
      </View>
      {/* flex-1 lets a long label wrap within the row instead of running past its edge. */}
      <Text className="flex-1 font-sans text-base text-ink">{label}</Text>
    </Pressable>
  );
}

export function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return (
    <View className="items-center px-6 py-12" testID="empty-state">
      <Text className="mb-4 text-center font-sans text-muted">{message}</Text>
      {action}
    </View>
  );
}

/**
 * A load that failed (design spec §2.6, L12): a 32 tile in the danger tint with an alert icon,
 * the message as a 16 / 600 ink title, an optional `muted` line, and an outline "Thử lại". It
 * sits where the content would be; the rest of the page stays usable.
 */
export function ErrorState({
  message,
  detail,
  retryLabel,
  onRetry,
}: {
  message: string;
  detail?: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  const tokens = useTokens();
  return (
    <View className="items-center px-6 py-12" testID="error-state">
      <View
        testID="error-state-tile"
        style={{
          width: 32,
          height: 32,
          borderRadius: 8,
          marginBottom: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: tokens.negativeTint,
        }}
      >
        <Icon name="alert-circle" size={18} color={tokens.negativeInk} />
      </View>
      <Text
        testID="error-state-message"
        style={{
          fontFamily: "Inter_600SemiBold",
          fontSize: 16,
          lineHeight: 22,
          color: tokens.ink,
          textAlign: "center",
        }}
      >
        {message}
      </Text>
      {detail ? (
        <Text
          style={{
            marginTop: 4,
            fontFamily: "Inter_400Regular",
            fontSize: 14,
            lineHeight: 20,
            color: tokens.muted,
            textAlign: "center",
          }}
        >
          {detail}
        </Text>
      ) : null}
      <Button
        testID="error-state-retry"
        label={retryLabel}
        variant="secondary"
        onPress={onRetry}
        // Room around the label even in this centred column (see R2 in `Button`).
        style={{ marginTop: 16, minWidth: 128 }}
      />
    </View>
  );
}
