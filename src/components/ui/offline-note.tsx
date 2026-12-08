import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { useTokens } from "@/theme/tokens";

/**
 * A save that failed for want of network (design spec §2.6, L12, J2-007): a strip above the
 * form's button in the warning tint, 13 / 500 `warningInk` text ("Chưa lưu được vì mất mạng…",
 * `common.networkError`), and "Thử lại" as an outline button. The form keeps what was typed;
 * this note only says so and offers the retry.
 */
export function OfflineNote({
  onRetry,
  message,
  retryLabel,
  testID = "offline-note",
}: {
  onRetry?: () => void;
  message?: string;
  retryLabel?: string;
  testID?: string;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 12,
        padding: 12,
        marginBottom: 12,
        borderRadius: 12,
        backgroundColor: tokens.warningTint,
      }}
    >
      <Text
        testID={`${testID}-message`}
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: 180,
          fontFamily: "Inter_500Medium",
          fontSize: 13,
          lineHeight: 18,
          color: tokens.warningInk,
        }}
      >
        {message ?? t("common.networkError")}
      </Text>
      {onRetry ? (
        <Button
          testID={`${testID}-retry`}
          label={retryLabel ?? t("common.retry")}
          variant="secondary"
          size="sm"
          onPress={onRetry}
          // Room around the label (see R2 in `Button`).
          style={{ minWidth: 104 }}
        />
      ) : null}
    </View>
  );
}
