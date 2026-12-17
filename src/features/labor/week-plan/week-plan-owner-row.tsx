/**
 * "Việc của tôi": the owner's own logistics tasks (fetch stock, prepare materials). A row
 * apart from the crew's work: each task is only done or not done, and never counts in the
 * site's quantities.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Card } from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import { formatDayMonth } from "@/lib/format/date";
import { dowKey } from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import { Cap, OutlineAction, PlanField, Stamp } from "./week-plan-parts";
import { WEEK_PLAN_TITLE_MAX } from "./week-plan-types";
import type {
  CreateWeekPlanItemPayload,
  WeekPlanItem,
} from "./week-plan-types";

interface OwnerRowProps {
  onAdd: (payload: CreateWeekPlanItemPayload) => Promise<WeekPlanItem | null>;
}

export function OwnerRow({ onAdd }: OwnerRowProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { today, canEdit, days, ownerTasks, editItem, deleteItem } =
    useWeekPlanContext();
  const [title, setTitle] = useState("");
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const day =
    pickedDay && days.includes(pickedDay)
      ? pickedDay
      : days.includes(today)
        ? today
        : days[0];
  const done = ownerTasks.filter((item) => item.status === "achieved").length;
  const dayLabel = (d: string) =>
    `${t(`labor.weekPlan.dow.short.${dowKey(d)}`)} ${formatDayMonth(d)}`;

  // Someone who only reads, with nothing to read here, does not get an empty box.
  if (!canEdit && ownerTasks.length === 0) return null;

  async function add() {
    const text = title.trim();
    if (!text) return;
    setTitle("");
    const created = await onAdd({
      title: text,
      start_date: day,
      kind: "owner",
    });
    // The save failed: the text comes back, unless something else was typed meanwhile.
    if (!created) setTitle((current) => current || text);
  }

  return (
    <Card radius={16} elevated className="gap-3" testID="wp-owner">
      <View className="flex-row flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <View className="min-w-0 flex-1" style={{ minWidth: 160 }}>
          <Text
            accessibilityRole="header"
            className="font-sans-semibold text-[16px] leading-[22px] text-ink"
          >
            {t("labor.weekPlan.owner.title")}
          </Text>
          <Cap>{t("labor.weekPlan.owner.hint")}</Cap>
        </View>
        {ownerTasks.length > 0 ? (
          <Stamp
            testID="wp-owner-count"
            tone={done === ownerTasks.length ? "positive" : "muted"}
            label={t("labor.weekPlan.owner.count", {
              done,
              total: ownerTasks.length,
            })}
          />
        ) : null}
      </View>

      {ownerTasks.length > 0 ? (
        <View className="gap-1.5">
          {ownerTasks.map((item) => {
            const isDone = item.status === "achieved";
            const state = t(
              isDone
                ? "labor.weekPlan.owner.done"
                : "labor.weekPlan.owner.notDone",
            );
            const mark = (
              <>
                <View
                  className={`h-[22px] w-[22px] items-center justify-center rounded-[6px] border-[1.5px] ${isDone ? "border-ink bg-ink" : "border-line-strong bg-card"}`}
                >
                  {isDone ? (
                    <Icon name="check" size={14} color={tokens.onInk} />
                  ) : null}
                </View>
                <View className="min-w-0 flex-1">
                  <Text
                    testID={`wp-owner-title-${item.id}`}
                    className={`font-sans-medium text-[14.5px] leading-[20px] ${isDone ? "text-muted line-through" : "text-ink"}`}
                  >
                    {item.title}
                  </Text>
                  <Text className="font-mono-regular text-[12px] leading-[16px] text-muted">
                    {dayLabel(item.start_date)} · {state}
                  </Text>
                </View>
              </>
            );
            return (
              <View
                key={item.id}
                testID={`wp-owner-task-${item.id}`}
                className="flex-row items-center gap-1 rounded-[12px] border border-line-2 bg-card pl-3"
              >
                {canEdit ? (
                  <Pressable
                    testID={`wp-owner-check-${item.id}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isDone }}
                    accessibilityLabel={`${item.title}, ${dayLabel(item.start_date)}`}
                    onPress={() =>
                      editItem(item.id, {
                        status: isDone ? "unrated" : "achieved",
                      })
                    }
                    className="min-w-0 flex-1 flex-row items-center gap-3 py-2 active:opacity-70"
                    style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
                  >
                    {mark}
                  </Pressable>
                ) : (
                  <View
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={`${item.title}: ${state}`}
                    className="min-w-0 flex-1 flex-row items-center gap-3 py-2 pr-3"
                    style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
                  >
                    {mark}
                  </View>
                )}
                {canEdit ? (
                  <Pressable
                    testID={`wp-owner-delete-${item.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t("labor.weekPlan.owner.deleteAria", {
                      task: item.title,
                    })}
                    onPress={() => deleteItem(item)}
                    className="items-center justify-center active:opacity-70"
                    style={{
                      minWidth: BUTTON_MIN_HEIGHT.sm,
                      minHeight: BUTTON_MIN_HEIGHT.sm,
                    }}
                  >
                    <Icon name="trash-2" size={16} color={tokens.muted} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <Text
          testID="wp-owner-empty"
          className="font-sans text-[13.5px] leading-[19px] text-muted"
        >
          {t("labor.weekPlan.owner.empty")}
        </Text>
      )}

      {canEdit ? (
        <View className="gap-2">
          <PlanField
            testID="wp-owner-input"
            value={title}
            onChangeText={setTitle}
            onSubmitEditing={() => void add()}
            returnKeyType="done"
            placeholder={t("labor.weekPlan.owner.addPlaceholder")}
            accessibilityLabel={t("labor.weekPlan.owner.addAria")}
            maxLength={WEEK_PLAN_TITLE_MAX}
          />
          <View className="flex-row flex-wrap items-center gap-2">
            <View
              className="min-w-0 flex-1"
              style={{ minWidth: 132 }}
              accessibilityLabel={t("labor.weekPlan.owner.dayAria")}
            >
              <Select
                testID="wp-owner-day"
                compact
                value={day}
                options={days.map((d) => ({ value: d, label: dayLabel(d) }))}
                onChange={setPickedDay}
              />
            </View>
            <OutlineAction
              testID="wp-owner-add"
              compact
              icon="plus"
              label={t("labor.weekPlan.owner.add")}
              disabled={!title.trim()}
              onPress={() => void add()}
            />
          </View>
        </View>
      ) : null}
    </Card>
  );
}
