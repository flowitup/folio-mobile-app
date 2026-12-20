/**
 * Everything that is typed on a task of the crew, in the sheet a card opens: the task in
 * full, then one row per day of the task in the week (that day's quantity on a big − / + with
 * the figure between them, why it was slow), "Thêm ngày", the four ratings, and change or
 * delete.
 *
 * Someone who only reads gets the same sheet without anything that writes. Nothing here has a
 * fixed height: at a larger text size a row's stepper goes under its day. The last row (change
 * or delete) keeps `DETAIL_BOTTOM_ROOM` under it, over the sheet's own safe-area padding, so it
 * never sits against the home indicator.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { formatDayMonth } from "@/lib/format/date";
import { dayRel, dowKey, entryOn, taskDays } from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import {
  Cap,
  DelayLabel,
  DraftField,
  GroupChip,
  OutlineAction,
  REASON_ICON,
  ReasonChips,
  Stamp,
  StatusStamp,
  TaskProgress,
  WorkerAvatars,
  qtyLabel,
} from "./week-plan-parts";
import { RatingButtons } from "./week-plan-rating";
import { QtyStepper } from "./week-plan-stepper";
import { WEEK_PLAN_NOTE_MAX } from "./week-plan-types";
import type { WeekPlanEntry, WeekPlanItem } from "./week-plan-types";

/** Room under the sheet's last row, on top of the safe-area padding the sheet already has. */
export const DETAIL_BOTTOM_ROOM = 24;
/** The least width of a day's name beside its stepper; narrower, the stepper goes under it. */
const DAY_NAME_MIN_WIDTH = 96;

interface TaskDetailProps {
  item: WeekPlanItem;
  /** The x of the sheet. */
  onClose: () => void;
}

