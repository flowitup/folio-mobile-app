/**
 * One task of the crew, as a short card: what (its group's dot, its name), how far (the bar,
 * total / planned with the unit, the star when over plan), what was logged on the day shown,
 * how it was rated, and whether it is late. Three or four of them fit under the day strip.
 *
 * The card is one button: a tap opens the task's sheet, where everything is typed. A long name
 * stops at two lines here (the sheet and the screen reader have it in full). Nothing has a
 * fixed height: at a larger text size the name and the figures wrap.
 */

import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import {
  dayRel,
  dowKey,
  entryOn,
  groupColor,
  isOverPlan,
  progressRatio,
  totalActual,
} from "@/lib/labor/week-plan";
import { cardShadow, useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import {
  Bar,
  DelayLabel,
  StarIcon,
  StatusStamp,
  qtyLabel,
  useDelayLabel,
  useGroupLabel,
} from "./week-plan-parts";
import type { WeekPlanItem } from "./week-plan-types";

/** A card's name is cut after this many lines; the task's sheet shows it whole. */
export const CARD_TITLE_LINES = 2;

export function TaskCard({ item }: { item: WeekPlanItem }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { today, focusDay, openTask } = useWeekPlanContext();
  const groupLabel = useGroupLabel();
  const delay = useDelayLabel()(item, today);

  const total = totalActual(item);
  const ratio = progressRatio(item);
  const over = isOverPlan(item);
  const progress =
    ratio !== null
      ? qtyLabel(total, item.qty_planned, item.unit)
      : total !== null
        ? t("labor.weekPlan.task.totalOnly", {
            total: qtyLabel(total, null, item.unit),
          })
        : t("labor.weekPlan.task.noPlannedQty");

  // What was logged on the day shown, when the task runs on it.
  const entry = focusDay ? entryOn(item, focusDay) : undefined;
  const dayName =
    focusDay === null
      ? ""
      : dayRel(focusDay, today) === "today"
        ? t("labor.weekPlan.days.today")
        : t(`labor.weekPlan.dow.short.${dowKey(focusDay)}`);
  const logged = !entry
    ? null
    : entry.qty_actual === null
      ? t("labor.weekPlan.card.notLogged", { day: dayName })
      : t("labor.weekPlan.card.logged", {
          day: dayName,
          qty: qtyLabel(entry.qty_actual, null, item.unit),
        });

  return (
    <Pressable
      testID={`wp-task-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={[
        item.title,
        item.group ? groupLabel(item.group) : null,
        t(`labor.weekPlan.status.${item.status}`),
        ratio !== null
          ? t("labor.weekPlan.task.progressAria", { label: progress })
          : progress,
        over ? t("labor.weekPlan.task.overPlan") : null,
        logged,
        delay,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint={t("labor.weekPlan.card.openHint")}
      onPress={() => openTask(item.id)}
      className="gap-1 rounded-[14px] border border-line bg-card px-3 py-2 active:opacity-80"
      style={cardShadow(tokens)}
    >
      <View className="flex-row items-start gap-2">
        {item.group ? (
          <View
            testID={`wp-group-${item.id}`}
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              // Level with the first line of the name.
              marginTop: 6,
              backgroundColor: groupColor(item.group),
            }}
          />
        ) : null}
        <Text
          testID={`wp-task-title-${item.id}`}
          numberOfLines={CARD_TITLE_LINES}
          className="min-w-0 flex-1 font-sans-semibold text-[15.5px] leading-[21px] text-ink"
        >
          {item.title}
        </Text>
        {over ? <StarIcon size={20} testID={`wp-star-${item.id}`} /> : null}
        <StatusStamp testID={`wp-status-${item.id}`} status={item.status} />
      </View>

      <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-0.5">
        {ratio !== null ? (
          <View style={{ flexGrow: 1, flexBasis: 72, maxWidth: 150 }}>
            <Bar ratio={ratio} testID={`wp-bar-${item.id}`} />
          </View>
        ) : null}
        <Text
          testID={`wp-progress-label-${item.id}`}
          className={
            ratio !== null || total !== null
              ? "font-mono text-[14px] leading-[20px] text-ink"
              : "font-sans text-[12.5px] leading-[17px] text-muted"
          }
        >
          {progress}
        </Text>
        {logged ? (
          <Text
            testID={`wp-logged-${item.id}`}
            className="ml-auto font-sans-medium text-[12.5px] leading-[17px] text-muted"
          >
            {logged}
          </Text>
        ) : null}
      </View>

      <DelayLabel
        testID={`wp-delay-${item.id}`}
        item={item}
        today={today}
        compact
      />
    </Pressable>
  );
}
