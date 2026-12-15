/**
 * Planning view ("Lập kế hoạch"): one card per day, type the planned jobs and press the
 * return key to add each one. Assigning workers is optional. Above the days: the jobs left
 * unfinished last week, to pick and continue.
 */

import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Switch, Text, View } from "react-native";
import type { TextInput } from "react-native";

import { Button, BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { IconName } from "@/components/ui/icon";
import { Card } from "@/components/ui/primitives";
import { formatDate, formatDayMonth } from "@/lib/format/date";
import { dayRel, dowKey } from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { CarryList } from "./week-plan-carry";
import { useWeekPlanContext } from "./week-plan-context";
import { usePlannedLabel } from "./week-plan-day-card";
import {
  Cap,
  DraftField,
  OutlineAction,
  PlanField,
  Stamp,
  WorkerAvatars,
} from "./week-plan-parts";
import { WEEK_PLAN_PLANNED_MAX } from "./week-plan-types";
import type { WeekPlanItem } from "./week-plan-types";

interface PlanViewProps {
  /** A change is waiting to be saved or on its way. */
  saving: boolean;
  onSave: () => void;
  sunday: boolean;
  onSundayChange: (on: boolean) => void;
  /** Last week's unfinished jobs not carried over yet, and its ISO number. */
  previousUnfinished: WeekPlanItem[];
  previousWeekNumber: number;
  carryExcluded: Set<string>;
  onCarryToggle: (id: string, selected: boolean) => void;
  onCarry: () => void;
  carrying: boolean;
  onDuplicate: (item: WeekPlanItem) => void;
  onDelete: (item: WeekPlanItem) => void;
}

export function PlanView({
  saving,
  onSave,
  sunday,
  onSundayChange,
  previousUnfinished,
  previousWeekNumber,
  carryExcluded,
  onCarryToggle,
  onCarry,
  carrying,
  onDuplicate,
  onDelete,
}: PlanViewProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { weekNumber, days, byDay } = useWeekPlanContext();

  const total = days.reduce((sum, day) => sum + (byDay[day]?.length ?? 0), 0);
  const first = days[0];
  const last = days[days.length - 1];
  const selected = previousUnfinished.filter(
    (item) => !carryExcluded.has(item.id),
  ).length;

  return (
    <>
      <Card radius={16} elevated className="gap-3" testID="wp-plan-head">
        <View className="gap-1">
          <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-1">
            <Text
              accessibilityRole="header"
              className="font-serif-medium text-[20px] leading-[26px] text-ink"
            >
              {t("labor.weekPlan.plan.title", { week: weekNumber })}
            </Text>
            <View testID="wp-plan-state" accessibilityLiveRegion="polite">
              {saving ? (
                <Stamp tone="warning" label={t("labor.weekPlan.plan.saving")} />
              ) : total === 0 ? (
                <Stamp tone="muted" label={t("labor.weekPlan.plan.empty")} />
              ) : (
                <Stamp
                  tone="positive"
                  icon="check"
                  label={t("labor.weekPlan.plan.saved")}
                />
              )}
            </View>
          </View>
          <Text className="font-sans text-[13.5px] leading-[19px] text-muted">
            {t("labor.weekPlan.plan.intro", {
              fromDay: t(`labor.weekPlan.dow.long.${dowKey(first)}`),
              from: formatDayMonth(first),
              toDay: t(`labor.weekPlan.dow.long.${dowKey(last)}`),
              to: formatDate(last),
            })}
          </Text>
        </View>
        <Pressable
          testID="wp-sunday"
          accessibilityRole="switch"
          accessibilityLabel={t("labor.weekPlan.plan.sunday")}
          aria-checked={sunday}
          onPress={() => onSundayChange(!sunday)}
          className="flex-row items-center gap-3 active:opacity-70"
          style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
        >
          {/* The row is the control; the switch only shows the state (as BankSwitchRow). */}
          <View pointerEvents="none">
            <Switch
              value={sunday}
              trackColor={{ false: tokens.line2, true: tokens.positive }}
              thumbColor={tokens.card}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            />
          </View>
          <Text className="min-w-0 flex-1 font-sans-medium text-[14px] leading-[20px] text-ink">
            {t("labor.weekPlan.plan.sunday")}
          </Text>
        </Pressable>
        <Button
          testID="wp-save-plan"
          label={t("labor.weekPlan.plan.save")}
          onPress={onSave}
        />
      </Card>

      {previousUnfinished.length > 0 ? (
        <Card
          radius={16}
          elevated
          className="gap-3 border-accent"
          testID="wp-carrybox"
        >
          <View className="gap-0.5">
            <Text
              accessibilityRole="header"
              className="font-serif-medium text-[18px] leading-[24px] text-ink"
            >
              {t("labor.weekPlan.plan.carryTitle", {
                count: previousUnfinished.length,
                week: previousWeekNumber,
              })}
            </Text>
            <Cap>
              {t("labor.weekPlan.plan.carryHint", {
                day: t(`labor.weekPlan.dow.long.${dowKey(first)}`),
              })}
            </Cap>
          </View>
          <CarryList
            items={previousUnfinished}
            excluded={carryExcluded}
            onToggle={onCarryToggle}
          />
          <OutlineAction
            testID="wp-carry-here"
            icon="corner-up-right"
            label={t("labor.weekPlan.plan.carry", {
              count: selected,
              week: weekNumber,
            })}
            onPress={onCarry}
            disabled={selected === 0 || carrying}
          />
        </Card>
      ) : null}

      {days.map((day) => (
        <PlanDay
          key={day}
          day={day}
          onDuplicate={onDuplicate}
          onDelete={onDelete}
        />
      ))}
    </>
  );
}

function IconAction({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="items-center justify-center rounded-full active:opacity-70"
      style={{
        minWidth: BUTTON_MIN_HEIGHT.sm,
        minHeight: BUTTON_MIN_HEIGHT.sm,
      }}
    >
      <Icon name={icon} size={18} color={tokens.ink} />
    </Pressable>
  );
}

function PlanDay({
  day,
  onDuplicate,
  onDelete,
}: {
  day: string;
  onDuplicate: (item: WeekPlanItem) => void;
  onDelete: (item: WeekPlanItem) => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const {
    today,
    byDay,
    workersById,
    carriedFromWeek,
    editItem,
    commitItem,
    addItem,
    openSheet,
  } = useWeekPlanContext();
  const plannedLabel = usePlannedLabel();
  const items = byDay[day] ?? [];
  const dayName = t(`labor.weekPlan.dow.long.${dowKey(day)}`);

  const [text, setText] = useState("");
  const input = useRef<TextInput>(null);

  // The field empties at once so the next job can be typed while this one is saved; a job
  // that could not be saved comes back into the field if nothing was typed since.
  async function add() {
    const planned = text.trim();
    input.current?.focus();
    if (!planned) return;
    setText("");
    const created = await addItem({ date: day, planned });
    if (!created) setText((current) => current || planned);
  }

  return (
    <Card radius={16} elevated padded={false} testID={`wp-plan-day-${day}`}>
      <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1 px-3.5 py-3">
        <Text
          accessibilityRole="header"
          className="font-serif-medium text-[19px] leading-[24px] text-ink"
        >
          {dayName}
        </Text>
        <Text className="font-mono-regular text-[13px] leading-[18px] text-muted">
          {formatDayMonth(day)}
        </Text>
        {dayRel(day, today) === "today" ? (
          <Stamp tone="accent" label={t("labor.weekPlan.day.today")} />
        ) : null}
        {items.length > 0 ? (
          <Text
            testID={`wp-plan-count-${day}`}
            className="ml-auto font-sans text-[12.5px] leading-[17px] text-muted"
          >
            {t("labor.weekPlan.plan.count", { count: items.length })}
          </Text>
        ) : null}
      </View>
      {items.length > 0 ? (
        items.map((item, index) => {
          const label = plannedLabel(item);
          const fromWeek = item.carried_from ? carriedFromWeek(item) : null;
          return (
            <View
              key={item.id}
              testID={`wp-plan-item-${item.id}`}
              className="gap-1.5 border-t border-line px-3.5 py-2.5"
            >
              <View className="flex-row items-center gap-2.5">
                <Text className="min-w-[14px] font-mono-regular text-[13px] leading-[18px] text-muted">
                  {index + 1}
                </Text>
                <DraftField
                  testID={`wp-plan-input-${item.id}`}
                  className="min-w-0 flex-1"
                  value={item.planned}
                  required={!item.unplanned}
                  onEdit={(planned) => editItem(item.id, { planned }, "typing")}
                  onCommit={() => commitItem(item.id)}
                  accessibilityLabel={t("labor.weekPlan.plan.taskAria", {
                    index: index + 1,
                    day: dayName,
                  })}
                  returnKeyType="done"
                  maxLength={WEEK_PLAN_PLANNED_MAX}
                />
              </View>
              <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1 pl-6">
                {item.worker_ids.length > 0 ? (
                  <Pressable
                    testID={`wp-plan-crew-${item.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      "labor.weekPlan.plan.changeCrewAria",
                      {
                        task: label,
                      },
                    )}
                    onPress={() => openSheet(item.id)}
                    hitSlop={8}
                    className="active:opacity-70"
                  >
                    <WorkerAvatars
                      ids={item.worker_ids}
                      workersById={workersById}
                    />
                  </Pressable>
                ) : (
                  <Pressable
                    testID={`wp-plan-crew-${item.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t("labor.weekPlan.row.assignAria")}: ${label}`}
                    onPress={() => openSheet(item.id)}
                    hitSlop={8}
                    className="flex-row items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 py-1 active:opacity-70"
                  >
                    <Icon name="plus" size={12} color={tokens.muted} />
                    <Text className="font-sans-medium text-[12px] leading-[16px] text-muted">
                      {t("labor.weekPlan.row.assign")}
                    </Text>
                  </Pressable>
                )}
                {item.carried_from ? (
                  <Stamp
                    tone="muted"
                    icon="corner-up-right"
                    label={
                      fromWeek !== null
                        ? t("labor.weekPlan.plan.fromWeek", { week: fromWeek })
                        : t("labor.weekPlan.row.carriedFromEarlier")
                    }
                  />
                ) : null}
                {item.unplanned ? (
                  <Stamp
                    tone="muted"
                    label={t("labor.weekPlan.row.unplanned")}
                  />
                ) : null}
                {item.status !== "planned" ? (
                  <Stamp
                    testID={`wp-plan-logged-${item.id}`}
                    tone="muted"
                    label={t("labor.weekPlan.plan.logged")}
                  />
                ) : null}
                <View className="ml-auto flex-row items-center">
                  <IconAction
                    testID={`wp-plan-repeat-${item.id}`}
                    icon="copy"
                    label={`${t("labor.weekPlan.plan.repeatAria")}: ${label}`}
                    onPress={() => onDuplicate(item)}
                  />
                  <IconAction
                    testID={`wp-plan-delete-${item.id}`}
                    icon="trash-2"
                    label={t("labor.weekPlan.plan.deleteAria", { task: label })}
                    onPress={() => onDelete(item)}
                  />
                </View>
              </View>
            </View>
          );
        })
      ) : (
        <Text className="border-t border-line px-3.5 py-3 font-sans text-[13.5px] leading-[19px] text-muted">
          {t("labor.weekPlan.plan.dayEmpty")}
        </Text>
      )}
      <View className="flex-row flex-wrap items-center gap-2 rounded-b-[16px] border-t border-dashed border-line-2 bg-paper px-3.5 py-3">
        <PlanField
          ref={input}
          testID={`wp-plan-add-input-${day}`}
          className="min-w-[150px] flex-1"
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void add()}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder={t("labor.weekPlan.plan.addPlaceholder")}
          accessibilityLabel={t("labor.weekPlan.plan.addAria", {
            day: dayName,
            date: formatDayMonth(day),
          })}
          maxLength={WEEK_PLAN_PLANNED_MAX}
        />
        <OutlineAction
          testID={`wp-plan-add-${day}`}
          icon="plus"
          label={t("labor.weekPlan.unplanned.add")}
          onPress={() => void add()}
        />
      </View>
    </Card>
  );
}
