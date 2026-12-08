import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTokens } from "@/theme/tokens";
import { interceptLeave } from "@/lib/navigation/leave-guard";

type Props = {
  title: string;
  back?: boolean;
  /** Overrides the default history pop (e.g. leave a nested stack entirely). */
  onBack?: () => void;
  right?: ReactNode;
};

/**
 * Wave 9 (Android round 4, uiautomator bounds): the back arrow's frame was 35 dp (`h-10 w-10`,
 * 1rem = 14 pt on the phone) with a hit slop TalkBack and uiautomator do not count. It is now
 * drawn at the platform's touch minimum (44 pt iOS, 48 dp Android and the web build). The extra
 * size goes into negative margins, so the chevron, the title and the bar's height stay where
 * they were: the frame grows into the bar's own padding (py-2) and towards the title's gap.
 * Object style, never a function (css-interop).
 */
const BACK_DRAWN = 35;
const BACK_GROW = (BUTTON_MIN_HEIGHT.sm - BACK_DRAWN) / 2;
const BACK_TOUCH = {
  width: BUTTON_MIN_HEIGHT.sm,
  height: BUTTON_MIN_HEIGHT.sm,
  alignItems: "center",
  justifyContent: "center",
  // -ml-1.5 (5.25 pt) as before, plus the growth on each side.
  marginLeft: -5.25 - BACK_GROW,
  marginRight: -BACK_GROW,
  marginVertical: -BACK_GROW,
} as const;

/**
 * Top bar of the "global" screens in the 2a shell: 40px back button, 17/600 title, paper
 * background, 1px line underneath. Safe-area aware. Falls back to the project tabs when there
 * is no history (deep link).
 */
export function ScreenHeader({ title, back = false, onBack, right }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tokens = useTokens();

  return (
    <View
      className="flex-row items-center gap-2 border-b border-line bg-paper py-2 pl-3 pr-3"
      style={{ paddingTop: insets.top + 8 }}
    >
      {back ? (
        <Pressable
          testID="header-back"
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={() => {
            const leave =
              onBack ??
              (() =>
                router.canGoBack()
                  ? router.back()
                  : router.navigate("/(app)/(tabs)"));
            if (!interceptLeave(leave)) leave();
          }}
          className="active:opacity-70"
          style={BACK_TOUCH}
        >
          <Icon name="chevron-left" size={22} color={tokens.ink} />
        </Pressable>
      ) : null}
      <Text
        className="flex-1 font-sans-semibold text-[17px] text-ink"
        numberOfLines={1}
      >
        {title}
      </Text>
      {right}
    </View>
  );
}
