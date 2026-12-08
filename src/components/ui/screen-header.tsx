import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, Text, View } from "react-native";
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
 * size goes into negative margins, so the title and the bar's height stay where they were: the
 * frame grows into the bar's own padding (py-2, pl-3) and towards the title's gap. It never
 * starts left of the screen's edge (TL wave 9, MUST-FIX 2: at -11.75 dp, 1.25 dp of the
 * Android frame was off screen): the left margin stops at the bar's padding and the rest of the
 * growth goes to the right, so on Android the chevron sits 1.25 dp further right.
 * Object style, never a function (css-interop).
 */
export function backArrowFrame(touch: number, rem: number) {
  const drawn = 2.5 * rem; // h-10 w-10
  const shift = 0.375 * rem; // -ml-1.5
  const barPad = 0.75 * rem; // pl-3
  const grow = (touch - drawn) / 2;
  const marginLeft = Math.max(-shift - grow, -barPad);
  return {
    width: touch,
    height: touch,
    alignItems: "center",
    justifyContent: "center",
    marginLeft,
    // The frame takes in the row what `-ml-1.5 w-10` took, so the title does not move.
    marginRight: drawn - shift - touch - marginLeft,
    marginVertical: -grow,
  } as const;
}

/** NativeWind's rem: 14 pt on the phone (`inlineRem`), the browser's 16 px on the web build. */
const REM = Platform.OS === "web" ? 16 : 14;
const BACK_TOUCH = backArrowFrame(BUTTON_MIN_HEIGHT.sm, REM);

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
