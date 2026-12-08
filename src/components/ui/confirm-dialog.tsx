import { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";

import { Button } from "@/components/ui/button";
import { ToastViewport } from "@/components/ui/toast";

/** Long enough for the modal's fade-in: focus moved earlier lands behind the dialog. */
export const CONFIRM_FOCUS_DELAY_MS = 350;

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  loading?: boolean;
  /** Keep the dialog informational: the confirm button is rendered inert. */
  confirmDisabled?: boolean;
  /**
   * B11: the focus starts on the safe button. When the dialog opens, VoiceOver / TalkBack
   * move to the cancel button and, on the web, the keyboard focus does.
   */
  focusCancel?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Centered confirmation modal, the replacement for the web alert-dialog. */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  loading = false,
  confirmDisabled = false,
  focusCancel = false,
  onConfirm,
  onCancel,
}: Props) {
  const cancelRef = useRef<View>(null);

  useEffect(() => {
    if (!visible || !focusCancel) return;
    const timer = setTimeout(() => {
      const node = cancelRef.current;
      if (!node) return;
      if (Platform.OS === "web") {
        (node as unknown as { focus?: () => void }).focus?.();
        return;
      }
      AccessibilityInfo.sendAccessibilityEvent(node, "focus");
    }, CONFIRM_FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [visible, focusCancel]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <Pressable
        className="flex-1 items-center justify-center bg-scrim px-6"
        onPress={onCancel}
      >
        <Pressable
          className="w-full rounded-2xl bg-paper p-5"
          onPress={() => undefined}
          testID="confirm-dialog"
          accessibilityViewIsModal
        >
          <Text
            accessibilityRole="header"
            className="mb-2 font-sans-semibold text-lg text-ink"
          >
            {title}
          </Text>
          {message ? (
            <Text className="mb-4 font-sans text-sm text-muted">{message}</Text>
          ) : null}
          <View className="flex-row flex-wrap justify-end gap-2">
            <Button
              ref={cancelRef}
              label={cancelLabel}
              variant="secondary"
              size="sm"
              onPress={onCancel}
              testID="confirm-cancel"
            />
            <Button
              label={confirmLabel}
              variant={destructive ? "danger" : "primary"}
              size="sm"
              loading={loading}
              disabled={confirmDisabled}
              onPress={onConfirm}
              testID="confirm-ok"
            />
          </View>
        </Pressable>
      </Pressable>
      <ToastViewport />
    </Modal>
  );
}
