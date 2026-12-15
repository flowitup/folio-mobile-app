/**
 * Unfinished jobs and what to do with them. Nothing moves by itself: the manager ticks the
 * jobs to continue (all ticked to start with) and presses the button. Everyone else sees the
 * list without boxes.
 */

import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Icon } from "@/components/ui/icon";
import { Card } from "@/components/ui/primitives";
import { formatDayMonth } from "@/lib/format/date";
import { dowKey, reasonTally } from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import { usePlannedLabel } from "./week-plan-day-card";
import {
  Cap,
  OutlineAction,
  REASON_ICON,
  StatusStamp,
} from "./week-plan-parts";
import type { WeekPlanItem } from "./week-plan-types";

interface CarryListProps {
  items: WeekPlanItem[];
  /** Ids the manager unticked. */
  excluded: Set<string>;
  onToggle: (id: string, selected: boolean) => void;
}

export function CarryList({ items, excluded, onToggle }: CarryListProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { canEdit } = useWeekPlanContext();
  const plannedLabel = usePlannedLabel();
  return (
    <View>
      {items.map((item, index) => {
        const selected = !excluded.has(item.id);
        const body = (
          <View className="min-w-0 flex-1 gap-1">
            <Text className="font-sans-medium text-[14px] leading-[20px] text-ink">
              {plannedLabel(item)}
            </Text>
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <StatusStamp status={item.status} />
              <Text className="font-sans text-[12.5px] leading-[17px] text-muted">
                {t(`labor.weekPlan.dow.short.${dowKey(item.date)}`)}{" "}
                {formatDayMonth(item.date)}
                {item.reason_code
                  ? ` · ${t(`labor.weekPlan.reason.${item.reason_code}`)}`
                  : ""}
              </Text>
            </View>
          </View>
        );
        const frame = `flex-row items-start gap-3 py-2.5 ${index > 0 ? "border-t border-line" : ""}`;
        if (!canEdit)
          return (
            <View
              key={item.id}
              testID={`wp-carry-${item.id}`}
              className={frame}
            >
              {body}
            </View>
          );
        return (
          <Pressable
            key={item.id}
            testID={`wp-carry-${item.id}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            onPress={() => onToggle(item.id, !selected)}
            className={`${frame} active:opacity-70`}
          >
            <View
              className={`mt-0.5 h-5 w-5 items-center justify-center rounded-[5px] border-[1.5px] ${selected ? "border-ink bg-ink" : "border-line-strong bg-card"}`}
            >
              {selected ? (
                <Icon name="check" size={12} color={tokens.onInk} />
              ) : null}
            </View>
            {body}
          </Pressable>
        );
      })}
    </View>
  );
}

function CardTitle({ children }: { children: string }) {
  return (
    <Text
      accessibilityRole="header"
      className="font-serif-medium text-[18px] leading-[24px] text-ink"
    >
      {children}
    </Text>
  );
}

export interface NextWeekInfo {
  weekNumber: number;
  days: string[];
  /** How many jobs are already planned for it. */
  planned: number;
}

interface UnfinishedCardProps {
  /** The week shown has not started: nothing can be unfinished yet. */
  future: boolean;
  /** This week's unfinished jobs not carried over yet. */
  unfinished: WeekPlanItem[];
  /** How many of this week's jobs were already carried to next week. */
  movedCount: number;
  carryExcluded: Set<string>;
  onCarryToggle: (id: string, selected: boolean) => void;
  onCarry: () => void;
  carrying: boolean;
  nextWeek: NextWeekInfo;
  onPlanNextWeek: () => void;
  onEditPlan: () => void;
}

/** "Việc dở tuần N": the jobs to carry to next week, and the way to next week's plan. */
export function UnfinishedCard({
  future,
  unfinished,
  movedCount,
  carryExcluded,
  onCarryToggle,
  onCarry,
  carrying,
  nextWeek,
  onPlanNextWeek,
  onEditPlan,
}: UnfinishedCardProps) {
  const { t } = useTranslation();
  const { canEdit, weekNumber } = useWeekPlanContext();

  if (future)
    return (
      <Card radius={16} elevated className="gap-3" testID="wp-future-card">
        <View className="gap-0.5">
          <CardTitle>
            {t("labor.weekPlan.rail.futureTitle", { week: weekNumber })}
          </CardTitle>
          <Cap>{t("labor.weekPlan.rail.futureHint")}</Cap>
        </View>
        {canEdit ? (
          <OutlineAction
            testID="wp-edit-plan"
            icon="edit-3"
            label={t("labor.weekPlan.rail.editPlan")}
            onPress={onEditPlan}
          />
        ) : null}
      </Card>
    );

  const selected = unfinished.filter(
    (item) => !carryExcluded.has(item.id),
  ).length;
  return (
    <Card radius={16} elevated className="gap-3" testID="wp-unfinished">
      <View className="gap-0.5">
        <CardTitle>
          {t("labor.weekPlan.rail.unfinishedTitle", { week: weekNumber })}
        </CardTitle>
        <Cap>{t("labor.weekPlan.rail.unfinishedHint")}</Cap>
      </View>
      {unfinished.length > 0 ? (
        <CarryList
          items={unfinished}
          excluded={carryExcluded}
          onToggle={onCarryToggle}
        />
      ) : (
        <Text
          testID="wp-unfinished-none"
          className="font-sans text-[13.5px] leading-[19px] text-muted"
        >
          {movedCount > 0
            ? t("labor.weekPlan.rail.allMoved", {
                count: movedCount,
                week: nextWeek.weekNumber,
              })
            : t("labor.weekPlan.rail.noneUnfinished")}
        </Text>
      )}
      {unfinished.length > 0 && canEdit ? (
        <OutlineAction
          testID="wp-carry-next"
          icon="corner-up-right"
          label={t("labor.weekPlan.rail.carry", {
            count: selected,
            week: nextWeek.weekNumber,
          })}
          onPress={onCarry}
          disabled={selected === 0 || carrying}
        />
      ) : null}
      {canEdit ? (
        <View className="gap-2.5 border-t border-line pt-3">
          <View>
            <Cap>
              {t("labor.weekPlan.rail.nextWeek", {
                week: nextWeek.weekNumber,
                from: formatDayMonth(nextWeek.days[0]),
                to: formatDayMonth(nextWeek.days[nextWeek.days.length - 1]),
              })}
            </Cap>
            <Text
              testID="wp-next-week-planned"
              className="font-sans text-[13.5px] leading-[19px] text-ink"
            >
              {t("labor.weekPlan.rail.nextWeekPlanned", {
                count: nextWeek.planned,
              })}
            </Text>
          </View>
          <OutlineAction
            testID="wp-plan-next-week"
            icon="arrow-right"
            iconAfter
            label={t("labor.weekPlan.rail.planNextWeek", {
              week: nextWeek.weekNumber,
            })}
            onPress={onPlanNextWeek}
          />
        </View>
      ) : null}
    </Card>
  );
}

/** "Lý do chậm, bị block": how many unfinished jobs each reason explains this week. */
export function ReasonsCard() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { days, byDay } = useWeekPlanContext();
  const tally = reasonTally(days.flatMap((day) => byDay[day] ?? []));
  const max = Math.max(1, ...tally.map((row) => row.count));
  return (
    <Card radius={16} elevated className="gap-3" testID="wp-reasons-card">
      <CardTitle>{t("labor.weekPlan.rail.reasonsTitle")}</CardTitle>
      {tally.length > 0 ? (
        tally.map(({ reason, count }) => (
          <View
            key={reason}
            testID={`wp-reason-tally-${reason}`}
            accessible
            accessibilityLabel={`${t(`labor.weekPlan.reason.${reason}`)}: ${t("labor.weekPlan.rail.reasonCount", { count })}`}
            className="gap-1.5"
          >
            <View className="flex-row flex-wrap items-center justify-between gap-x-3">
              <View className="shrink flex-row items-center gap-1.5">
                <Icon name={REASON_ICON[reason]} size={14} color={tokens.ink} />
                <Text className="shrink font-sans text-[13.5px] leading-[19px] text-ink">
                  {t(`labor.weekPlan.reason.${reason}`)}
                </Text>
              </View>
              <Text className="font-sans text-[13px] leading-[19px] text-muted">
                {t("labor.weekPlan.rail.reasonCount", { count })}
              </Text>
            </View>
            <View className="h-1.5 overflow-hidden rounded-full bg-paper-2">
              <View
                className="h-1.5 rounded-full bg-ink"
                style={{ width: `${Math.round((count / max) * 100)}%` }}
              />
            </View>
          </View>
        ))
      ) : (
        <Text className="font-sans text-[13.5px] leading-[19px] text-muted">
          {t("labor.weekPlan.rail.noReasons")}
        </Text>
      )}
    </Card>
  );
}
