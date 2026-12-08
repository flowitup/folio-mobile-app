import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";

/**
 * Any path the app does not know (an old or mistyped deep link, a link to a screen that was
 * renamed) lands here instead of Expo's English "Unmatched Route" developer page: the web's
 * 404 words and a way back to the overview.
 */
export default function NotFoundScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SafeAreaView className="flex-1 bg-paper">
      <View className="flex-1 justify-center px-7 pb-10" testID="not-found">
        <Text
          accessibilityRole="header"
          className="mb-3 font-serif text-[26px] leading-[29px] text-ink"
        >
          {t("notFound.title")}
        </Text>
        <Text className="mb-8 font-sans text-base text-muted">
          {t("notFound.body")}
        </Text>
        <Button
          label={t("notFound.back")}
          onPress={() => router.replace("/")}
          testID="not-found-home"
        />
      </View>
    </SafeAreaView>
  );
}
