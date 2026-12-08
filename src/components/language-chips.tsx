import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { SUPPORTED_LOCALES, activeLocale, setLocale } from "@/i18n";

/**
 * Wave 7, item 5: each chip's frame is at least the platform's touch minimum (44 pt iOS, 48 dp
 * Android and the web build); the pill keeps its drawn size inside it. Android measured the
 * chips 27 dp tall (a hit slop does not count for TalkBack or uiautomator).
 */
const CHIP_TOUCH = {
  minWidth: BUTTON_MIN_HEIGHT.sm,
  minHeight: BUTTON_MIN_HEIGHT.sm,
} as const;

/**
 * VI · FR · EN, before the tab shell exists: sign-in, sign-up, onboarding and the waiting
 * screen start in Vietnamese, and a French worker had no way to read them in French.
 */
export function LanguageChips({ className = "" }: { className?: string }) {
  // Re-renders on a language change, so the selected chip follows.
  const { t } = useTranslation();
  const current = activeLocale();
  return (
    <View
      testID="language-chips"
      accessibilityRole="radiogroup"
      accessibilityLabel={t("settings.language")}
      className={`flex-row items-center justify-center gap-1 ${className}`}
    >
      {SUPPORTED_LOCALES.map((code) => {
        const selected = code === current;
        return (
          <Pressable
            key={code}
            testID={`language-${code}`}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={t(`settings.languages.${code}`)}
            onPress={() => void setLocale(code)}
            className="items-center justify-center active:opacity-70"
            style={CHIP_TOUCH}
          >
            <View
              testID={`language-${code}-chip`}
              className={`rounded-full border px-3 py-1 ${selected ? "border-ink bg-ink" : "border-line-2 bg-card"}`}
            >
              <Text
                className={`font-sans-semibold text-[12px] ${selected ? "text-on-ink" : "text-muted"}`}
              >
                {code.toUpperCase()}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
