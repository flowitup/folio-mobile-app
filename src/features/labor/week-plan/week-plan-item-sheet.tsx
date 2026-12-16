/**
 * Detail sheet of one job: the reason it was late or blocked and the workers on it. A manager
 * edits there (planned text, day, what was done, result, reason, workers, delete); everyone
 * else reads. Every change is saved as it is made: "Xong" only closes the sheet.
 */

import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { forwardRef } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/ui/avatar";
import { Button, BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Eyebrow } from "@/components/ui/typography";
import { formatDayMonth } from "@/lib/format/date";
import {
  dayRel,
  dowKey,
  isUnfinished,
  toggleWorker,
} from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { WeekPlanProvider, useWeekPlanContext } from "./week-plan-context";
import type { PlanWorker } from "./week-plan-context";
import { usePlannedLabel } from "./week-plan-day-card";
import {
  Cap,
  DraftField,
  ReasonChips,
  ReasonStamp,
  Stamp,
  StatusSeg,
  StatusStamp,
} from "./week-plan-parts";
import { WEEK_PLAN_NOTE_MAX, WEEK_PLAN_PLANNED_MAX } from "./week-plan-types";
import type { WeekPlanItem } from "./week-plan-types";

interface ItemSheetProps {
  /** The job shown; null while the sheet is closed. */
  item: WeekPlanItem | null;
  /** The workers a job can be given to (active ones). */
  roster: PlanWorker[];
  onClose: () => void;
  onDismiss: () => void;
  onDelete: (item: WeekPlanItem) => void;
}

const SNAP_POINTS = ["92%"];

export const ItemSheet = forwardRef<BottomSheetModal, ItemSheetProps>(
  function ItemSheet({ item, roster, onClose, onDismiss, onDelete }, ref) {
    // A sheet is drawn in a portal at the root of the app, outside this screen's providers:
    // the plan's context is read here, in the screen, and handed to the sheet's content again.
    const context = useWeekPlanContext();
    return (
      <Sheet ref={ref} snapPoints={SNAP_POINTS} onDismiss={onDismiss}>
        {item ? (
          <WeekPlanProvider value={context}>
            <SheetBody
              item={item}
              roster={roster}
              onClose={onClose}
              onDelete={onDelete}
            />
          </WeekPlanProvider>
        ) : null}
      </Sheet>
    );
  },
);

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <Eyebrow>{label}</Eyebrow>
      {children}
    </View>
  );
}

