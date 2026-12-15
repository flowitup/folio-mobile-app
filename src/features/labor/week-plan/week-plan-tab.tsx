/**
 * "Kế hoạch tuần": the weekly labor plan of a project, day by day, planned against actual.
 * Two views on the phone: tracking (log each day) and planning (type the jobs of each day).
 * The web's A4 sheet is not drawn here.
 *
 * A manager (project:manage_labor) writes; everyone else only reads. Attendance is shown (how
 * many workers were on site) but never written from here.
 */

import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { ErrorState } from "@/components/ui/primitives";
import { useKeyboardOverlap } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { showToast } from "@/components/ui/toast";
import { useLaborEntries } from "@/features/labor/labor-api";
import type { Worker } from "@/features/labor/labor-types";
import { businessToday, formatDayMonth } from "@/lib/format/date";
import {
  addDaysToDayKey,
  carriedTargets,
  deleteNeedsConfirm,
  dowKey,
  formatWeekRange,
  groupByDay,
  isoWeekNumber,
  presentByDay,
  sundayOf,
  unfinishedItems,
  weekDays,
  weekRel,
  weekStartOf,
} from "@/lib/labor/week-plan";
import { ApiError } from "@/lib/query/api-error";
import { apiErrorMessage } from "@/lib/query/api-error-message";
import { useTokens } from "@/theme/tokens";

import { useSundayPrefs } from "./sunday-prefs";
import { useWeekPlan } from "./use-week-plan";
import { ReasonsCard, UnfinishedCard } from "./week-plan-carry";
import { WeekPlanProvider } from "./week-plan-context";
import type {
  Attendance,
  PlanWorker,
  WeekPlanContextValue,
} from "./week-plan-context";
import { DayCard, usePlannedLabel } from "./week-plan-day-card";
import { ItemSheet } from "./week-plan-item-sheet";
import { Stamp } from "./week-plan-parts";
import { PlanView } from "./week-plan-plan-view";
import { WeekStrip } from "./week-plan-strip";
import type { WeekPlanItem } from "./week-plan-types";

export type WeekPlanView = "track" | "plan";
const VIEWS: WeekPlanView[] = ["track", "plan"];

/** Room kept above a day card when a tile of the week strip scrolls to it. */
const DAY_SCROLL_MARGIN = 8;
/** Statuses of a failed save whose own message says more than "not saved". */
const SPOKEN_STATUSES = new Set([403, 404, 429]);

interface WeekPlanTabProps {
  projectId: string;
  /** May write the plan (project:manage_labor). */
  canEdit: boolean;
  /** Sees the whole site's labor (manage_labor or view_pay): all workers and attendance. */
  fullView: boolean;
  /** The labor tab's workers, inactive ones included (a job may still name them). */
  workers: Worker[];
  colorOf: (workerId: string) => string;
  roleOf: (workerId: string) => string | null;
  /** Scrolls the page to `y`, counted from the top of this tab. */
  onScrollTo?: (y: number) => void;
}

