/**
 * "Kế hoạch tuần": the weekly labor plan of a project. A task is created once and runs over
 * several days; each day takes the quantity done that day; the task is rated by hand, once.
 * One view on the phone: the week's summary, the owner's own tasks, then one card per task of
 * the crew. The web's A4 sheet is not drawn here.
 *
 * A manager (project:manage_labor) writes; everyone else only reads. Attendance is shown (how
 * many workers were on site) but never written from here.
 */

import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Switch, Text, View } from "react-native";

import { Button, BUTTON_MIN_HEIGHT } from "@/components/ui/button";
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
  NO_WEEK_FILTER,
  addDaysToDayKey,
  applyWeekFilter,
  dayHasRecord,
  deleteNeedsConfirm,
  dowKey,
  entryOn,
  formatWeekRange,
  groupOptions,
  isWeekFilterActive,
  isoWeekNumber,
  nextDayToAdd,
  presentByDay,
  siteTasksOnDay,
  sundayOf,
  tasksOfWeek,
  toggleWeekFilter,
  totalActual,
  unitKey,
  weekDays,
  weekRel,
  weekStartOf,
} from "@/lib/labor/week-plan";
import type { WeekFilter, WeekFilterClick } from "@/lib/labor/week-plan";
import { ApiError } from "@/lib/query/api-error";
import { apiErrorMessage } from "@/lib/query/api-error-message";
import { useTokens } from "@/theme/tokens";

import { useSundayPrefs } from "./sunday-prefs";
import { useWeekPlan } from "./use-week-plan";
import { AddDayDialog } from "./week-plan-add-day-dialog";
import type { AddDayQuestion } from "./week-plan-add-day-dialog";
import { WeekPlanProvider } from "./week-plan-context";
import type {
  Attendance,
  PlanWorker,
  WeekPlanContextValue,
} from "./week-plan-context";
import { OwnerRow } from "./week-plan-owner-row";
import { OutlineAction, Stamp, qtyLabel } from "./week-plan-parts";
import { WeekSummary } from "./week-plan-summary";
import { TaskCard } from "./week-plan-task-card";
import { TaskSheet } from "./week-plan-task-sheet";
import type { TaskFormTarget } from "./week-plan-task-sheet";
import type {
  CreateWeekPlanItemPayload,
  WeekPlanItem,
} from "./week-plan-types";

/** Room left above the card the page scrolls to. */
const CARD_SCROLL_GAP = 12;
/** How long the page keeps following that card while the list settles. */
const FOLLOW_CARD_MS = 800;

/** Statuses of a failed save whose own message says more than "not saved". */
const SPOKEN_STATUSES = new Set([403, 404, 429]);

interface WeekPlanTabProps {
  projectId: string;
  /** May write the plan (project:manage_labor). */
  canEdit: boolean;
  /** Sees the whole site's labor (manage_labor or view_pay): all workers and attendance. */
  fullView: boolean;
  /** The labor tab's workers, inactive ones included (a task may still name them). */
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

