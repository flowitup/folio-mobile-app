/**
 * "Thêm ngày" when the new day already holds another task: asked once, for the whole day.
 * Keeping both is the default (two tasks can share a day): it is the filled button and the one
 * a screen reader lands on. The other choice pushes the other tasks one working day on.
 */

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";

import { Button } from "@/components/ui/button";
import { CONFIRM_FOCUS_DELAY_MS } from "@/components/ui/confirm-dialog";
import { ToastViewport } from "@/components/ui/toast";
import { formatDayMonth } from "@/lib/format/date";
import { dowKey } from "@/lib/labor/week-plan";

import type { WeekPlanItem } from "./week-plan-types";

export interface AddDayQuestion {
  item: WeekPlanItem;
  day: string;
  /** The other site tasks already on that day. */
  others: WeekPlanItem[];
}

interface AddDayDialogProps {
  question: AddDayQuestion | null;
  onAnswer: (question: AddDayQuestion, choice: "keep" | "push") => void;
  onCancel: () => void;
}

export function AddDayDialog({
  question,
  onAnswer,
  onCancel,
}: AddDayDialogProps) {
  const { t } = useTranslation();
  const keepRef = useRef<View>(null);
  const visible = question !== null;

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      const node = keepRef.current;
      if (!node) return;
      if (Platform.OS === "web") {
        (node as unknown as { focus?: () => void }).focus?.();
        return;
      }
      AccessibilityInfo.sendAccessibilityEvent(node, "focus");
    }, CONFIRM_FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [visible]);

  const day = question
    ? `${t(`labor.weekPlan.dow.long.${dowKey(question.day)}`)} ${formatDayMonth(question.day)}`
    : "";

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
        {question ? (
          <Pressable
            className="w-full rounded-2xl bg-paper p-5"
            onPress={() => undefined}
            testID="wp-add-day-dialog"
            accessibilityViewIsModal
          >
            <Text
              accessibilityRole="header"
              className="mb-2 font-sans-semibold text-lg text-ink"
            >
              {t("labor.weekPlan.addDay.title", {
                day,
                task: question.item.title,
              })}
            </Text>
            <Text
              testID="wp-add-day-conflict"
              className="mb-4 font-sans text-sm text-muted"
            >
              {t("labor.weekPlan.addDay.conflict", {
                day,
                count: question.others.length,
                titles: question.others.map((other) => other.title).join(", "),
              })}
            </Text>
            <View className="gap-2">
              <Button
                ref={keepRef}
                testID="wp-add-day-keep"
                label={t("labor.weekPlan.addDay.keep")}
                onPress={() => onAnswer(question, "keep")}
              />
              <Button
                testID="wp-add-day-push"
                label={t("labor.weekPlan.addDay.push", {
                  count: question.others.length,
                })}
                variant="secondary"
                onPress={() => onAnswer(question, "push")}
              />
              <Button
                testID="wp-add-day-cancel"
                label={t("labor.weekPlan.form.cancel")}
                variant="ghost"
                onPress={onCancel}
              />
            </View>
          </Pressable>
        ) : null}
      </Pressable>
      <ToastViewport />
    </Modal>
  );
}