export function WeekPlanTab({
  projectId,
  canEdit,
  fullView,
  workers,
  colorOf,
  roleOf,
  onScrollTo,
}: WeekPlanTabProps) {
  const { t, i18n } = useTranslation();
  const tokens = useTokens();
  const plannedLabel = usePlannedLabel();

  // The business's day (Paris), as the overview and the expenses tab: a phone on Vietnam
  // time does not log Friday's jobs on Thursday evening.
  const today = businessToday();
  const thisWeek = weekStartOf(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [view, setView] = useState<WeekPlanView>("track");
  // Without the right to write there is no planning view.
  const shownView: WeekPlanView = canEdit ? view : "track";
  // Days the user opened or closed by hand; the others follow the default (isOpen).
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  // Today starts in quick-entry mode: logging it is what the tab is opened for.
  const [editingDays, setEditingDays] = useState<Record<string, boolean>>({
    [today]: true,
  });
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [carryExcluded, setCarryExcluded] = useState<Set<string>>(
    () => new Set(),
  );
  const [carrying, setCarrying] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<WeekPlanItem | null>(null);
  const [sundayPrefs, setSundayPref] = useSundayPrefs(projectId);
  const sheet = useRef<BottomSheetModal>(null);
  // Android (edge to edge): the keyboard covers the bottom of the page instead of resizing
  // it, so the page gets that much room to scroll the field being typed in above it. 0 on
  // iOS, where the scroller makes the room itself.
  const keyboard = useKeyboardOverlap();
  const dayTops = useRef(new Map<string, number>());

  const onSaveError = useCallback(
    (error: unknown) => {
      showToast(
        error instanceof ApiError && SPOKEN_STATUSES.has(error.status)
          ? apiErrorMessage(error, t, i18n.language)
          : t("labor.weekPlan.errors.saveFailed"),
        "error",
      );
    },
    [t, i18n.language],
  );
  const data = useWeekPlan({ projectId, weekStart, onSaveError });
  const { items, editItem, commitItem, addItem, removeItem } = data;

  // ---- The week shown and the weeks around it ----

  const hasSunday = useCallback(
    (week: string) =>
      sundayPrefs[week] ?? items.some((item) => item.date === sundayOf(week)),
    [sundayPrefs, items],
  );
  const sunday = hasSunday(weekStart);
  const days = useMemo(() => weekDays(weekStart, sunday), [weekStart, sunday]);
  const weekNumber = isoWeekNumber(weekStart);
  const previousWeek = addDaysToDayKey(weekStart, -7);
  const nextWeek = addDaysToDayKey(weekStart, 7);
  const nextDays = weekDays(nextWeek, hasSunday(nextWeek));

  const byDay = useMemo(() => groupByDay(items, days), [items, days]);
  const itemsById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );
  const carried = useMemo(() => carriedTargets(items), [items]);
  const unfinished = useMemo(() => unfinishedItems(items, days), [items, days]);
  const previousUnfinished = unfinishedItems(
    items,
    weekDays(previousWeek, hasSunday(previousWeek)),
  );
  const movedCount = days.reduce(
    (sum, day) =>
      sum + byDay[day].filter((item) => carried.has(item.id)).length,
    0,
  );
  const nextPlanned = groupByDay(items, nextDays);

  // ---- Attendance and names (read only) ----

  const entries = useLaborEntries(
    projectId,
    weekStart,
    sundayOf(weekStart),
    fullView,
  );
  const attendance = useMemo<Attendance>(() => {
    // Attendance is a courtesy here: without it the plan still works, the counts are just
    // not shown.
    if (!fullView || entries.data === undefined) return {};
    const present = presentByDay(entries.data);
    return Object.fromEntries(
      weekDays(weekStart, true).map((day) => [day, present[day] ?? null]),
    );
  }, [fullView, entries.data, weekStart]);
  const planWorkers = useMemo<PlanWorker[]>(
    () =>
      workers.map((worker) => ({
        id: worker.id,
        name: worker.person_name ?? worker.name,
        role: roleOf(worker.id),
        color: colorOf(worker.id),
        active: worker.is_active,
      })),
    // `colorOf` and `roleOf` are new functions on every render of the labor tab; what they
    // answer only changes with the workers and the language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workers, i18n.language, tokens],
  );
  const workersById = useMemo(
    () => new Map(planWorkers.map((worker) => [worker.id, worker])),
    [planWorkers],
  );
  /** The workers a job can be given to: the active ones, in the roster's order. */
  const roster = useMemo(
    () => planWorkers.filter((worker) => worker.active),
    [planWorkers],
  );

  const openSheet = useCallback((id: string) => {
    setSheetId(id);
    // Presented a tick later, so the sheet is drawn with that job before it slides in.
    setTimeout(() => sheet.current?.present(), 0);
  }, []);

  const context = useMemo<WeekPlanContextValue>(
    () => ({
      today,
      canEdit,
      weekStart,
      weekNumber,
      days,
      byDay,
      carriedFromWeek: (item) => {
        const source = item.carried_from
          ? itemsById.get(item.carried_from)
          : undefined;
        return source ? isoWeekNumber(source.date) : null;
      },
      movedToWeek: (item) => {
        const target = carried.get(item.id);
        return target ? isoWeekNumber(target.date) : null;
      },
      attendance,
      workersById,
      editItem,
      commitItem,
      addItem,
      openSheet,
    }),
    [
      today,
      canEdit,
      weekStart,
      weekNumber,
      days,
      byDay,
      itemsById,
      carried,
      attendance,
      workersById,
      editItem,
      commitItem,
      addItem,
      openSheet,
    ],
  );

  const dayLabel = (day: string) =>
    `${t(`labor.weekPlan.dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`;
  const scrollToTop = () => setTimeout(() => onScrollTo?.(0), 0);

  // ---- Week and view ----

  const goToWeek = (week: string) => {
    // What was typed in the week being left is saved before its lines go away.
    void data.flush();
    sheet.current?.dismiss();
    setSheetId(null);
    dayTops.current.clear();
    setWeekStart(week);
  };

  // ---- Days: open / close, quick entry ----

  const isOpen = (day: string) => {
    if (day in openDays) return openDays[day];
    // This week shows today open and the rest closed; another week shows all its days.
    return weekStart !== thisWeek || day === today;
  };
  const toggleAll = (open: boolean, skip: string | null) => {
    setOpenDays((previous) => ({
      ...previous,
      ...Object.fromEntries(
        days.filter((day) => day !== skip).map((day) => [day, open]),
      ),
    }));
  };
  const goToDay = (day: string) => {
    setOpenDays((previous) => ({ ...previous, [day]: true }));
    // Once the card has opened: its top does not move, the cards above it stay as they are.
    setTimeout(() => {
      const top = dayTops.current.get(day);
      if (top !== undefined) onScrollTo?.(Math.max(0, top - DAY_SCROLL_MARGIN));
    }, 50);
  };
  const toggleEdit = (day: string) => {
    const editing = !editingDays[day];
    setEditingDays((previous) => ({ ...previous, [day]: editing }));
    setOpenDays((previous) => ({ ...previous, [day]: true }));
    if (!editing)
      void data
        .flush()
        .then(() =>
          showToast(
            t("labor.weekPlan.day.saved", { day: dayLabel(day) }),
            "success",
          ),
        );
  };

  // ---- Carry unfinished jobs over (only the ticked ones, only when asked) ----

  const toggleCarry = (id: string, selected: boolean) => {
    setCarryExcluded((previous) => {
      const next = new Set(previous);
      if (selected) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const carry = async (sources: WeekPlanItem[], targetWeek: string) => {
    const picked = sources.filter((item) => !carryExcluded.has(item.id));
    if (picked.length === 0 || carrying) return;
    setCarrying(true);
    const count = await data.carryItems(picked, targetWeek);
    setCarrying(false);
    if (count === 0) return;
    const day = dayLabel(targetWeek);
    showToast(
      targetWeek === weekStart
        ? t("labor.weekPlan.toast.carriedHere", { count, day })
        : t("labor.weekPlan.toast.carriedNext", {
            count,
            day,
            week: isoWeekNumber(targetWeek),
          }),
      "success",
    );
  };

  // ---- Planning ----

  const duplicate = async (item: WeekPlanItem) => {
    const next = days[days.indexOf(item.date) + 1];
    if (!next) {
      showToast(t("labor.weekPlan.toast.lastDay"));
      return;
    }
    const created = await addItem({
      date: next,
      planned: item.planned,
      unplanned: item.unplanned,
      worker_ids: item.worker_ids,
    });
    if (created)
      showToast(
        t("labor.weekPlan.toast.repeated", { day: dayLabel(next) }),
        "success",
      );
  };
  const deleteNow = async (item: WeekPlanItem) => {
    if (sheetId === item.id) {
      sheet.current?.dismiss();
      setSheetId(null);
    }
    if (await removeItem(item.id))
      showToast(
        t("labor.weekPlan.toast.deleted", { task: plannedLabel(item) }),
        "success",
      );
  };
  // A job with something logged on it is not deleted on one tap.
  const askDelete = (item: WeekPlanItem) => {
    if (deleteNeedsConfirm(item)) setPendingDelete(item);
    else void deleteNow(item);
  };
  const savePlan = async () => {
    await data.flush();
    showToast(
      t("labor.weekPlan.toast.planSaved", { week: weekNumber }),
      "success",
    );
  };
  const changeSunday = (on: boolean) => {
    setSundayPref(weekStart, on);
    showToast(
      on
        ? t("labor.weekPlan.toast.sundayOn", { week: weekNumber })
        : t("labor.weekPlan.toast.sundayOff"),
    );
  };

  const sheetItem = sheetId ? (itemsById.get(sheetId) ?? null) : null;
  const rel = weekRel(days, today);
  // Today comes first, to log it fast; the other days follow in order.
  const todayFirst = days.includes(today);
  const anyOpen = days.some(
    (day) => !(todayFirst && day === today) && isOpen(day),
  );
  const card = (day: string) => (
    <DayCard
      key={day}
      day={day}
      open={isOpen(day)}
      editing={Boolean(editingDays[day])}
      onToggle={() =>
        setOpenDays((previous) => ({ ...previous, [day]: !isOpen(day) }))
      }
      onToggleEdit={() => toggleEdit(day)}
      onTop={(y) => dayTops.current.set(day, y)}
    />
  );
  const listTitle = (label: string, withToggle: boolean) => (
    <View className="-mb-1.5 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <Text
        accessibilityRole="header"
        className="shrink font-sans-semibold text-[15px] leading-[21px] text-ink"
      >
        {label}
      </Text>
      {withToggle ? (
        <Pressable
          testID="wp-toggle-all"
          accessibilityRole="button"
          onPress={() => toggleAll(!anyOpen, todayFirst ? today : null)}
          hitSlop={10}
          className="justify-center active:opacity-70"
          style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
        >
          <Text className="font-sans-medium text-[13.5px] leading-[19px] text-ink">
            {anyOpen
              ? t("labor.weekPlan.list.collapseAll")
              : t("labor.weekPlan.list.expandAll")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <WeekPlanProvider value={context}>
      <View testID="week-plan" style={{ gap: 16 }}>
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-2">
          <WeekArrow
            testID="wp-prev-week"
            icon="chevron-left"
            label={t("labor.weekPlan.prevWeek")}
            onPress={() => goToWeek(previousWeek)}
          />
          <View className="shrink px-1" accessibilityLiveRegion="polite">
            <Text
              testID="wp-week-number"
              className="font-serif-medium text-[20px] leading-[25px] text-ink"
            >
              {t("labor.weekPlan.weekNumber", { week: weekNumber })}
            </Text>
            <Text
              testID="wp-week-range"
              className="font-mono-regular text-[12px] leading-[16px] text-muted"
            >
              {formatWeekRange(days[0], days[days.length - 1])}
            </Text>
          </View>
          <WeekArrow
            testID="wp-next-week"
            icon="chevron-right"
            label={t("labor.weekPlan.nextWeek")}
            onPress={() => goToWeek(nextWeek)}
          />
          {weekStart === thisWeek ? (
            <Stamp
              testID="wp-this-week"
              tone="accent"
              label={t("labor.weekPlan.thisWeek")}
            />
          ) : (
            <Pressable
              testID="wp-back-to-this-week"
              accessibilityRole="button"
              onPress={() => goToWeek(thisWeek)}
              hitSlop={8}
              className="justify-center px-1 active:opacity-70"
              style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
            >
              <Text className="font-sans-medium text-[13.5px] leading-[19px] text-accent-ink underline">
                {t("labor.weekPlan.backToThisWeek")}
              </Text>
            </Pressable>
          )}
        </View>

        {canEdit ? (
          <Segmented<WeekPlanView>
            testID="wp-view"
            size="sm"
            accessibilityLabel={t("labor.weekPlan.viewMode.aria")}
            value={shownView}
            onChange={(next) => {
              // Leaving a view saves what was typed in it.
              void data.flush();
              setView(next);
            }}
            options={VIEWS.map((value) => ({
              value,
              label: t(`labor.weekPlan.viewMode.${value}`),
            }))}
          />
        ) : (
          <Stamp
            testID="wp-read-only"
            tone="muted"
            icon="lock"
            label={t("labor.weekPlan.readOnly")}
          />
        )}

        {data.status === "loading" ? (
          <View testID="wp-loading" style={{ gap: 12 }}>
            <Skeleton width="100%" height={168} radius={16} />
            <Skeleton width="100%" height={72} radius={16} />
            <Skeleton width="100%" height={56} radius={16} />
            <Skeleton width="100%" height={56} radius={16} />
          </View>
        ) : data.status === "error" ? (
          <View testID="wp-load-failed">
            <ErrorState
              message={t("labor.weekPlan.errors.loadFailed")}
              retryLabel={t("common.retry")}
              onRetry={data.reload}
            />
          </View>
        ) : shownView === "track" ? (
          <>
            <WeekStrip onGoToDay={goToDay} />
            {rel === "future" ? (
              <View
                testID="wp-future-banner"
                className="flex-row items-start gap-2 rounded-[12px] bg-paper-2 p-3"
              >
                <View className="pt-0.5">
                  <Icon name="info" size={16} color={tokens.muted} />
                </View>
                <Text className="min-w-0 flex-1 font-sans text-[13.5px] leading-[19px] text-ink">
                  {t("labor.weekPlan.list.futureBanner", { week: weekNumber })}
                </Text>
              </View>
            ) : null}
            {todayFirst ? (
              <>
                {listTitle(t("labor.weekPlan.list.today"), false)}
                {card(today)}
                {listTitle(t("labor.weekPlan.list.others"), true)}
                {days.filter((day) => day !== today).map(card)}
              </>
            ) : (
              <>
                {listTitle(t("labor.weekPlan.list.all"), true)}
                {days.map(card)}
              </>
            )}
            <UnfinishedCard
              future={rel === "future"}
              unfinished={unfinished}
              movedCount={movedCount}
              carryExcluded={carryExcluded}
              onCarryToggle={toggleCarry}
              onCarry={() => void carry(unfinished, nextWeek)}
              carrying={carrying}
              nextWeek={{
                weekNumber: isoWeekNumber(nextWeek),
                days: nextDays,
                planned: nextDays.reduce(
                  (sum, day) => sum + nextPlanned[day].length,
                  0,
                ),
              }}
              onPlanNextWeek={() => {
                goToWeek(nextWeek);
                setView("plan");
                scrollToTop();
              }}
              onEditPlan={() => {
                setView("plan");
                scrollToTop();
              }}
            />
            {rel === "future" ? null : <ReasonsCard />}
          </>
        ) : (
          <PlanView
            saving={data.saving}
            onSave={() => void savePlan()}
            sunday={sunday}
            onSundayChange={changeSunday}
            previousUnfinished={previousUnfinished}
            previousWeekNumber={isoWeekNumber(previousWeek)}
            carryExcluded={carryExcluded}
            onCarryToggle={toggleCarry}
            onCarry={() => void carry(previousUnfinished, weekStart)}
            carrying={carrying}
            onDuplicate={(item) => void duplicate(item)}
            onDelete={askDelete}
          />
        )}
        {keyboard > 0 ? (
          <View testID="wp-keyboard-room" style={{ height: keyboard }} />
        ) : null}
      </View>

      <ItemSheet
        ref={sheet}
        item={sheetItem}
        roster={roster}
        onClose={() => sheet.current?.dismiss()}
        onDismiss={() => {
          // Closed with a field still open: what was typed is sent now, not at its pause.
          void data.flush();
          setSheetId(null);
        }}
        onDelete={askDelete}
      />
      <ConfirmDialog
        visible={pendingDelete !== null}
        title={t("labor.weekPlan.sheet.confirmDelete")}
        message={pendingDelete ? plannedLabel(pendingDelete) : undefined}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        focusCancel
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void deleteNow(pendingDelete);
          setPendingDelete(null);
        }}
      />
    </WeekPlanProvider>
  );
}

function WeekArrow({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: "chevron-left" | "chevron-right";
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
      className="items-center justify-center rounded-xl border border-line-strong bg-card active:opacity-70"
      style={{
        minWidth: BUTTON_MIN_HEIGHT.sm,
        minHeight: BUTTON_MIN_HEIGHT.sm,
      }}
    >
      <Icon name={icon} size={18} color={tokens.ink} />
    </Pressable>
  );
}