  // The business's day (Paris), as the overview and the expenses tab: a phone on Vietnam
  // time does not log Friday's work on Thursday evening.
  const today = businessToday();
  const thisWeek = weekStartOf(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [form, setForm] = useState<TaskFormTarget | null>(null);
  const [addDayQuestion, setAddDayQuestion] = useState<AddDayQuestion | null>(
    null,
  );
  const [pendingDelete, setPendingDelete] = useState<WeekPlanItem | null>(null);
  const [pendingRemoveDay, setPendingRemoveDay] = useState<{
    item: WeekPlanItem;
    day: string;
  } | null>(null);
  const [sundayPrefs, setSundayPref] = useSundayPrefs(projectId);
  // What was tapped in the summary. It lives here only: nothing is saved or sent.
  const [filter, setFilter] = useState<WeekFilter>(NO_WEEK_FILTER);
  const toggleFilter = useCallback(
    (click: WeekFilterClick) =>
      setFilter((current) => toggleWeekFilter(current, click)),
    [],
  );
  const clearFilter = useCallback(() => setFilter(NO_WEEK_FILTER), []);
  const sheet = useRef<BottomSheetModal>(null);
  // Android (edge to edge): the keyboard covers the bottom of the page instead of resizing
  // it, so the page gets that much room to scroll the field being typed in above it. 0 on
  // iOS, where the scroller makes the room itself.
  const keyboard = useKeyboardOverlap();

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
  const {
    items,
    editItem,
    logEntry,
    commit,
    addItem,
    saveItem,
    removeItem,
    addDay,
    removeDay,
    shiftItem,
  } = data;

  // ---- The week shown ----

  // Sunday shows when it was switched on, or when a task already has a day on it.
  const sunday =
    sundayPrefs[weekStart] ??
    items.some((item) =>
      item.entries.some((entry) => entry.date === sundayOf(weekStart)),
    );
  const days = useMemo(() => weekDays(weekStart, sunday), [weekStart, sunday]);
  const weekNumber = isoWeekNumber(weekStart);
  const previousWeek = addDaysToDayKey(weekStart, -7);
  const nextWeek = addDaysToDayKey(weekStart, 7);
  const siteTasks = useMemo(
    () => tasksOfWeek(items, days, "site"),
    [items, days],
  );
  const ownerTasks = useMemo(
    () => tasksOfWeek(items, days, "owner"),
    [items, days],
  );
  const groups = useMemo(
    () =>
      groupOptions(
        data.groups,
        items.map((item) => item.group),
      ),
    [data.groups, items],
  );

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
  /** The workers a task can be given to: the active ones, in the roster's order. */
  const roster = useMemo(
    () => planWorkers.filter((worker) => worker.active),
    [planWorkers],
  );

  const dayLabel = useCallback(
    (day: string) =>
      `${t(`labor.weekPlan.dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`,
    [t],
  );

  // ---- The task form ----

  const openTarget = useCallback((target: TaskFormTarget) => {
    setForm(target);
    // Presented a tick later, so the sheet is drawn with that task before it slides in.
    setTimeout(() => sheet.current?.present(), 0);
  }, []);
  const openForm = useCallback(
    (id: string) => {
      const item = items.find((candidate) => candidate.id === id);
      if (item) openTarget({ mode: "edit", item });
    },
    [items, openTarget],
  );
  const closeForm = useCallback(() => sheet.current?.dismiss(), []);
  const submitForm = async (
    target: TaskFormTarget,
    payload: CreateWeekPlanItemPayload,
  ): Promise<boolean> => {
    if (target.mode === "create") {
      const created = await addItem(payload);
      if (created)
        showToast(
          t("labor.weekPlan.toast.added", { task: created.title }),
          "success",
        );
      return created !== null;
    }
    // The kind of a task does not change once it exists.
    const { kind: _kind, ...changes } = payload;
    const saved = await saveItem(target.item.id, changes);
    if (saved)
      showToast(
        t("labor.weekPlan.toast.saved", { task: saved.title }),
        "success",
      );
    return saved !== null;
  };

  // ---- Days of a task ----

  const addDayNow = useCallback(
    async (item: WeekPlanItem, day: string) => {
      if (await addDay(item.id, day))
        showToast(
          t("labor.weekPlan.toast.dayAdded", {
            day: dayLabel(day),
            task: item.title,
          }),
          "success",
        );
    },
    [addDay, t, dayLabel],
  );
  const askAddDay = useCallback(
    (item: WeekPlanItem) => {
      const day = nextDayToAdd(item, sunday);
      const others = siteTasksOnDay(items, day, item.id);
      // The day is free: nothing to ask. Otherwise ask once, for all the tasks on it.
      if (others.length === 0) void addDayNow(item, day);
      else setAddDayQuestion({ item, day, others });
    },
    [items, sunday, addDayNow],
  );
  const answerAddDay = async (
    question: AddDayQuestion,
    choice: "keep" | "push",
  ) => {
    setAddDayQuestion(null);
    if (choice === "push") {
      let pushed = 0;
      for (const other of question.others) {
        if (!(await shiftItem(other.id, question.day))) return;
        pushed += 1;
      }
      showToast(t("labor.weekPlan.toast.pushed", { count: pushed }));
    }
    await addDayNow(question.item, question.day);
  };
  const removeDayNow = useCallback(
    async (item: WeekPlanItem, day: string) => {
      if (await removeDay(item.id, day))
        showToast(t("labor.weekPlan.toast.dayRemoved", { day: dayLabel(day) }));
    },
    [removeDay, t, dayLabel],
  );
  // A day with something written on it is not taken off on one tap: what was logged goes
  // with it. An empty day goes at once.
  const askRemoveDay = useCallback(
    (item: WeekPlanItem, day: string) => {
      // The live task: what was just typed on that day counts too.
      const entry = entryOn(
        items.find((candidate) => candidate.id === item.id) ?? item,
        day,
      );
      if (entry && dayHasRecord(entry)) setPendingRemoveDay({ item, day });
      else void removeDayNow(item, day);
    },
    [items, removeDayNow],
  );

  // ---- Delete ----

  const deleteNow = useCallback(
    async (item: WeekPlanItem) => {
      // The form open on that task closes with it.
      if (form?.mode === "edit" && form.item.id === item.id)
        sheet.current?.dismiss();
      if (await removeItem(item.id))
        showToast(
          t("labor.weekPlan.toast.deleted", { task: item.title }),
          "success",
        );
    },
    [removeItem, t, form],
  );
  // A task with something logged on it is not deleted on one tap.
  const askDelete = useCallback(
    (item: WeekPlanItem) => {
      if (deleteNeedsConfirm(item)) setPendingDelete(item);
      else void deleteNow(item);
    },
    [deleteNow],
  );

  const context = useMemo<WeekPlanContextValue>(
    () => ({
      today,
      canEdit,
      weekStart,
      weekNumber,
      days,
      siteTasks,
      ownerTasks,
      attendance,
      filter,
      toggleFilter,
      clearFilter,
      workersById,
      editItem,
      logEntry,
      commit,
      openForm,
      addDay: askAddDay,
      removeDay: askRemoveDay,
      deleteItem: askDelete,
    }),
    [
      today,
      canEdit,
      weekStart,
      weekNumber,
      days,
      siteTasks,
      ownerTasks,
      attendance,
      filter,
      toggleFilter,
      clearFilter,
      workersById,
      editItem,
      logEntry,
      commit,
      openForm,
      askAddDay,
      askRemoveDay,
      askDelete,
    ],
  );

  // ---- What the summary's choices leave ----

  const filtering = isWeekFilterActive(filter);
  const result = useMemo(
    () => applyWeekFilter(siteTasks, filter, today),
    [siteTasks, filter, today],
  );
  // The choices, in words, in the order of the summary.
  const choices: string[] = [];
  if (filter.rating) choices.push(t(`labor.weekPlan.status.${filter.rating}`));
  if (filter.late) choices.push(t("labor.weekPlan.filter.late"));
  if (filter.unit !== null) {
    const unit =
      siteTasks
        .find((item) => unitKey(item.unit) === filter.unit)
        ?.unit?.trim() || filter.unit;
    choices.push(
      t("labor.weekPlan.filter.unit", {
        unit: unit || t("labor.weekPlan.summary.noUnit"),
      }),
    );
  }
  if (filter.day)
    choices.push(t("labor.weekPlan.filter.day", { day: dayLabel(filter.day) }));

  // A day was chosen: the page goes to its first task. Where each card sits is told by its
  // own layout; the bar that appears above the list moves the cards down, so for a short
  // while the page follows the card's new place.
  const scrollTo = useRef(onScrollTo);
  useEffect(() => {
    scrollTo.current = onScrollTo;
  });
  const cardTops = useRef(new Map<string, number>());
  const following = useRef<{ id: string; until: number } | null>(null);
  const firstOnDay = result.firstOnDay;
  useEffect(() => {
    if (!firstOnDay) {
      following.current = null;
      return;
    }
    following.current = { id: firstOnDay, until: Date.now() + FOLLOW_CARD_MS };
    const y = cardTops.current.get(firstOnDay);
    if (y !== undefined) scrollTo.current?.(Math.max(0, y - CARD_SCROLL_GAP));
  }, [filter.day, firstOnDay]);
  const onCardLayout = useCallback((id: string, y: number) => {
    const moved = cardTops.current.get(id) !== y;
    cardTops.current.set(id, y);
    const target = following.current;
    if (moved && target?.id === id && Date.now() < target.until)
      scrollTo.current?.(Math.max(0, y - CARD_SCROLL_GAP));
  }, []);

  // ---- Week ----

  const goToWeek = (week: string) => {
    // What was typed in the week being left is saved before its cards go away.
    void data.flush();
    sheet.current?.dismiss();
    setForm(null);
    setAddDayQuestion(null);
    setPendingRemoveDay(null);
    // A choice made on one week's summary says nothing about another week.
    setFilter(NO_WEEK_FILTER);
    setWeekStart(week);
    // Another week starts from its top: its summary, not the middle of the week just left.
    onScrollTo?.(0);
  };
  const changeSunday = (on: boolean) => {
    setSundayPref(weekStart, on);
    // Sunday goes away: so does a choice of that day.
    if (!on)
      setFilter((current) =>
        current.day === sundayOf(weekStart)
          ? { ...current, day: null }
          : current,
      );
    showToast(
      on
        ? t("labor.weekPlan.toast.sundayOn", { week: weekNumber })
        : t("labor.weekPlan.toast.sundayOff"),
    );
  };

  const future = weekRel(days, today) === "future";

  // What the two confirmations say will be lost.
  const removeDayEntry = pendingRemoveDay
    ? entryOn(
        items.find((item) => item.id === pendingRemoveDay.item.id) ??
          pendingRemoveDay.item,
        pendingRemoveDay.day,
      )
    : undefined;
  const removeDayMessage = !pendingRemoveDay
    ? undefined
    : removeDayEntry && removeDayEntry.qty_actual !== null
      ? t("labor.weekPlan.task.removeDayConfirmQty", {
          task: pendingRemoveDay.item.title,
          qty: qtyLabel(
            removeDayEntry.qty_actual,
            null,
            pendingRemoveDay.item.unit,
          ),
        })
      : t("labor.weekPlan.task.removeDayConfirmNote", {
          task: pendingRemoveDay.item.title,
        });
  const deleteTotal = pendingDelete ? totalActual(pendingDelete) : null;
  const deleteMessage = !pendingDelete
    ? undefined
    : deleteTotal !== null && deleteTotal > 0
      ? `${pendingDelete.title}\n${t("labor.weekPlan.form.confirmDeleteQty", {
          qty: qtyLabel(deleteTotal, null, pendingDelete.unit),
        })}`
      : pendingDelete.title;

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

        {canEdit ? null : (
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
        ) : (
          <>
            <WeekSummary />
            <OwnerRow onAdd={addItem} />

            <View className="gap-2">
              <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-1">
                <Text
                  accessibilityRole="header"
                  className="shrink font-sans-semibold text-[16px] leading-[22px] text-ink"
                >
                  {t("labor.weekPlan.task.sectionTitle")}
                </Text>
                {canEdit ? (
                  // Every change is saved as it is made: this mark says so, there is no
                  // "save the plan" button to press.
                  <View accessibilityLiveRegion="polite" testID="wp-save-state">
                    {data.saving ? (
                      <Stamp
                        tone="warning"
                        label={t("labor.weekPlan.saving.saving")}
                      />
                    ) : (
                      <Stamp
                        tone="positive"
                        icon="check"
                        label={t("labor.weekPlan.saving.saved")}
                      />
                    )}
                  </View>
                ) : null}
              </View>
              {canEdit ? (
                <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <Pressable
                    testID="wp-sunday"
                    accessibilityRole="switch"
                    accessibilityState={{ checked: sunday }}
                    accessibilityLabel={t("labor.weekPlan.sunday")}
                    onPress={() => changeSunday(!sunday)}
                    className="min-w-0 shrink flex-row items-center gap-3 active:opacity-70"
                    style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
                  >
                    {/* The row is the control; the switch only shows the state (as BankSwitchRow). */}
                    <View pointerEvents="none">
                      <Switch
                        value={sunday}
                        trackColor={{
                          false: tokens.line2,
                          true: tokens.positive,
                        }}
                        thumbColor={tokens.card}
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                      />
                    </View>
                    <Text className="shrink font-sans-medium text-[14px] leading-[20px] text-ink">
                      {t("labor.weekPlan.sunday")}
                    </Text>
                  </Pressable>
                  <Button
                    testID="wp-new-task"
                    label={t("labor.weekPlan.task.add")}
                    size="sm"
                    onPress={() =>
                      openTarget({
                        mode: "create",
                        kind: "site",
                        day: days.includes(today) ? today : days[0],
                      })
                    }
                  />
                </View>
              ) : null}
            </View>

            {future && siteTasks.length > 0 ? (
              <View
                testID="wp-future-banner"
                className="flex-row items-start gap-2 rounded-[12px] bg-paper-2 p-3"
              >
                <View className="pt-0.5">
                  <Icon name="info" size={16} color={tokens.muted} />
                </View>
                <Text className="min-w-0 flex-1 font-sans text-[13.5px] leading-[19px] text-ink">
                  {t("labor.weekPlan.task.futureBanner", { week: weekNumber })}
                </Text>
              </View>
            ) : null}

            {filtering && siteTasks.length > 0 ? (
              // What the summary's choices leave: how many tasks, which choices, the way back.
              <View
                testID="wp-filter-bar"
                accessibilityLiveRegion="polite"
                accessibilityLabel={`${t("labor.weekPlan.filter.title")}: ${t("labor.weekPlan.filter.count", { count: result.count })}`}
                className="flex-row flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[12px] border border-line-2 bg-paper-2 p-3"
              >
                <Text
                  testID="wp-filter-count"
                  className="font-sans-semibold text-[15px] leading-[21px] text-ink"
                >
                  {t("labor.weekPlan.filter.count", { count: result.count })}
                </Text>
                <View className="min-w-0 flex-1 flex-row flex-wrap gap-1.5">
                  {choices.map((choice) => (
                    <Stamp key={choice} tone="accent" label={choice} />
                  ))}
                </View>
                <OutlineAction
                  testID="wp-filter-clear"
                  compact
                  icon="x"
                  label={t("labor.weekPlan.filter.clear")}
                  onPress={clearFilter}
                />
              </View>
            ) : null}
            {filtering && siteTasks.length > 0 && result.count === 0 ? (
              <View
                testID="wp-filter-empty"
                className="items-center gap-1 rounded-[16px] border border-dashed border-line-strong p-5"
              >
                <Text className="text-center font-sans-medium text-[14.5px] leading-[20px] text-ink">
                  {t("labor.weekPlan.filter.empty")}
                </Text>
                <Text className="text-center font-sans text-[13px] leading-[18px] text-muted">
                  {t("labor.weekPlan.filter.emptyHint")}
                </Text>
              </View>
            ) : null}

            {siteTasks.length > 0 ? (
              result.shown.map((item) => (
                // A day is chosen in the summary: the tasks that are not on it step back.
                <View
                  key={item.id}
                  testID={`wp-task-slot-${item.id}`}
                  onLayout={(event) =>
                    onCardLayout(item.id, event.nativeEvent.layout.y)
                  }
                  style={{
                    opacity: result.dimmed.includes(item.id) ? 0.45 : 1,
                  }}
                >
                  <TaskCard item={item} hitDay={filter.day} />
                </View>
              ))
            ) : (
              <View
                testID="wp-empty"
                className="items-center gap-1 rounded-[16px] border border-dashed border-line-strong p-5"
              >
                <Text className="text-center font-sans-medium text-[14.5px] leading-[20px] text-ink">
                  {t("labor.weekPlan.task.empty")}
                </Text>
                {canEdit ? (
                  <Text className="text-center font-sans text-[13px] leading-[18px] text-muted">
                    {t("labor.weekPlan.task.emptyHint")}
                  </Text>
                ) : null}
              </View>
            )}
          </>
        )}
        {keyboard > 0 ? (
          <View testID="wp-keyboard-room" style={{ height: keyboard }} />
        ) : null}
      </View>

      <TaskSheet
        ref={sheet}
        target={form}
        days={days}
        roster={roster}
        workersById={workersById}
        groups={groups}
        onClose={closeForm}
        onDismiss={() => setForm(null)}
        onSubmit={submitForm}
        onDelete={askDelete}
      />
      <AddDayDialog
        question={addDayQuestion}
        onAnswer={(question, choice) => void answerAddDay(question, choice)}
        onCancel={() => setAddDayQuestion(null)}
      />
      <ConfirmDialog
        visible={pendingDelete !== null}
        title={t("labor.weekPlan.form.confirmDelete")}
        message={deleteMessage}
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
      <ConfirmDialog
        visible={pendingRemoveDay !== null}
        title={
          pendingRemoveDay
            ? t("labor.weekPlan.task.removeDayConfirmTitle", {
                day: dayLabel(pendingRemoveDay.day),
              })
            : ""
        }
        message={removeDayMessage}
        confirmLabel={t("labor.weekPlan.task.removeDayConfirm")}
        cancelLabel={t("common.cancel")}
        destructive
        focusCancel
        onCancel={() => setPendingRemoveDay(null)}
        onConfirm={() => {
          if (pendingRemoveDay)
            void removeDayNow(pendingRemoveDay.item, pendingRemoveDay.day);
          setPendingRemoveDay(null);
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
