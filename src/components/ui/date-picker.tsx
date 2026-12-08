import DateTimePicker from "@react-native-community/datetimepicker";
import type { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Platform, Pressable, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { ToastViewport } from "@/components/ui/toast";
import {
  formatDate,
  parseIsoDate,
  toIsoDate,
  localeTag,
} from "@/lib/format/date";

type Props = {
  label?: string;
  /** ISO date `YYYY-MM-DD` or null. */
  value: string | null;
  onChange: (iso: string | null) => void;
  placeholder?: string;
  clearable?: boolean;
  doneLabel?: string;
  testID?: string;
  /** Inclusive ISO `YYYY-MM-DD` bounds the picker cannot scroll past. */
  minimumDate?: string;
  maximumDate?: string;
};

/**
 * Date field. iOS opens an inline spinner in a modal, Android the native dialog. A screen reader
 * hears the field's label with its value ("Ngày, 08/12/2026"), not the bare date.
 */
export function DatePicker({
  label,
  value,
  onChange,
  placeholder,
  clearable,
  doneLabel = "OK",
  testID,
  minimumDate,
  maximumDate,
}: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const spokenValue = value ? formatDate(value) : placeholder;
  const bounds = {
    minimumDate: parseIsoDate(minimumDate) ?? undefined,
    maximumDate: parseIsoDate(maximumDate) ?? undefined,
  };
  const [draft, setDraft] = useState<Date>(parseIsoDate(value) ?? new Date());

  function handleChange(event: DateTimePickerEvent, date?: Date) {
    if (Platform.OS === "android") {
      setOpen(false);
      if (event.type === "set" && date) onChange(toIsoDate(date));
      return;
    }
    if (date) setDraft(date);
  }

  return (
    <View className="mb-4">
      {label ? (
        <Text className="mb-1.5 font-sans-medium text-[11px] uppercase tracking-[1.1px] text-muted">
          {label}
        </Text>
      ) : null}
      <View className="flex-row items-center">
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={
            label ? [label, spokenValue].filter(Boolean).join(", ") : undefined
          }
          onPress={() => {
            setDraft(parseIsoDate(value) ?? new Date());
            setOpen(true);
          }}
          className="h-12 flex-1 justify-center rounded-[10px] border border-line-2 bg-card px-3.5"
        >
          <Text
            className={
              value
                ? "text-base text-primary"
                : "text-base text-muted-foreground"
            }
          >
            {value ? formatDate(value) : (placeholder ?? "—")}
          </Text>
        </Pressable>
        {clearable && value ? (
          <Pressable
            testID={testID ? `${testID}-clear` : undefined}
            accessibilityRole="button"
            accessibilityLabel={
              label
                ? `${t("common.clearDate")}, ${label}`
                : t("common.clearDate")
            }
            onPress={() => onChange(null)}
            hitSlop={8}
            className="ml-2 px-2"
          >
            <Text className="text-muted-foreground">✕</Text>
          </Pressable>
        ) : null}
      </View>

      {open && Platform.OS === "android" ? (
        <DateTimePicker
          value={draft}
          mode="date"
          locale={localeTag()}
          onChange={handleChange}
          {...bounds}
        />
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal
          visible={open}
          transparent
          animationType="fade"
          onRequestClose={() => setOpen(false)}
        >
          <Pressable
            className="flex-1 justify-end bg-scrim"
            onPress={() => setOpen(false)}
          >
            <Pressable
              className="rounded-t-2.5xl bg-paper p-4"
              onPress={() => undefined}
            >
              <DateTimePicker
                value={draft}
                mode="date"
                display="spinner"
                locale={localeTag()}
                onChange={handleChange}
                {...bounds}
              />
              <Button
                label={doneLabel}
                onPress={() => {
                  onChange(toIsoDate(draft));
                  setOpen(false);
                }}
                testID={testID ? `${testID}-done` : undefined}
              />
            </Pressable>
          </Pressable>
          <ToastViewport />
        </Modal>
      ) : null}
    </View>
  );
}
