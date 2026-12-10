import {
  ActivityIndicator,
  Platform,
  Pressable,
  Switch,
  Text,
  View,
} from "react-native";

import { OfflineNote } from "@/components/ui/offline-note";
import { Card } from "@/components/ui/primitives";
import { useTokens } from "@/theme/tokens";

/**
 * One switch row of the bank credit on an invoice's detail (po.md §14.4 and §14.8): the tick
 * "Ngân hàng đã hoàn cho khách" and the flag "Không phải tiền NH" look and behave the same. The
 * whole row is the control (at least 44 pt / 48 dp); the switch only shows the state. While
 * saving it is disabled with a spinner; on an error the row keeps its old state and the note
 * under it offers "Thử lại". `testID` is the prefix of every part's test id.
 */
export function BankSwitchRow({
  testID,
  label,
  help,
  caption,
  on,
  disabled,
  saving,
  failed,
  onPress,
  onRetry,
}: {
  testID: string;
  label: string;
  help: string;
  caption: string | null;
  on: boolean;
  disabled: boolean;
  saving: boolean;
  /** null: nothing failed; `offline` swaps the message for the app's offline note. */
  failed: { message?: string } | null;
  onPress: () => void;
  onRetry: () => void;
}) {
  const tokens = useTokens();
  return (
    <View testID={testID}>
      <Card radius={16} padded={false}>
        <Pressable
          testID={`${testID}-row`}
          accessibilityRole="switch"
          accessibilityLabel={label}
          accessibilityHint={help}
          // aria-* rather than accessibilityState: React Native reads both, and react-native-web
          // 0.21 writes only these to the page, so the web build says on/off too.
          aria-checked={on}
          aria-disabled={disabled}
          aria-busy={saving}
          disabled={disabled}
          onPress={onPress}
          className="min-h-[56px] flex-row items-center gap-3 px-4 py-3 active:opacity-70"
        >
          <View className="min-w-0 flex-1">
            <Text className="font-sans-semibold text-[15px] leading-[20px] text-ink">
              {label}
            </Text>
            <Text className="mt-0.5 font-sans text-[13px] leading-[17px] text-muted">
              {help}
            </Text>
            {caption ? (
              <Text
                testID={`${testID}-caption`}
                className="mt-1 font-sans-medium text-[13px] leading-[17px] text-ink"
              >
                {caption}
              </Text>
            ) : null}
          </View>
          {saving ? (
            <ActivityIndicator
              testID={`${testID}-saving`}
              color={tokens.muted}
            />
          ) : null}
          {/* The row is the control: the switch only shows the state. */}
          <View
            pointerEvents="none"
            aria-hidden
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {Platform.OS === "web" ? (
              <SwitchLook
                testID={`${testID}-switch`}
                on={on}
                dimmed={disabled}
              />
            ) : (
              <Switch
                testID={`${testID}-switch`}
                value={on}
                disabled={disabled}
                trackColor={{ true: tokens.accent, false: tokens.lineStrong }}
              />
            )}
          </View>
        </Pressable>
      </Card>
      {failed ? (
        <View className="mt-2">
          <OfflineNote
            testID={`${testID}-failed`}
            message={failed.message}
            onRetry={onRetry}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The web build draws the switch: react-native-web's Switch is an `<input>` that takes the Tab
 * key and has no name, a second control inside the row. The row is the control on every
 * platform; this only shows the state (off track: `lineStrong`, 3:1 against the card). The
 * invoice form's two yes/no rows use it too.
 */
export function SwitchLook({
  testID,
  on,
  dimmed,
}: {
  testID: string;
  on: boolean;
  dimmed: boolean;
}) {
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      className={`h-[31px] w-[51px] justify-center rounded-full px-[2px] ${on ? "items-end" : "items-start"} ${dimmed ? "opacity-50" : ""}`}
      style={{ backgroundColor: on ? tokens.accent : tokens.lineStrong }}
    >
      <View
        className="h-[27px] w-[27px] rounded-full"
        style={{ backgroundColor: tokens.card }}
      />
    </View>
  );
}