function SheetBody({
  item,
  roster,
  onClose,
  onDelete,
}: {
  item: WeekPlanItem;
  roster: PlanWorker[];
  onClose: () => void;
  onDelete: (item: WeekPlanItem) => void;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const {
    today,
    canEdit,
    weekNumber,
    days,
    attendance,
    workersById,
    editItem,
    commitItem,
  } = useWeekPlanContext();
  const plannedLabel = usePlannedLabel()(item);

  const rel = dayRel(item.date, today);
  const needsReason = isUnfinished(item.status);
  const dayLabel = (day: string) =>
    `${t(`labor.weekPlan.dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`;
  const present = attendance[item.date];

  // A manager picks among the active workers (and anyone already on the job); everyone else
  // sees who is on it, as far as they may read names.
  const rosterIds = roster.map((worker) => worker.id);
  const assigned = item.worker_ids
    .map((id) => workersById.get(id))
    .filter((worker): worker is PlanWorker => Boolean(worker));
  const list = canEdit
    ? [
        ...roster,
        ...assigned.filter((worker) => !rosterIds.includes(worker.id)),
      ]
    : assigned;
  const unnamed = item.worker_ids.length - assigned.length;

  let attNote: string | null = null;
  if (present)
    attNote = t(
      rel === "today"
        ? "labor.weekPlan.sheet.attTodayNote"
        : "labor.weekPlan.sheet.attDayNote",
      { count: present.length },
    );
  else if (present === null)
    attNote = t(
      rel === "future"
        ? "labor.weekPlan.sheet.attFutureNote"
        : "labor.weekPlan.sheet.attNoneNote",
    );

  return (
    <View testID="wp-sheet">
      <View className="border-b border-line px-4 pb-3">
        <Cap>
          {dayLabel(item.date)} ·{" "}
          {t("labor.weekPlan.weekNumber", { week: weekNumber })}
        </Cap>
        <Text
          testID="wp-sheet-title"
          accessibilityRole="header"
          className="font-serif-medium text-[20px] leading-[26px] text-ink"
        >
          {plannedLabel}
        </Text>
      </View>

      <View className="gap-4 px-4 pt-4">
        {canEdit ? (
          <Field label={t("labor.weekPlan.sheet.planned")}>
            <DraftField
              testID="wp-sheet-planned"
              value={item.planned}
              required={!item.unplanned}
              onEdit={(planned) => editItem(item.id, { planned }, "typing")}
              onCommit={() => commitItem(item.id)}
              accessibilityLabel={t("labor.weekPlan.sheet.planned")}
              returnKeyType="done"
              maxLength={WEEK_PLAN_PLANNED_MAX}
            />
          </Field>
        ) : null}
        {canEdit ? (
          // `Select` brings its own bottom margin: taken back so the fields keep one rhythm.
          <View className="-mb-4">
            <Select
              testID="wp-sheet-day"
              label={t("labor.weekPlan.sheet.day")}
              value={item.date}
              options={(days.includes(item.date)
                ? days
                : [item.date, ...days]
              ).map((day) => ({ value: day, label: dayLabel(day) }))}
              onChange={(date) => editItem(item.id, { date })}
            />
          </View>
        ) : null}

        {rel === "future" ? (
          <View
            testID="wp-sheet-future"
            className="flex-row items-start gap-2 rounded-[12px] bg-paper-2 p-3"
          >
            <View className="pt-0.5">
              <Icon name="info" size={16} color={tokens.muted} />
            </View>
            <Text className="min-w-0 flex-1 font-sans text-[13.5px] leading-[19px] text-ink">
              {t("labor.weekPlan.sheet.futureNote", {
                day: t(`labor.weekPlan.dow.long.${dowKey(item.date)}`),
                date: formatDayMonth(item.date),
              })}
            </Text>
          </View>
        ) : canEdit ? (
          <>
            <Field label={t("labor.weekPlan.cols.actual")}>
              <DraftField
                testID="wp-sheet-actual"
                multiline
                className="min-h-[84px]"
                value={item.actual ?? ""}
                onEdit={(actual) => editItem(item.id, { actual }, "typing")}
                onCommit={() => commitItem(item.id)}
                placeholder={t("labor.weekPlan.sheet.actualPlaceholder")}
                accessibilityLabel={t("labor.weekPlan.cols.actual")}
                maxLength={WEEK_PLAN_NOTE_MAX}
              />
            </Field>
            <Field label={t("labor.weekPlan.cols.result")}>
              <StatusSeg
                testID="wp-sheet-status"
                status={item.status}
                onChange={(status) => editItem(item.id, { status })}
              />
            </Field>
            <Field label={t("labor.weekPlan.sheet.reason")}>
              <ReasonChips
                testID="wp-sheet-reason"
                reason={item.reason_code}
                disabled={!needsReason}
                onChange={(reason_code) => editItem(item.id, { reason_code })}
              />
              {needsReason ? (
                <DraftField
                  testID="wp-sheet-reason-note"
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
              ) : (
                <Cap>{t("labor.weekPlan.sheet.reasonHelp")}</Cap>
              )}
            </Field>
          </>
        ) : (
          <>
            <Field label={t("labor.weekPlan.cols.actual")}>
              <Text
                testID="wp-sheet-actual-text"
                className={`font-sans text-[15px] leading-[21px] ${item.actual ? "text-ink" : "text-muted"}`}
              >
                {item.actual || t("labor.weekPlan.status.todo")}
              </Text>
            </Field>
            <Field label={t("labor.weekPlan.cols.result")}>
              <StatusStamp status={item.status} />
            </Field>
            {needsReason ? (
              <Field label={t("labor.weekPlan.sheet.reason")}>
                <View className="flex-row flex-wrap items-center gap-1.5">
                  {item.reason_code ? (
                    <ReasonStamp item={item} />
                  ) : (
                    <Text className="font-sans text-[14px] leading-[20px] text-muted">
                      {t("labor.weekPlan.sheet.noReason")}
                    </Text>
                  )}
                  {item.reason_note ? (
                    <Text className="shrink font-sans text-[14px] leading-[20px] text-ink">
                      {item.reason_note}
                    </Text>
                  ) : null}
                </View>
              </Field>
            ) : null}
          </>
        )}

        <Field
          label={
            <>
              {t("labor.weekPlan.sheet.crew")}{" "}
              <Text className="font-sans">
                {t("labor.weekPlan.sheet.optional")}
              </Text>
            </>
          }
        >
          {list.length > 0 ? (
            <View className="overflow-hidden rounded-[12px] border border-line bg-card">
              {list.map((worker, index) => {
                const on = item.worker_ids.includes(worker.id);
                const inner = (
                  <>
                    <Avatar name={worker.name} size={32} color={worker.color} />
                    <View className="min-w-0 flex-1">
                      <Text className="font-sans-medium text-[14.5px] leading-[20px] text-ink">
                        {worker.name}
                      </Text>
                      {worker.role ? (
                        <Text className="font-sans text-[12.5px] leading-[17px] text-muted">
                          {worker.role}
                        </Text>
                      ) : null}
                    </View>
                    {present ? (
                      <Stamp
                        tone={
                          present.includes(worker.id) ? "positive" : "muted"
                        }
                        label={
                          present.includes(worker.id)
                            ? t("labor.weekPlan.sheet.present")
                            : t("labor.weekPlan.sheet.absent")
                        }
                      />
                    ) : null}
                  </>
                );
                const frame = `flex-row items-center gap-3 px-3 py-2 ${index > 0 ? "border-t border-line" : ""}`;
                if (!canEdit)
                  return (
                    <View
                      key={worker.id}
                      testID={`wp-sheet-worker-${worker.id}`}
                      className={frame}
                      style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
                    >
                      {inner}
                    </View>
                  );
                return (
                  <Pressable
                    key={worker.id}
                    testID={`wp-sheet-worker-${worker.id}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={worker.name}
                    onPress={() =>
                      editItem(item.id, {
                        worker_ids: toggleWorker(
                          item.worker_ids,
                          worker.id,
                          rosterIds,
                        ),
                      })
                    }
                    className={`${frame} active:opacity-70`}
                    style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
                  >
                    {inner}
                    <View
                      className={`h-5 w-5 items-center justify-center rounded-[5px] border-[1.5px] ${on ? "border-ink bg-ink" : "border-line-strong bg-card"}`}
                    >
                      {on ? (
                        <Icon name="check" size={12} color={tokens.onInk} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : unnamed === 0 ? (
            <Text
              testID="wp-sheet-no-workers"
              className="font-sans text-[14px] leading-[20px] text-muted"
            >
              {canEdit
                ? t("labor.weekPlan.sheet.noWorkers")
                : t("labor.weekPlan.row.unassigned")}
            </Text>
          ) : null}
          {unnamed > 0 ? (
            <Cap>
              {t(
                assigned.length === 0
                  ? "labor.weekPlan.sheet.unnamedOnly"
                  : "labor.weekPlan.sheet.unnamedMore",
                { count: unnamed },
              )}
            </Cap>
          ) : null}
          {attNote ? (
            <View className="flex-row items-start gap-1.5">
              <View className="pt-[2px]">
                <Icon name="users" size={14} color={tokens.muted} />
              </View>
              <Text
                testID="wp-sheet-att-note"
                className="min-w-0 flex-1 font-sans text-[12.5px] leading-[17px] text-muted"
              >
                {attNote}
              </Text>
            </View>
          ) : null}
        </Field>

        <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          {canEdit ? (
            <>
              <Pressable
                testID="wp-sheet-delete"
                accessibilityRole="button"
                onPress={() => onDelete(item)}
                className="flex-row items-center gap-2 rounded-xl px-2 active:opacity-70"
                style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
              >
                <Icon name="trash-2" size={16} color={tokens.negativeInk} />
                <Text className="font-sans-semibold text-[14px] leading-[20px] text-negative-ink">
                  {t("labor.weekPlan.sheet.delete")}
                </Text>
              </Pressable>
              <Button
                testID="wp-sheet-done"
                label={t("labor.weekPlan.sheet.done")}
                onPress={onClose}
                style={{ minWidth: 112 }}
              />
            </>
          ) : (
            <Button
              testID="wp-sheet-close"
              label={t("labor.weekPlan.sheet.close")}
              variant="secondary"
              onPress={onClose}
              style={{ marginLeft: "auto", minWidth: 112 }}
            />
          )}
        </View>
      </View>
    </View>
  );
}
