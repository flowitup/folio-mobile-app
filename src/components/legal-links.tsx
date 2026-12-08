import { useTranslation } from "react-i18next";
import { Linking, Pressable, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { WEB_BASE_URL } from "@/config/env";

/** The web's locale prefix for the app's language (the legal pages exist under each). */
function webLocale(language: string | undefined): string {
  const code = (language ?? "").slice(0, 2).toLowerCase();
  return ["fr", "en", "vi"].includes(code) ? code : "fr";
}

/**
 * Wave 9 (Android round 4, uiautomator bounds): "Trợ giúp" and "Quyền riêng tư" were 18 dp
 * tall with a hit slop TalkBack and uiautomator do not count. Each link is now a frame of at
 * least the platform's touch minimum (44 pt iOS, 48 dp Android and the web build), its words
 * drawn as before in the middle. Object style, never a function (css-interop).
 */
const LINK_TOUCH = {
  minHeight: BUTTON_MIN_HEIGHT.sm,
  minWidth: BUTTON_MIN_HEIGHT.sm,
  alignItems: "center",
  justifyContent: "center",
} as const;

/**
 * Support and privacy policy, opened in the browser: for someone stuck at sign-in (no SMS, no
 * account) as much as for the stores' required privacy link.
 */
export function LegalLinks({ className = "" }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const base = `${WEB_BASE_URL}/${webLocale(i18n.language)}/legal`;
  const link = (path: string, label: string, testID: string) => (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      onPress={() => void Linking.openURL(`${base}/${path}`)}
      style={LINK_TOUCH}
    >
      <Text className="font-sans text-[12.5px] text-muted underline">
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View
      testID="legal-links"
      className={`flex-row items-center justify-center gap-3 ${className}`}
    >
      {link("support", t("legal.support"), "legal-support")}
      <Text className="font-sans text-[12.5px] text-muted">·</Text>
      {link("privacy", t("legal.privacy"), "legal-privacy")}
    </View>
  );
}
