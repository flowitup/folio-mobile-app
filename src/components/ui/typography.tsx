import { Pressable, Text } from "react-native";
import type { PropsWithChildren } from "react";

import { Icon } from "@/components/ui/icon";
import { useTokens } from "@/theme/tokens";

/**
 * Section and field label: 13 / 500 `muted`, in the case the text is written in, no letter
 * spacing (L5: sentence case, no wide-spaced capitals; J2-005: nothing under 12 — it was an
 * 11 px uppercase label).
 */
export function Eyebrow({
  children,
  className,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <Text
      className={`font-sans-medium text-[13px] leading-[18px] text-muted ${className ?? ""}`}
    >
      {children}
    </Text>
  );
}

/** Fraunces screen title (26px, line-height 1.1). */
export function ScreenTitle({
  children,
  className,
  testID,
}: PropsWithChildren<{ className?: string; testID?: string }>) {
  return (
    <Text
      testID={testID}
      className={`font-serif text-[26px] leading-[29px] text-ink ${className ?? ""}`}
    >
      {children}
    </Text>
  );
}

/** 13 px accent-ink "Label ›" link used at section headers (`text-xs` drew 10.5 on a phone). */
export function SectionLink({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={8} testID={testID}>
      <Text className="font-sans text-[13px] leading-[18px] text-accent-ink">
        {label} ›
      </Text>
    </Pressable>
  );
}

/** Chevron at the right edge of list rows: 20, `muted` (design spec §2.5; `muted2` is not for marks). */
export function RowChevron() {
  const tokens = useTokens();
  return <Icon name="chevron-right" size={20} color={tokens.muted} />;
}