export function TaskDetail({ item, onClose }: TaskDetailProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { today, canEdit, days, workersById, openForm, addDay, deleteItem } =
    useWeekPlanContext();
  // The day whose "why it was slow" is open.
  const [openDay, setOpenDay] = useState<string | null>(null);

  const all = taskDays(item);
  const shown = days.filter((day) => entryOn(item, day));
  const before = all.filter((day) => day < days[0]).length;
  const after = all.filter((day) => day > days[days.length - 1]).length;

  return (
    <View
      testID={`wp-detail-${item.id}`}
      className="gap-4 px-4"
      style={{ paddingBottom: DETAIL_BOTTOM_ROOM }}
    >
      <View className="gap-2">
        <View className="flex-row items-start gap-2">
          <Text
            testID={`wp-detail-title-${item.id}`}
            accessibilityRole="header"
            className="min-w-0 flex-1 pt-2 font-sans-semibold text-[18px] leading-[24px] text-ink"
          >
            {item.title}
          </Text>
          <Pressable
            testID="wp-detail-close"
            accessibilityRole="button"
            accessibilityLabel={t("labor.weekPlan.form.close")}
            onPress={onClose}
            className="items-center justify-center rounded-xl active:opacity-70"
            style={{
              minWidth: BUTTON_MIN_HEIGHT.sm,
              minHeight: BUTTON_MIN_HEIGHT.sm,
            }}
          >
            <Icon name="x" size={20} color={tokens.ink} />
          </Pressable>
        </View>
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1.5">
          <GroupChip group={item.group} testID={`wp-detail-group-${item.id}`} />
          {canEdit ? null : (
            <StatusStamp
              testID={`wp-detail-status-${item.id}`}
              status={item.status}
            />
          )}
          <WorkerAvatars
            testID={`wp-crew-${item.id}`}
            ids={item.worker_ids}
            workersById={workersById}
          />
        </View>
        <TaskProgress item={item} />
        <Cap>
          {item.planned_days !== null
            ? t("labor.weekPlan.task.daysOfPlanned", {
                count: all.length,
                planned: item.planned_days,
              })
            : t("labor.weekPlan.task.days", { count: all.length })}
        </Cap>
        <DelayLabel
          testID={`wp-detail-delay-${item.id}`}
          item={item}
          today={today}
        />
      </View>

      <View className="gap-2">
        {shown.map((day) => (
          <DayRow
            key={day}
            item={item}
            entry={entryOn(item, day)!}
            open={openDay === day}
            onToggle={() => setOpenDay(openDay === day ? null : day)}
          />
        ))}

        {before > 0 || after > 0 || canEdit ? (
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <View className="shrink flex-row flex-wrap gap-1.5">
              {before > 0 ? (
                <Stamp
                  testID={`wp-started-${item.id}`}
                  tone="muted"
                  label={t("labor.weekPlan.task.startedOn", {
                    date: formatDayMonth(all[0]),
                  })}
                />
              ) : null}
              {after > 0 ? (
                <Stamp
                  testID={`wp-continues-${item.id}`}
                  tone="accent"
                  label={t("labor.weekPlan.task.continuesTo", {
                    date: formatDayMonth(all[all.length - 1]),
                  })}
                />
              ) : null}
            </View>
            {canEdit ? (
              <View className="ml-auto">
                <OutlineAction
                  testID={`wp-add-day-${item.id}`}
                  compact
                  icon="calendar-plus"
                  label={t("labor.weekPlan.task.addDay")}
                  accessibilityLabel={t("labor.weekPlan.task.addDayAria", {
                    task: item.title,
                  })}
                  onPress={() => addDay(item)}
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {canEdit ? (
        <View className="gap-2 border-t border-line pt-3">
          <Cap>{t("labor.weekPlan.rating.title")}</Cap>
          <RatingButtons item={item} />
        </View>
      ) : item.reason_code ? (
        <View
          testID={`wp-rating-reason-${item.id}`}
          className="gap-1 border-t border-line pt-3"
        >
          <Cap>{t("labor.weekPlan.rating.reason")}</Cap>
          <Text className="font-sans-semibold text-[14px] leading-[20px] text-ink">
            {t(`labor.weekPlan.reason.${item.reason_code}`)}
          </Text>
          {item.reason_note ? (
            <Text className="font-sans text-[14px] leading-[20px] text-ink">
              {item.reason_note}
            </Text>
          ) : null}
        </View>
      ) : null}

      {canEdit ? (
        <View className="flex-row flex-wrap gap-2 border-t border-line pt-3">
          <View className="min-w-0 flex-1" style={{ minWidth: 132 }}>
            <OutlineAction
              testID={`wp-task-edit-${item.id}`}
              icon="edit-3"
              label={t("labor.weekPlan.task.edit")}
              accessibilityLabel={t("labor.weekPlan.task.editAria", {
                task: item.title,
              })}
              onPress={() => openForm(item.id)}
            />
          </View>
          <View className="min-w-0 flex-1" style={{ minWidth: 132 }}>
            <OutlineAction
              testID={`wp-task-delete-${item.id}`}
              icon="trash-2"
              label={t("labor.weekPlan.form.delete")}
              accessibilityLabel={t("labor.weekPlan.owner.deleteAria", {
                task: item.title,
              })}
              onPress={() => deleteItem(item)}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

interface DayRowProps {
  item: WeekPlanItem;
  entry: WeekPlanEntry;
  open: boolean;
  onToggle: () => void;
}

/** One day of the task: the quantity done that day, and a way to say why it was slow. */
function DayRow({ item, entry, open, onToggle }: DayRowProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { today, canEdit, focusDay, logEntry, commit, removeDay } =
    useWeekPlanContext();
  const day = entry.date;
  const rel = dayRel(day, today);
  const focused = focusDay === day;
  const dayName = t(`labor.weekPlan.dow.long.${dowKey(day)}`);
  const hasDetail = Boolean(
    entry.reason_code || entry.reason_note || entry.note,
  );
  const whyLabel = entry.reason_code
    ? t(`labor.weekPlan.reason.${entry.reason_code}`)
    : hasDetail
      ? t("labor.weekPlan.task.dayNote")
      : t("labor.weekPlan.task.dayReasonAdd");

  return (
    <View
      testID={`wp-cell-${item.id}-${day}`}
      className="rounded-[14px] border bg-card px-3 pt-2"
      style={{
        borderColor: focused || rel === "today" ? tokens.ink : tokens.line2,
        // The day shown in the list is ringed all round; today carries a thick top edge.
        borderWidth: focused ? 2 : 1,
        borderTopWidth: rel === "today" ? 3 : focused ? 2 : 1,
        opacity: rel === "future" && !canEdit ? 0.75 : 1,
      }}
    >
      <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        {/* The day takes the room the stepper leaves, on today as on any day: "Hôm nay" goes
            under the day's name instead of pushing the stepper to a second line. */}
        <View
          testID={`wp-cell-day-${item.id}-${day}`}
          className="flex-row flex-wrap items-center gap-x-2 gap-y-0.5"
          style={{
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            minWidth: DAY_NAME_MIN_WIDTH,
          }}
        >
          <Text className="text-[14.5px] leading-[20px] text-muted">
            <Text className="font-sans-semibold text-ink">{dayName}</Text>{" "}
            <Text className="font-mono-regular">{formatDayMonth(day)}</Text>
          </Text>
          {rel === "today" ? (
            <Stamp tone="accent" label={t("labor.weekPlan.days.today")} />
          ) : null}
        </View>
        <View className="ml-auto flex-row items-center gap-1">
          {canEdit ? (
            <QtyStepper
              id={`${item.id}-${day}`}
              value={entry.qty_actual}
              unit={item.unit}
              onStep={(qty_actual) =>
                logEntry(item.id, day, { qty_actual }, "typing")
              }
              onType={(qty_actual) =>
                logEntry(item.id, day, { qty_actual }, "typing")
              }
              onCommit={() => commit(item.id, day)}
              label={t("labor.weekPlan.task.qtyAria", {
                day: dayName,
                task: item.title,
              })}
              decreaseLabel={t("labor.weekPlan.task.qtyMinusAria", {
                day: dayName,
              })}
              increaseLabel={t("labor.weekPlan.task.qtyPlusAria", {
                day: dayName,
              })}
            />
          ) : (
            <Text
              testID={`wp-qty-read-${item.id}-${day}`}
              accessibilityLabel={
                entry.qty_actual === null
                  ? t("labor.weekPlan.task.noQty")
                  : undefined
              }
              className="py-1 font-mono text-[20px] leading-[26px] text-ink"
            >
              {entry.qty_actual === null
                ? "—"
                : qtyLabel(entry.qty_actual, null, item.unit)}
            </Text>
          )}
        </View>
      </View>

      <View className="flex-row items-center justify-between gap-2">
        {canEdit || hasDetail ? (
          <Pressable
            testID={`wp-why-${item.id}-${day}`}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={
              entry.reason_code
                ? t("labor.weekPlan.task.dayReasonAria", {
                    day: dayName,
                    reason: t(`labor.weekPlan.reason.${entry.reason_code}`),
                  })
                : t("labor.weekPlan.task.dayReasonAddAria", { day: dayName })
            }
            onPress={onToggle}
            className="min-w-0 shrink flex-row items-center gap-1 active:opacity-70"
            style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
          >
            {entry.reason_code ? (
              <Icon
                name={REASON_ICON[entry.reason_code]}
                size={14}
                color={tokens.warningInk}
              />
            ) : null}
            <Text
              className={`shrink text-[13px] leading-[18px] ${entry.reason_code ? "font-sans-semibold text-warning-ink" : "font-sans text-muted underline"}`}
            >
              {whyLabel}
            </Text>
          </Pressable>
        ) : (
          <View className="h-2" />
        )}
        {canEdit && item.entries.length > 1 ? (
          <Pressable
            testID={`wp-remove-day-${item.id}-${day}`}
            accessibilityRole="button"
            accessibilityLabel={t("labor.weekPlan.task.removeDayAria", {
              day: dayName,
              task: item.title,
            })}
            onPress={() => removeDay(item, day)}
            className="flex-row items-center justify-end gap-1 active:opacity-70"
            style={{
              minWidth: BUTTON_MIN_HEIGHT.sm,
              minHeight: BUTTON_MIN_HEIGHT.sm,
            }}
          >
            <Icon name="x" size={14} color={tokens.muted} />
            <Text className="font-sans text-[13px] leading-[18px] text-muted">
              {t("labor.weekPlan.task.removeDay")}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {open ? <DayDetail item={item} entry={entry} /> : null}
    </View>
  );
}

/** Why a day was slow (one reason, a note) and a free note of the day. */
function DayDetail({
  item,
  entry,
}: {
  item: WeekPlanItem;
  entry: WeekPlanEntry;
}) {
  const { t } = useTranslation();
  const { canEdit, logEntry, commit } = useWeekPlanContext();
  const day = entry.date;

  return (
    <View
      testID={`wp-day-detail-${item.id}`}
      className="gap-2 border-t border-line pb-3 pt-2.5"
    >
      {canEdit ? (
        <>
          <ReasonChips
            testID={`wp-day-reason-${item.id}`}
            reason={entry.reason_code}
            onChange={(reason_code) => logEntry(item.id, day, { reason_code })}
          />
          <DraftField
            testID={`wp-day-reason-note-${item.id}`}
            value={entry.reason_note ?? ""}
            onEdit={(reason_note) =>
              logEntry(item.id, day, { reason_note }, "typing")
            }
            onCommit={() => commit(item.id, day)}
            placeholder={t("labor.weekPlan.reason.notePlaceholder")}
            accessibilityLabel={t("labor.weekPlan.reason.noteAria")}
            returnKeyType="done"
            maxLength={WEEK_PLAN_NOTE_MAX}
          />
          <DraftField
            testID={`wp-day-note-${item.id}`}
            value={entry.note ?? ""}
            onEdit={(note) => logEntry(item.id, day, { note }, "typing")}
            onCommit={() => commit(item.id, day)}
            placeholder={t("labor.weekPlan.task.dayNotePlaceholder")}
            accessibilityLabel={t("labor.weekPlan.task.dayNote")}
            returnKeyType="done"
            maxLength={WEEK_PLAN_NOTE_MAX}
          />
        </>
      ) : (
        <View className="gap-1">
          {entry.reason_code ? (
            <Text className="font-sans-semibold text-[14px] leading-[20px] text-ink">
              {t(`labor.weekPlan.reason.${entry.reason_code}`)}
            </Text>
          ) : null}
          {entry.reason_note ? (
            <Text className="font-sans text-[14px] leading-[20px] text-ink">
              {entry.reason_note}
            </Text>
          ) : null}
          {entry.note ? (
            <Text className="font-sans text-[14px] leading-[20px] text-ink">
              {entry.note}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}
