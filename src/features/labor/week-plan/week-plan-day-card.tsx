/**
 * One day of the week in the tracking view: a card that opens and closes, with the day's jobs
 * (planned → actual), the "Ghi thực tế" quick-entry mode and "add a job that was not planned".
 */

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type { TextInput } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { formatDayMonth } from "@/lib/format/date";
import {
  countItems,
  dayRel,
  dowKey,
  isUnfinished,
  statusKey,
} from "@/lib/labor/week-plan";
import type { DayRel } from "@/lib/labor/week-plan";
import { cardShadow, useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import {
  Cap,
  DayTicks,
  DraftField,
  OutlineAction,
  PlanField,
  ReasonChips,
  ReasonStamp,
  Stamp,
  StatusGlyph,
  StatusSeg,
  StatusStamp,
  WorkerAvatars,
  statusFill,
} from "./week-plan-parts";
import { WEEK_PLAN_NOTE_MAX, WEEK_PLAN_PLANNED_MAX } from "./week-plan-types";
import type { WeekPlanItem } from "./week-plan-types";

/**
 * How many workers were on site that day, read from attendance. Shows nothing when it is not
 * known.
 */
export function useAttendanceLabel(): (
  day: string,
  rel: DayRel,
) => { known: boolean; count: number; text: string } {
  const { t } = useTranslation();
  const { attendance } = useWeekPlanContext();
  return (day, rel) => {
    const present = attendance[day];
    if (present === undefined) return { known: false, count: 0, text: "" };
    if (present)
      return {
        known: true,
        count: present.length,
        text: t("labor.weekPlan.attendance.present", {
          count: present.length,
        }),
      };
    return {
      known: true,
      count: 0,
      text:
        rel === "future"
          ? t("labor.weekPlan.attendance.notYet")
          : t("labor.weekPlan.attendance.notLogged"),
    };
  };
}

/** The planned text of an item, or the stand-in for an unplanned job that has none. */
export function usePlannedLabel(): (item: WeekPlanItem) => string {
  const { t } = useTranslation();
  return (item) => item.planned.trim() || t("labor.weekPlan.row.untitled");
}

/** A day's jobs in words: "2 xong · 1 dở dang", "3 việc dự kiến", "Chưa có việc". */
export function useDaySummary(): (
  items: WeekPlanItem[],
  rel: DayRel,
) => { text: string; warn: boolean } {
  const { t } = useTranslation();
  return (items, rel) => {
    const counts = countItems(items);
    if (counts.total === 0)
      return { text: t("labor.weekPlan.day.noTasks"), warn: false };
    if (rel === "future")
      return {
        text: t("labor.weekPlan.day.plannedCount", { count: counts.total }),
        warn: false,
      };
    const parts: string[] = [];
    if (counts.done)
      parts.push(t("labor.weekPlan.day.doneCount", { count: counts.done }));
    if (counts.partial)
      parts.push(
        t("labor.weekPlan.day.partialCount", { count: counts.partial }),
      );
    if (counts.skipped)
      parts.push(
        t("labor.weekPlan.day.skippedCount", { count: counts.skipped }),
      );
    if (counts.todo)
      parts.push(t("labor.weekPlan.day.todoCount", { count: counts.todo }));
    // A past day with jobs nobody logged is the one that needs attention.
    return { text: parts.join(" · "), warn: rel === "past" && counts.todo > 0 };
  };
}

interface DayCardProps {
  day: string;
  open: boolean;
  editing: boolean;
  onToggle: () => void;
  onToggleEdit: () => void;
  /** The card's top inside the tab, for "go to this day". */
  onTop?: (y: number) => void;
}

const NO_ITEMS: WeekPlanItem[] = [];

export function DayCard({
  day,
  open,
  editing: editingAsked,
  onToggle,
  onToggleEdit,
  onTop,
}: DayCardProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { today, canEdit, byDay, addItem } = useWeekPlanContext();
  const attendanceLabel = useAttendanceLabel();
  const daySummary = useDaySummary();

  const items = byDay[day] ?? NO_ITEMS;
  const rel = dayRel(day, today);
  const editing = canEdit && rel !== "future" && editingAsked;
  const dayName = t(`labor.weekPlan.dow.long.${dowKey(day)}`);
  const att = attendanceLabel(day, rel);
  const summary = daySummary(items, rel);
  const isToday = rel === "today";

  // "Add a job that was not planned": the new line takes the cursor, ready for what was done.
  const [unplanned, setUnplanned] = useState("");
  const addInput = useRef<TextInput>(null);
  const actualFields = useRef(new Map<string, TextInput>());
  const focusRow = useRef<string | null>(null);
  useEffect(() => {
    const field =
      focusRow.current && actualFields.current.get(focusRow.current);
    if (!field) return;
    focusRow.current = null;
    field.focus();
  }, [items]);

  async function addUnplanned() {
    const text = unplanned.trim();
    if (!text) {
      addInput.current?.focus();
      return;
    }
    setUnplanned("");
    const created = await addItem({
      date: day,
      planned: text,
      unplanned: true,
    });
    if (!created) {
      setUnplanned((current) => current || text);
      return;
    }
    // The new line may be drawn already, or on the next render (the effect above).
    const field = actualFields.current.get(created.id);
    if (field) field.focus();
    else focusRow.current = created.id;
  }

  const summaryText = (
    <Text
      testID={`wp-day-summary-${day}`}
      className={`shrink font-sans text-[12.5px] leading-[17px] ${summary.warn ? "text-warning-ink" : "text-muted"}`}
    >
      {summary.text}
    </Text>
  );

  return (
    <View
      testID={`wp-day-${day}`}
      onLayout={(event) => onTop?.(event.nativeEvent.layout.y)}
      className={`overflow-hidden rounded-[16px] border bg-card ${isToday ? "border-accent" : "border-line"}`}
      style={cardShadow(tokens)}
    >
      <View
        className={`gap-2 px-3.5 py-2.5 ${isToday ? "bg-accent-tint" : ""}`}
      >
        <Pressable
          testID={`wp-day-toggle-${day}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={onToggle}
          className="flex-row flex-wrap items-center gap-x-2 gap-y-1 active:opacity-70"
          style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
        >
          <Icon
            name={open ? "chevron-down" : "chevron-right"}
            size={16}
            color={tokens.muted}
          />
          <Text className="font-serif-medium text-[19px] leading-[24px] text-ink">
            {dayName}
          </Text>
          <Text className="font-mono-regular text-[13px] leading-[18px] text-muted">
            {formatDayMonth(day)}
          </Text>
          {isToday ? (
            <Stamp tone="accent" label={t("labor.weekPlan.day.today")} />
          ) : null}
          {open ? null : (
            <View className="ml-auto shrink flex-row items-center gap-2">
              <DayTicks statuses={items.map((item) => item.status)} />
              {summaryText}
            </View>
          )}
        </Pressable>
        {open ? (
          <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-2">
            <DayTicks statuses={items.map((item) => item.status)} />
            {summaryText}
            {att.known ? (
              <View
                testID={`wp-day-attendance-${day}`}
                className={`shrink flex-row items-center gap-1.5 rounded-full px-2.5 py-1 ${isToday ? "bg-card" : "bg-paper-2"}`}
              >
                <Icon name="users" size={14} color={tokens.muted} />
                <Text
                  className={`shrink font-sans-medium text-[12px] leading-[16px] ${att.count > 0 ? "text-ink" : "text-muted"}`}
                >
                  {att.text}
                </Text>
              </View>
            ) : null}
            {canEdit && rel !== "future" ? (
              <View className="ml-auto">
                <OutlineAction
                  testID={`wp-edit-day-${day}`}
                  compact
                  selected={editing}
                  icon={editing ? "check" : "edit-3"}
                  label={
                    editing
                      ? t("labor.weekPlan.day.editDone")
                      : t("labor.weekPlan.day.edit")
                  }
                  onPress={onToggleEdit}
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      {open ? (
        <View testID={`wp-day-body-${day}`}>
          {items.length > 0 ? (
            items.map((item) => (
              <TaskRow
                key={item.id}
                item={item}
                editing={editing}
                actualRef={(field) => {
                  if (field) actualFields.current.set(item.id, field);
                  else actualFields.current.delete(item.id);
                }}
              />
            ))
          ) : (
            <Text className="border-t border-line px-3.5 py-4 font-sans text-[13.5px] leading-[19px] text-muted">
              {t("labor.weekPlan.day.empty")}
            </Text>
          )}
          {editing ? (
            <View className="flex-row flex-wrap items-center gap-2 border-t border-dashed border-line-2 bg-paper px-3.5 py-3">
              <PlanField
                ref={addInput}
                testID={`wp-unplanned-input-${day}`}
                className="min-w-[150px] flex-1"
                value={unplanned}
                onChangeText={setUnplanned}
                onSubmitEditing={() => void addUnplanned()}
                submitBehavior="submit"
                returnKeyType="done"
                placeholder={t("labor.weekPlan.unplanned.placeholder")}
                accessibilityLabel={t("labor.weekPlan.unplanned.aria", {
                  day: dayName,
                })}
                maxLength={WEEK_PLAN_PLANNED_MAX}
              />
              <OutlineAction
                testID={`wp-unplanned-add-${day}`}
                icon="plus"
                label={t("labor.weekPlan.unplanned.add")}
                onPress={() => void addUnplanned()}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * One job of a day: planned → actual. Read mode shows the result and the reason; edit mode
 * ("Ghi thực tế") is a quick-entry line: what was done, the result, and why when it was not
 * done as planned.
 */
export function TaskRow({
  item,
  editing,
  actualRef,
}: {
  item: WeekPlanItem;
  editing: boolean;
  actualRef?: (field: TextInput | null) => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const {
    today,
    canEdit,
    workersById,
    carriedFromWeek,
    movedToWeek,
    editItem,
    commitItem,
    openSheet,
  } = useWeekPlanContext();
  const plannedLabel = usePlannedLabel()(item);

  const future = dayRel(item.date, today) === "future";
  const key = statusKey(item.status);
  const needsReason = isUnfinished(item.status);
  const fromWeek = item.carried_from ? carriedFromWeek(item) : null;
  const toWeek = movedToWeek(item);
  const detailsLabel = canEdit
    ? t("labor.weekPlan.row.detailsManage")
    : t("labor.weekPlan.row.detailsView");

  const crew =
    item.worker_ids.length > 0 ? (
      <WorkerAvatars
        testID={`wp-row-crew-${item.id}`}
        ids={item.worker_ids}
        workersById={workersById}
      />
    ) : canEdit ? (
      <Pressable
        testID={`wp-row-assign-${item.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${t("labor.weekPlan.row.assignAria")}: ${plannedLabel}`}
        onPress={() => openSheet(item.id)}
        hitSlop={8}
        className="flex-row items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 py-1 active:opacity-70"
      >
        <Icon name="plus" size={12} color={tokens.muted} />
        <Text className="font-sans-medium text-[12px] leading-[16px] text-muted">
          {t("labor.weekPlan.row.assign")}
        </Text>
      </Pressable>
    ) : null;

  let actualText: string;
  let actualMuted = true;
  if (future) actualText = t("labor.weekPlan.row.notYet");
  else if (item.actual) {
    actualText = item.actual;
    actualMuted = false;
  } else if (item.status !== "planned")
    actualText = t("labor.weekPlan.row.noActualNote");
  else actualText = t("labor.weekPlan.row.noActual");

  return (
    <View
      testID={`wp-row-${item.id}`}
      className="gap-2.5 border-t border-line py-3 pl-[11px] pr-2"
      style={{
        borderLeftWidth: 3,
        borderLeftColor:
          future || key === "todo" ? "transparent" : statusFill(key, tokens),
        opacity: future ? 0.85 : 1,
      }}
    >
      <View className="flex-row items-start gap-2.5">
        <View className="pt-0.5">
          <StatusGlyph status={item.status} future={future} />
        </View>
        <View className="min-w-0 flex-1 gap-1.5">
          <View>
            <Cap>{t("labor.weekPlan.cols.planned")}</Cap>
            <Text
              testID={`wp-row-planned-${item.id}`}
              className="font-sans-semibold text-[15px] leading-[21px] text-ink"
            >
              {plannedLabel}
            </Text>
          </View>
          {crew ||
          item.unplanned ||
          item.carried_from ||
          toWeek !== null ||
          (!editing && !future) ? (
            <View className="flex-row flex-wrap items-center gap-1.5">
              {!editing && !future ? (
                <StatusStamp
                  testID={`wp-row-status-${item.id}`}
                  status={item.status}
                />
              ) : null}
              {crew}
              {item.unplanned ? (
                <Stamp tone="muted" label={t("labor.weekPlan.row.unplanned")} />
              ) : null}
              {item.carried_from ? (
                <Stamp
                  tone="muted"
                  icon="corner-up-right"
                  label={
                    fromWeek !== null
                      ? t("labor.weekPlan.row.carriedFrom", { week: fromWeek })
                      : t("labor.weekPlan.row.carriedFromEarlier")
                  }
                />
              ) : null}
              {toWeek !== null ? (
                <Stamp
                  testID={`wp-row-moved-${item.id}`}
                  tone="accent"
                  icon="corner-up-right"
                  label={t("labor.weekPlan.row.movedTo", { week: toWeek })}
                />
              ) : null}
            </View>
          ) : null}
        </View>
        <Pressable
          testID={`wp-row-more-${item.id}`}
          accessibilityRole="button"
          accessibilityLabel={`${detailsLabel}: ${plannedLabel}`}
          onPress={() => openSheet(item.id)}
          className="items-center justify-center rounded-full active:opacity-70"
          style={{
            minWidth: BUTTON_MIN_HEIGHT.sm,
            minHeight: BUTTON_MIN_HEIGHT.sm,
          }}
        >
          <Icon name="more-horizontal" size={18} color={tokens.ink} />
        </Pressable>
      </View>

      {editing ? (
        <View className="gap-2 pr-1.5">
          <View className="gap-1">
            <Cap>{t("labor.weekPlan.cols.actual")}</Cap>
            <DraftField
              ref={actualRef}
              testID={`wp-actual-${item.id}`}
              value={item.actual ?? ""}
              onEdit={(actual) => editItem(item.id, { actual }, "typing")}
              onCommit={() => commitItem(item.id)}
              placeholder={t("labor.weekPlan.row.actualPlaceholder")}
              accessibilityLabel={t("labor.weekPlan.row.actualAria", {
                task: plannedLabel,
              })}
              returnKeyType="done"
              maxLength={WEEK_PLAN_NOTE_MAX}
            />
          </View>
          <StatusSeg
            testID={`wp-status-${item.id}`}
            status={item.status}
            onChange={(status) => editItem(item.id, { status })}
          />
          {needsReason ? (
            <View
              testID={`wp-reasons-${item.id}`}
              className="gap-2 rounded-[12px] border border-line bg-paper p-3"
            >
              <Cap>
                {item.status === "partial"
                  ? t("labor.weekPlan.reason.whyPartial")
                  : t("labor.weekPlan.reason.whySkipped")}
              </Cap>
              <ReasonChips
                testID={`wp-reason-${item.id}`}
                reason={item.reason_code}
                onChange={(reason_code) => editItem(item.id, { reason_code })}
              />
              <DraftField
                testID={`wp-reason-note-${item.id}`}
                value={item.reason_note ?? ""}
                onEdit={(reason_note) =>
                  editItem(item.id, { reason_note }, "typing")
                }
                onCommit={() => commitItem(item.id)}
                placeholder={t("labor.weekPlan.reason.notePlaceholder")}
                accessibilityLabel={t("labor.weekPlan.reason.noteAria")}
                returnKeyType="done"
                maxLength={WEEK_PLAN_NOTE_MAX}
              />
            </View>
          ) : null}
        </View>
      ) : (
        <View className="gap-1.5 pl-[34px] pr-1.5">
          <View className="flex-row items-start gap-1.5">
            <View className="pt-[3px]">
              <Icon name="arrow-right" size={14} color={tokens.muted} />
            </View>
            <Text
              testID={`wp-row-actual-${item.id}`}
              accessibilityLabel={`${t("labor.weekPlan.row.actualSr")} ${actualText}`}
              className={`min-w-0 flex-1 font-sans text-[14px] leading-[20px] ${actualMuted ? "text-muted" : "text-ink"}`}
            >
              {actualText}
            </Text>
          </View>
          {needsReason && item.reason_code ? (
            <View className="flex-row flex-wrap items-center gap-1.5">
              <ReasonStamp item={item} />
              {item.reason_note ? (
                <Text className="shrink font-sans text-[13px] leading-[18px] text-muted">
                  {item.reason_note}
                </Text>
              ) : null}
            </View>
          ) : null}
          {needsReason && !item.reason_code && canEdit ? (
            <Pressable
              testID={`wp-row-add-reason-${item.id}`}
              accessibilityRole="button"
              onPress={() => openSheet(item.id)}
              hitSlop={10}
              className="self-start active:opacity-70"
            >
              <Text className="font-sans-medium text-[13px] leading-[18px] text-accent-ink underline">
                {t("labor.weekPlan.reason.add")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}
