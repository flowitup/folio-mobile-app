/**
 * One task of the crew. Closed (as it starts), the card says what, how far (total / planned,
 * with the star when over plan), how it was rated and whether it is late, so many tasks fit a
 * screen. A tap opens it: one cell per day of the task takes that day's quantity and why it
 * was slow, and at the bottom the four ratings.
 *
 * Nothing here has a fixed height: at a larger text size a label wraps and its box grows, and
 * the day cells go from three to two on a row.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View, useWindowDimensions } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Card } from "@/components/ui/primitives";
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
  QtyField,
  REASON_ICON,
  ReasonChips,
  Stamp,
  StatusStamp,
  TaskProgress,
  WorkerAvatars,
  qtyLabel,
} from "./week-plan-parts";
import { RatingButtons } from "./week-plan-rating";
import { WEEK_PLAN_NOTE_MAX } from "./week-plan-types";
import type { WeekPlanEntry, WeekPlanItem } from "./week-plan-types";

/** Above this text size two day cells share a row instead of three. */
export const TWO_CELLS_FROM_FONT_SCALE = 1.2;

interface TaskCardProps {
  item: WeekPlanItem;
  /** The day chosen in the summary: this task's cell of that day is ringed. */
  hitDay?: string | null;
}

export function TaskCard({ item, hitDay = null }: TaskCardProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { fontScale } = useWindowDimensions();
  const { today, canEdit, days, workersById, openForm, addDay } =
    useWeekPlanContext();
  // The day whose "why it was slow" is open.
  const [openDay, setOpenDay] = useState<string | null>(null);
  // Closed until it is tapped.
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((current) => !current);

  const all = taskDays(item);
  const shown = days.filter((day) => entryOn(item, day));
  const before = all.filter((day) => day < days[0]).length;
  const after = all.filter((day) => day > days[days.length - 1]).length;
  const openEntry =
    openDay && shown.includes(openDay) ? entryOn(item, openDay) : undefined;
  const perRow = fontScale > TWO_CELLS_FROM_FONT_SCALE ? 2 : 3;

  return (
    <Card
      radius={16}
      elevated
      padded={false}
      className="overflow-hidden"
      // On the day chosen in the summary: ringed in ink.
      style={
        hitDay !== null && shown.includes(hitDay)
          ? { borderColor: tokens.ink, borderWidth: 2 }
          : undefined
      }
      testID={`wp-task-${item.id}`}
    >
      {/* A tap anywhere on the closed part opens the card; the title is the button a screen reader finds. */}
      <Pressable
        accessible={false}
        onPress={toggle}
        className="gap-2.5 p-4"
        testID={`wp-task-head-${item.id}`}
      >
        <View className="flex-row items-start gap-2">
          <Pressable
            testID={`wp-task-toggle-${item.id}`}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={item.title}
            accessibilityHint={t(
              open
                ? "labor.weekPlan.task.collapseHint"
                : "labor.weekPlan.task.expandHint",
            )}
            onPress={toggle}
            className="min-w-0 flex-1 flex-row items-center gap-1.5 active:opacity-70"
            style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
          >
            <Text
              testID={`wp-task-title-${item.id}`}
              className="shrink font-sans-semibold text-[16px] leading-[22px] text-ink"
            >
              {item.title}
            </Text>
            <View
              style={open ? { transform: [{ rotate: "180deg" }] } : undefined}
            >
              <Icon name="chevron-down" size={18} color={tokens.muted} />
            </View>
          </Pressable>
          {canEdit && open ? (
            <Pressable
              testID={`wp-task-edit-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={t("labor.weekPlan.task.editAria", {
                task: item.title,
              })}
              onPress={() => openForm(item.id)}
              hitSlop={6}
              className="items-center justify-center rounded-xl active:opacity-70"
              style={{
                minWidth: BUTTON_MIN_HEIGHT.sm,
                minHeight: BUTTON_MIN_HEIGHT.sm,
              }}
            >
              <Icon name="edit-3" size={18} color={tokens.ink} />
            </Pressable>
          ) : null}
        </View>
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1.5">
          <GroupChip group={item.group} testID={`wp-group-${item.id}`} />
          {!canEdit || !open ? (
            <StatusStamp testID={`wp-status-${item.id}`} status={item.status} />
          ) : null}
          <WorkerAvatars
            testID={`wp-crew-${item.id}`}
            ids={item.worker_ids}
            workersById={workersById}
          />
        </View>
        <TaskProgress item={item} />
        {open ? (
          <Cap>
            {item.planned_days !== null
              ? t("labor.weekPlan.task.daysOfPlanned", {
                  count: all.length,
                  planned: item.planned_days,
                })
              : t("labor.weekPlan.task.days", { count: all.length })}
          </Cap>
        ) : null}
        <DelayLabel item={item} today={today} />
      </Pressable>

      {open ? (
        <>
          <View className="gap-2.5 border-t border-line bg-paper-2 p-3">
            <View className="flex-row flex-wrap" style={{ margin: -4 }}>
              {shown.map((day) => (
                <View
                  key={day}
                  style={{ width: `${100 / perRow}%`, padding: 4 }}
                  testID={`wp-cell-slot-${item.id}-${day}`}
                >
                  <DayCell
                    item={item}
                    entry={entryOn(item, day)!}
                    open={openDay === day}
                    hit={hitDay === day}
                    onToggle={() => setOpenDay(openDay === day ? null : day)}
                  />
                </View>
              ))}
            </View>

            {openEntry ? (
              <DayDetail
                item={item}
                entry={openEntry}
                onClose={() => setOpenDay(null)}
              />
            ) : null}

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
            <View className="gap-2 border-t border-line p-4">
              <Cap>{t("labor.weekPlan.rating.title")}</Cap>
              <RatingButtons item={item} />
            </View>
          ) : item.reason_code ? (
            <View
              testID={`wp-rating-reason-${item.id}`}
              className="gap-1 border-t border-line p-4"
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
        </>
      ) : null}
    </Card>
  );
}

interface DayCellProps {
  item: WeekPlanItem;
  entry: WeekPlanEntry;
  open: boolean;
  /** The day chosen in the summary. */
  hit: boolean;
  onToggle: () => void;
}

/** One day of the task: the quantity done that day, and a way to say why it was slow. */
function DayCell({ item, entry, open, hit, onToggle }: DayCellProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { today, canEdit, logEntry, commit, removeDay } = useWeekPlanContext();
  const day = entry.date;
  const rel = dayRel(day, today);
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
      // `grow`, not `flex-1`: the cells of a row end at the same height, and none collapses.
      className="grow overflow-hidden rounded-[12px] border bg-card"
      style={{
        borderColor: hit || rel === "today" ? tokens.ink : tokens.line2,
        // The day chosen in the summary is ringed all round.
        borderWidth: hit ? 2 : 1,
        // Today's cell carries a thick top edge; a day still to come is drawn lighter.
        borderTopWidth: rel === "today" ? 3 : hit ? 2 : 1,
        opacity: rel === "future" && !canEdit ? 0.75 : 1,
      }}
    >
      <View className="flex-row items-center justify-between pl-2.5">
        <Text className="min-w-0 flex-1 py-1.5 text-[12.5px] leading-[17px] text-muted">
          <Text className="font-sans-semibold text-ink">
            {t(`labor.weekPlan.dow.short.${dowKey(day)}`)}
          </Text>{" "}
          <Text className="font-mono-regular">{formatDayMonth(day)}</Text>
        </Text>
        {canEdit && item.entries.length > 1 ? (
          <Pressable
            testID={`wp-remove-day-${item.id}-${day}`}
            accessibilityRole="button"
            accessibilityLabel={t("labor.weekPlan.task.removeDayAria", {
              day: dayName,
              task: item.title,
            })}
            onPress={() => removeDay(item, day)}
            hitSlop={8}
            className="items-center justify-center active:opacity-70"
            style={{ minWidth: 32, minHeight: 32 }}
          >
            <Icon name="x" size={13} color={tokens.muted} />
          </Pressable>
        ) : null}
      </View>
      <View className="flex-row items-center gap-1.5 px-2.5">
        {canEdit ? (
          <View className="min-w-0 flex-1">
            <QtyField
              testID={`wp-qty-${item.id}-${day}`}
              value={entry.qty_actual}
              onEdit={(qty_actual) =>
                logEntry(item.id, day, { qty_actual }, "typing")
              }
              onCommit={() => commit(item.id, day)}
              placeholder="0"
              returnKeyType="done"
              accessibilityLabel={t("labor.weekPlan.task.qtyAria", {
                day: dayName,
                task: item.title,
              })}
              className="px-[8px]"
            />
          </View>
        ) : (
          <Text
            testID={`wp-qty-read-${item.id}-${day}`}
            accessibilityLabel={
              entry.qty_actual === null
                ? t("labor.weekPlan.task.noQty")
                : undefined
            }
            className="py-1 font-mono text-[17px] leading-[24px] text-ink"
          >
            {entry.qty_actual === null
              ? "—"
              : qtyLabel(entry.qty_actual, null, null)}
          </Text>
        )}
        {item.unit ? (
          <Text className="shrink font-sans text-[12.5px] leading-[17px] text-muted">
            {item.unit}
          </Text>
        ) : null}
      </View>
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
          className="flex-row items-center gap-1 px-2.5 active:opacity-70"
          style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
        >
          {entry.reason_code ? (
            <Icon
              name={REASON_ICON[entry.reason_code]}
              size={13}
              color={tokens.warningInk}
            />
          ) : null}
          <Text
            className={`shrink text-[12.5px] leading-[17px] ${entry.reason_code ? "font-sans-semibold text-warning-ink" : "font-sans text-muted underline"}`}
          >
            {whyLabel}
          </Text>
        </Pressable>
      ) : (
        <View className="h-2" />
      )}
    </View>
  );
}

/** Why a day was slow (one reason, a note) and a free note of the day. */
function DayDetail({
  item,
  entry,
  onClose,
}: {
  item: WeekPlanItem;
  entry: WeekPlanEntry;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { canEdit, logEntry, commit } = useWeekPlanContext();
  const day = entry.date;
  const dayName = `${t(`labor.weekPlan.dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`;

  return (
    <View
      testID={`wp-day-detail-${item.id}`}
      className="gap-2 rounded-[12px] border border-line-2 bg-card p-3"
    >
      <View className="flex-row items-center justify-between gap-2">
        <Text className="min-w-0 flex-1 font-sans-semibold text-[13.5px] leading-[19px] text-ink">
          {t("labor.weekPlan.task.dayDetailTitle", { day: dayName })}
        </Text>
        <Pressable
          testID={`wp-day-detail-close-${item.id}`}
          accessibilityRole="button"
          accessibilityLabel={t("labor.weekPlan.form.close")}
          onPress={onClose}
          hitSlop={8}
          className="items-center justify-center active:opacity-70"
          style={{ minWidth: 32, minHeight: 32 }}
        >
          <Icon name="x" size={16} color={tokens.ink} />
        </Pressable>
      </View>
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
