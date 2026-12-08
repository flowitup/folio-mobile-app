import DateTimePicker from "@react-native-community/datetimepicker";
import type { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Platform, Pressable, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { CalendarSheet } from "@/components/ui/calendar-sheet";
import { ToastViewport } from "@/components/ui/toast";
import { Eyebrow } from "@/components/ui/typography";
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
 * Date field. iOS opens an inline spinner in a modal (its `locale` is the app's language);
 * Android (and the web build) opens the app's own calendar sheet, because the Android system
 * dialog speaks the phone's language, not the app's (R5). A screen reader
 * hears the field's label with its value ("Ngày, 08/12/2026"), not the bare date. Drawn as the
 * other fields (design spec §1.1, L5, L8): sentence-case label 13 / 500, a field at least 48
 * high with a 1 px `lineStrong` edge, radius 12, 16 sp text.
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

  function handleChange(_event: DateTimePickerEvent, date?: Date) {
    if (date) setDraft(date);
  }

  return (
    <View className="mb-4">
      {label ? <Eyebrow className="mb-1.5">{label}</Eyebrow> : null}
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
          className="min-h-[48px] flex-1 justify-center rounded-[12px] border border-line-strong bg-card px-[14px] py-[10px]"
        >
          <Text
            className={`font-sans text-[16px] leading-[22px] ${value ? "text-ink" : "text-muted"}`}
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
            className="ml-1 min-h-[48px] min-w-[48px] items-center justify-center active:opacity-70"
          >
            <Text className="font-sans text-[16px] text-muted">✕</Text>
          </Pressable>
        ) : null}
      </View>

      {open && Platform.OS !== "ios" ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setOpen(false)}
        >
          <Pressable
            className="flex-1 justify-end bg-scrim"
            onPress={() => setOpen(false)}
            importantForAccessibility="no"
          >
            <Pressable
              className="rounded-t-[16px] bg-paper pb-6"
              onPress={() => undefined}
            >
              <CalendarSheet
                testID={testID ? `${testID}-calendar` : undefined}
                initial={toIsoDate(draft)}
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                onCancel={() => setOpen(false)}
                onChoose={(iso) => {
                  setOpen(false);
                  onChange(iso);
                }}
              />
            </Pressable>
          </Pressable>
        </Modal>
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
