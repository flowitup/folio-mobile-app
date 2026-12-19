import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { useAuth } from "@/auth/auth-context";
import { CHAT_FAB_RESERVE } from "@/components/shell/chat-fab";
import { useChatEnabled } from "@/features/chat/chat-api";
import { ProjectTopBar } from "@/components/shell/project-top-bar";
import { Segmented } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FontScaleRelayout } from "@/components/ui/font-scale-relayout";
import { showToast } from "@/components/ui/toast";
import { Icon } from "@/components/ui/icon";
import { MonthPicker } from "@/components/ui/month-picker";
import { EmptyState, ErrorState } from "@/components/ui/primitives";
import { Skeleton } from "@/components/ui/skeleton";
import { ScreenTitle } from "@/components/ui/typography";
import {
  useInvoices,
  useLaborPaymentsSummary,
} from "@/features/invoices/invoices-api";
import { AttendanceCalendar } from "@/features/labor/attendance-calendar";
import { AttendanceList } from "@/features/labor/attendance-list";
import {
  exportLabor,
  fetchConflicts,
  useActivities,
  useBulkLog,
  useCreateWorker,
  useDayDescriptions,
  useDecideAttendanceChange,
  useDeleteAttendance,
  useDeleteWorker,
  useLaborEntries,
  useLaborMonthClosures,
  useLaborSummary,
  useRejectAttendance,
  useUpdateAttendance,
  useValidateAttendance,
  useUpdateWorker,
  useWorkers,
} from "@/features/labor/labor-api";
import {
  LaborDayCard,
  LaborKpis,
  PaymentsPanel,
  WorkersPanel,
  dayCardTitle,
  rowDue,
} from "@/features/labor/labor-panels";
import type { PaymentRow } from "@/features/labor/labor-panels";
import {
  EditEntrySheet,
  LogDaySheet,
  RateChangesSheet,
  WorkerFormSheet,
  type SheetHandle,
  type WorkerFormHandle,
} from "@/features/labor/labor-sheets";
import {
  DayDetailsSheet,
  LaborExportSheet,
  PaymentSheet,
  WorkerActionsSheet,
} from "@/features/labor/labor-tab-sheets";
import type {
  BulkLogEntry,
  ConflictGroup,
  LaborEntry,
  Worker,
} from "@/features/labor/labor-types";
import { projectCan, useProject } from "@/features/projects/projects-api";
import { LaborOverview } from "@/features/labor/labor-overview";
import {
  LaborMonthClosureContext,
  MonthClosedBadge,
  useMonthClosureGuard,
} from "@/features/labor/month-closure";
import { PayMonth } from "@/features/labor/pay-month-sheet";
import {
  WEEK_PLAN_DOCK_RESERVE,
  WeekPlanDock,
} from "@/features/labor/week-plan/week-plan-dock";
import {
  WEEK_PLAN_BAR_STICKY,
  WeekPlanBar,
  weekPlanBarFrame,
} from "@/features/labor/week-plan/week-plan-bar";
import { WeekPlanTab } from "@/features/labor/week-plan/week-plan-tab";
import { WorkerProfileTab } from "@/features/labor/worker-profile-tab";
import { MemberLaborTab } from "@/features/labor/member-labor-tab";
import {
  useRestrictedMember,
  useWorkerMode,
} from "@/features/labor/use-worker-mode";
import { useSelectedProject } from "@/features/projects/selected-project";
import {
  currentMonth,
  formatDate,
  formatMonth,
  localeTag,
  toIsoDate,
} from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import { dayInMonth } from "@/lib/labor/attendance-day";
import { monthRange } from "@/lib/labor/month-range";
import { ApiError } from "@/lib/query/api-error";
import { frenchHolidayKeyForIso } from "@/lib/labor/french-holidays";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { useTokens, workerColor } from "@/theme/tokens";
import { workerRoleLabel } from "@/lib/labor/labor-role-label";
import { isInvalidLaborRoleError } from "@/lib/query/api-error-message";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

type Segment = "overview" | "calendar" | "weekPlan" | "workers" | "payments";
const SEGMENTS: Segment[] = [
  "overview",
  "calendar",
  "weekPlan",
  "workers",
  "payments",
];
/** Attendance segment view (web ViewToggle): month grid + day card, or the flat day list. */
type AttendanceView = "calendar" | "list";
const ATTENDANCE_VIEWS: AttendanceView[] = ["calendar", "list"];
/** Breathing room kept above the calendar when a day tap scrolls it to the top. */
const CALENDAR_SCROLL_MARGIN = 8;

/** Nhân công: month stepper, segmented Chấm công / Kế hoạch tuần / Nhân công / Thanh toán, calendar + day card, the weekly plan, worker and payment cards. */
function LaborTabContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const tokens = useTokens();
  const { user } = useAuth();
  const chatEnabled = useChatEnabled();
  const params = useLocalSearchParams<{
    segment?: string;
    focus?: string;
    /** A bell entry or push about one day (YYYY-MM-DD): the calendar opens on it. */
    day?: string;
    /**
     * With `day` (the overview's "today on site"): "1" also opens that day's log sheet, "edit"
     * brings the calendar and that day's card into view to correct what is logged.
     */
    log?: string;
  }>();
  const { projectId, project: selected } = useSelectedProject();
  const id = projectId;
  // Null until the user picks one: the default depends on permissions the project row loads.
  const [pickedSegment, setSegment] = useState<Segment | null>(null);
  const [attendanceView, setAttendanceView] =
    useState<AttendanceView>("calendar");
  const [month, setMonth] = useState(currentMonth());
  const range = useMemo(() => monthRange(month), [month]);
  const today = toIsoDate(new Date());
  // A day picked in another month must not survive the month stepper, or the day card would
  // show — and log — a day the calendar no longer displays. Derived, never reset in an effect.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const selectedDay = dayInMonth(pickedDay, month, today);
  const selectedHoliday = frenchHolidayKeyForIso(selectedDay);
  const scrollRef = useRef<ScrollView>(null);
  // Content offset of the calendar block, refreshed by its onLayout.
  const calendarTop = useRef(0);
  // Content offset of the weekly plan, so one of its days can be scrolled to.
  const weekPlanTop = useRef(0);

  // The day card sits under a six-row grid, below the fold on a phone: picking a day used to
  // change a card the user could not see. Bring the grid to the top so the card follows it.
  const selectDay = (iso: string) => {
    setPickedDay(iso);
    scrollRef.current?.scrollTo({
      y: Math.max(0, calendarTop.current - CALENDAR_SCROLL_MARGIN),
      animated: true,
    });
  };

  // "Trả ›" on the overview lands on the payments segment. It carries a changing `focus` nonce
  // so tapping it again re-applies the segment after the user moved away from it.
  useEffect(() => {
    if (params.segment && (SEGMENTS as string[]).includes(params.segment))
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSegment(params.segment as Segment);
  }, [params.segment, params.focus]);

  // Set by `log=1`; the sheet opens once the roster and the permission to log are known.
  const pendingLog = useRef(false);
  // Set by `log=edit`; the calendar scrolls to the top once it has been laid out (or right
  // away when it already was and does not lay out again).
  const pendingScroll = useRef(false);
  const scrollToCalendar = useCallback(() => {
    if (!pendingScroll.current) return;
    pendingScroll.current = false;
    scrollRef.current?.scrollTo({
      y: Math.max(0, calendarTop.current - CALENDAR_SCROLL_MARGIN),
      animated: true,
    });
  }, []);
  // Applied once, then dropped from the route, so tapping the same entry again re-applies it.
  useEffect(() => {
    if (!params.day || !/^\d{4}-\d{2}-\d{2}$/.test(params.day)) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setMonth(params.day.slice(0, 7));
    setPickedDay(params.day);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (params.log === "1") pendingLog.current = true;
    if (params.log === "edit") {
      pendingScroll.current = true;
      setTimeout(() => {
        if (calendarTop.current > 0) scrollToCalendar();
      }, 50);
    }
    router.setParams({ day: undefined, log: undefined });
  }, [params.day, params.log, router, scrollToCalendar]);

  const project = useProject(id);
  // Inactive workers included: their unpaid days stay payable and the roster can
  // reactivate them. Logging pickers keep filtering on is_active.
  const workers = useWorkers(id, true, true);
  const entries = useLaborEntries(id, range.from, range.to);
  const activities = useActivities(id);
  const dayDescriptions = useDayDescriptions(id);
  const summary = useLaborSummary(id, range.from, range.to);
  const laborPayments = useLaborPaymentsSummary(id);
  const laborInvoices = useInvoices(id, { type: "labor" });
  useRefetchOnFocus(entries.refetch);
  useRefetchOnFocus(summary.refetch);
  const pullToRefresh = usePullToRefresh([
    refreshKeys.projects,
    refreshKeys.laborRoles,
  ]);

  const createWorker = useCreateWorker(id);
  const updateWorker = useUpdateWorker(id);
  const deleteWorker = useDeleteWorker(id);
  const bulkLog = useBulkLog(id);
  const updateEntry = useUpdateAttendance(id);
  const deleteEntry = useDeleteAttendance(id);
  const validateEntry = useValidateAttendance();
  const rejectEntry = useRejectAttendance();
  const decideChange = useDecideAttendanceChange();
  const [rejectingEntry, setRejectingEntry] = useState<LaborEntry | null>(null);

  const [editingWorker, setEditingWorker] = useState<Worker | undefined>(
    undefined,
  );
  const [actionWorker, setActionWorker] = useState<Worker | null>(null);
  const [rateWorker, setRateWorker] = useState<Worker | null>(null);
  const [deletingWorker, setDeletingWorker] = useState<Worker | null>(null);
  const [editingEntry, setEditingEntry] = useState<LaborEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<LaborEntry | null>(null);
  const [conflicts, setConflicts] = useState<ConflictGroup[] | null>(null);
  const [pendingBulk, setPendingBulk] = useState<BulkLogEntry[] | null>(null);
  const [paymentRow, setPaymentRow] = useState<PaymentRow | null>(null);

  const workerForm = useRef<WorkerFormHandle>(null);
  const rateSheet = useRef<SheetHandle>(null);
  const logDaySheet = useRef<SheetHandle>(null);
  const entrySheet = useRef<SheetHandle>(null);
  const actionsSheet = useRef<BottomSheetModal>(null);
  const detailsSheet = useRef<BottomSheetModal>(null);
  const paymentSheet = useRef<BottomSheetModal>(null);
  const exportSheet = useRef<BottomSheetModal>(null);

  const coloredWorkers = useMemo(
    () =>
      (workers.data ?? []).map((worker, index) => ({
        worker,
        color: workerColor(tokens, worker.role_color, index),
      })),
    [workers.data, tokens],
  );
  const colorById = useMemo(
    () =>
      new Map(coloredWorkers.map(({ worker, color }) => [worker.id, color])),
    [coloredWorkers],
  );
  const colorOf = (workerId: string) =>
    colorById.get(workerId) ?? tokens.muted2;
  const roleOf = (workerId: string) => {
    const worker = workers.data?.find((w) => w.id === workerId);
    return worker ? workerRoleLabel(worker, t) : null;
  };

  const dayEntries = useMemo(
    () => (entries.data ?? []).filter((e) => e.date === selectedDay),
    [entries.data, selectedDay],
  );
  const lastDayEntries = useMemo(() => {
    const previous = (entries.data ?? [])
      .filter((e) => e.date < selectedDay)
      .map((e) => e.date)
      .sort()
      .pop();
    return previous
      ? (entries.data ?? []).filter((e) => e.date === previous)
      : [];
  }, [entries.data, selectedDay]);

  const paidByWorker = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const bucket = laborPayments.data?.months.find(
      (b) => b.year === y && b.month === m,
    );
    return new Map((bucket?.workers ?? []).map((w) => [w.worker_id, w.paid]));
  }, [laborPayments.data, month]);
  const daysByWorker = useMemo(
    () =>
      new Map(
        (summary.data?.rows ?? []).map((row) => [
          row.worker_id,
          row.days_worked,
        ]),
      ),
    [summary.data],
  );
  const paymentRows = useMemo<PaymentRow[]>(
    () =>
      (summary.data?.rows ?? []).flatMap((row) => {
        const entry = coloredWorkers.find((w) => w.worker.id === row.worker_id);
        return entry
          ? [
              {
                worker: entry.worker,
                color: entry.color,
                owed: row.total_cost,
                paid: paidByWorker.get(row.worker_id) ?? 0,
              },
            ]
          : [];
      }),
    [summary.data, coloredWorkers, paidByWorker],
  );
  const unpaid = paymentRows.reduce((sum, row) => sum + rowDue(row), 0);
  const unassignedLabor = useMemo(
    () => (laborInvoices.data?.invoices ?? []).filter((inv) => !inv.worker_id),
    [laborInvoices.data],
  );
  const activeCount = (workers.data ?? []).filter((w) => w.is_active).length;
  const canManageInvoices = projectCan(
    project.data,
    "project:manage_invoices",
    user?.permissions,
  );
  // An unlinked member reaches this tab in the normal shell; every write here needs manage_labor.
  const canManageLabor = projectCan(
    project.data,
    "project:manage_labor",
    user?.permissions,
  );
  const canViewPay = projectCan(
    project.data,
    "project:view_pay",
    user?.permissions,
  );
  // J2-006: the Chấm công figures are facts only once their reads are in. "Chưa trả" also
  // needs the workers and the payments (a payment not read yet would count as unpaid).
  const kpiReads = canViewPay ? [summary, workers, laborPayments] : [summary];
  const kpisFailed = kpiReads.some((q) => q.isError && q.data === undefined);
  const kpisLoading = !kpisFailed && kpiReads.some((q) => q.data === undefined);
  const retryKpis = () => kpiReads.forEach((q) => void q.refetch());
  // Same rule as the backend's labor scope: without manage_labor or view_pay a member may
  // export only the worker linked to their account, never the whole project.
  const fullLaborView = canManageLabor || canViewPay;
  // The Summary is the project's labor cost: the web shows it first, to whoever sees pay.
  const segments = fullLaborView
    ? SEGMENTS
    : SEGMENTS.filter((value) => value !== "overview");
  const segment: Segment =
    pickedSegment && segments.includes(pickedSegment)
      ? pickedSegment
      : segments[0];
  const canExport = fullLaborView || (workers.data ?? []).length > 0;
  const workersLoaded = workers.data !== undefined;
  // Closed months ("Chốt tháng", QĐ-10): readable by whoever sees the whole project's labor.
  // Every save below into a closed month asks "Tháng X đã chốt. Vẫn lưu?" first.
  const closuresQuery = useLaborMonthClosures(id, fullLaborView);
  const closures = useMemo(
    () => (fullLaborView ? (closuresQuery.data ?? []) : []),
    [fullLaborView, closuresQuery.data],
  );
  useRefetchOnFocus(closuresQuery.refetch);
  const closureGuard = useMonthClosureGuard(closures);
  const { confirmWrite } = closureGuard.api;

  // `log=1`: present the log sheet for the day just selected. Deferred a tick so the sheet
  // renders with that day (its `date` prop) before it opens, as the other sheets do.
  useEffect(() => {
    if (!pendingLog.current || !canManageLabor || !workersLoaded) return;
    pendingLog.current = false;
    setTimeout(() => logDaySheet.current?.open(), 0);
  }, [canManageLabor, workersLoaded, params.log]);

  async function submitBulk(bulkEntries: BulkLogEntry[], acknowledge = false) {
    // Asked once: the conflict confirmation re-enters with `acknowledge`.
    if (!acknowledge && !(await confirmWrite([selectedDay]))) return;
    if (!acknowledge) {
      const personIds = bulkEntries
        .map((e) => workers.data?.find((w) => w.id === e.worker_id)?.person_id)
        .filter((p): p is string => Boolean(p));
      if (personIds.length > 0) {
        const found = await fetchConflicts(id, selectedDay, personIds).catch(
          () => ({ conflicts: [] }),
        );
        if (found.conflicts.length > 0) {
          setConflicts(found.conflicts);
          setPendingBulk(bulkEntries);
          return;
        }
      }
    }
    bulkLog.mutate(
      {
        date: selectedDay,
        entries: bulkEntries,
        acknowledge_conflicts: acknowledge,
      },
      {
        onSuccess: () => {
          logDaySheet.current?.close();
          setConflicts(null);
          setPendingBulk(null);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) {
            setConflicts([]);
            setPendingBulk(bulkEntries);
            return true;
          }
        },
      },
    );
  }

  if (!selected)
    return (
      <View className="flex-1 bg-paper">
        <ProjectTopBar />
        <EmptyState message={t("dashboard.noProjects")} />
      </View>
    );

  return (
    <LaborMonthClosureContext.Provider value={closureGuard.api}>
      <View className="flex-1 bg-paper">
        <ProjectTopBar />
        <ScrollView
          refreshControl={pullToRefresh}
          ref={scrollRef}
          testID="labor-scroll"
          className="flex-1"
          contentContainerClassName="px-4 pt-3.5"
          // The weekly plan's week bar (the week, its summary, the day strip) stays on screen
          // while its cards scroll: it is the third child, after the title and the segments.
          stickyHeaderIndices={
            segment === "weekPlan" ? WEEK_PLAN_BAR_STICKY : undefined
          }
          // The chat button floats over this tab, and the last row — the export button —
          // is tall enough to reach under it, where it cannot be tapped.
          contentContainerStyle={{
            gap: 16,
            // The weekly plan's "Việc của tôi" chip floats over the bottom of the list too.
            paddingBottom: Math.max(
              chatEnabled ? CHAT_FAB_RESERVE : 24,
              segment === "weekPlan" ? WEEK_PLAN_DOCK_RESERVE : 0,
            ),
          }}
        >
          {/* J2-004: the month arrows are touch-size, so the pill shares the title's row and the
              header line has the full width below; when both no longer fit (font 150 %), the
              pill goes under the title, still at the right, instead of off the screen. */}
          <View>
            <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <ScreenTitle testID="labor-title">{t("tabs.labor")}</ScreenTitle>
              {/* The Summary has its own period (all history, a year, a month); the weekly
                  plan moves by week, with its own arrows. */}
              {segment !== "overview" && segment !== "weekPlan" ? (
                <View className="ml-auto" testID="labor-month-slot">
                  <MonthPicker
                    testID="labor-month"
                    value={month}
                    onChange={setMonth}
                    compact
                  />
                </View>
              ) : null}
            </View>
            {/* J2-006: no "0 thợ" while the workers load; nothing if their read failed. The
                weekly plan has no month: the line would only push its cards down. */}
            {segment === "weekPlan" ? null : workers.data !== undefined ? (
              <Text className="mt-1 font-sans text-[12.5px] text-muted">
                {t("labor.headerSub", {
                  count: activeCount,
                  month: formatMonth(month),
                })}
              </Text>
            ) : workers.isError ? null : (
              <Skeleton
                testID="labor-header-sub-loading"
                width={190}
                height={14}
                style={{ marginTop: 6 }}
              />
            )}
          </View>
          {/* Five segments do not fit 390 pt: one line that scrolls (faded edge), never two. */}
          <Segmented<Segment>
            testID="labor-tab"
            overflow="scroll"
            value={segment}
            onChange={setSegment}
            options={segments.map((value) => ({
              value,
              label: t(`labor.segments.${value}`),
            }))}
          />
          {segment === "weekPlan" ? (
            // Pinned (stickyHeaderIndices above): the plan fills it, see `week-plan-bar`.
            <View
              key="week-bar"
              testID="labor-week-bar"
              style={weekPlanBarFrame(tokens)}
              onLayout={(event) => {
                weekPlanTop.current = event.nativeEvent.layout.y;
              }}
            >
              <WeekPlanBar />
            </View>
          ) : null}

          {segment === "overview" ? (
            <>
              <LaborOverview
                projectId={id}
                workers={workers.data ?? []}
                payments={laborPayments.data}
                canManage={canManageLabor}
                colorOf={colorOf}
                roleOf={roleOf}
                onOpenUnassigned={() => setSegment("payments")}
              />
              {canExport ? (
                <Pressable
                  testID="labor-overview-export"
                  accessibilityRole="button"
                  onPress={() => exportSheet.current?.present()}
                  className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl border border-line-2 px-3 py-2 active:opacity-70"
                >
                  <Icon name="download" size={15} color={tokens.ink} />
                  <Text className="shrink text-center font-sans-medium text-[13px] text-ink">
                    {t("expenses.export")}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : null}

          {segment === "calendar" ? (
            <>
              {kpisFailed ? (
                <ErrorState
                  message={t("common.loadError")}
                  retryLabel={t("common.retry")}
                  onRetry={retryKpis}
                />
              ) : (
                <LaborKpis
                  loading={kpisLoading}
                  days={summary.data?.total_days ?? 0}
                  cost={summary.data?.total_cost ?? 0}
                  unpaid={unpaid}
                  month={month}
                  showPay={canViewPay}
                />
              )}
              <MonthClosedBadge month={month} />
              <Segmented<AttendanceView>
                testID="attendance-view"
                size="sm"
                value={attendanceView}
                onChange={setAttendanceView}
                options={ATTENDANCE_VIEWS.map((value) => ({
                  value,
                  label: t(`labor.view.${value}`),
                }))}
              />
              {entries.isPending ? (
                <ActivityIndicator className="my-6" color={tokens.ink} />
              ) : attendanceView === "list" ? (
                <AttendanceList
                  entries={entries.data ?? []}
                  colorOf={colorOf}
                  roleOf={roleOf}
                  // Editing an entry needs project:manage_labor, as on the day card.
                  onEntry={
                    canManageLabor
                      ? (entry) => {
                          setEditingEntry(entry);
                          setTimeout(() => entrySheet.current?.open(), 0);
                        }
                      : undefined
                  }
                />
              ) : (
                <View
                  testID="attendance-calendar-block"
                  onLayout={(event) => {
                    calendarTop.current = event.nativeEvent.layout.y;
                    scrollToCalendar();
                  }}
                >
                  <AttendanceCalendar
                    month={month}
                    entries={entries.data ?? []}
                    colorOf={colorOf}
                    selected={selectedDay}
                    onSelectDay={selectDay}
                  />
                </View>
              )}
              <LaborDayCard
                canManage={canManageLabor}
                title={dayCardTitle(selectedDay, localeTag())}
                subtitle={
                  selectedHoliday
                    ? `${t(`labor.holidays.${selectedHoliday}`)} · ${t("labor.holidays.publicHoliday")}`
                    : null
                }
                entries={dayEntries}
                colorOf={colorOf}
                roleOf={roleOf}
                onEntry={(entry) => {
                  setEditingEntry(entry);
                  setTimeout(() => entrySheet.current?.open(), 0);
                }}
                onLog={() => logDaySheet.current?.open()}
                onDetails={() => detailsSheet.current?.present()}
              />
              {canExport ? (
                <Pressable
                  testID="labor-export"
                  accessibilityRole="button"
                  onPress={() => exportSheet.current?.present()}
                  className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl border border-line-2 px-3 py-2 active:opacity-70"
                >
                  <Icon name="download" size={15} color={tokens.ink} />
                  <Text className="shrink text-center font-sans-medium text-[13px] text-ink">
                    {t("expenses.export")}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : null}

          {segment === "weekPlan" ? (
            <View testID="labor-week-plan">
              <WeekPlanTab
                projectId={id}
                // Writing the plan needs project:manage_labor; everyone else reads it.
                canEdit={canManageLabor}
                fullView={fullLaborView}
                workers={workers.data ?? []}
                colorOf={colorOf}
                roleOf={roleOf}
                barHosted
                onScrollTo={(y) =>
                  scrollRef.current?.scrollTo({
                    y: Math.max(0, weekPlanTop.current + y),
                    animated: true,
                  })
                }
              />
            </View>
          ) : null}

          {segment === "workers" ? (
            <WorkersPanel
              canManage={canManageLabor}
              workers={coloredWorkers}
              daysOf={(workerId) => daysByWorker.get(workerId) ?? 0}
              onWorker={(worker) => {
                setActionWorker(worker);
                actionsSheet.current?.present();
              }}
              onAdd={() => {
                setEditingWorker(undefined);
                workerForm.current?.open();
              }}
            />
          ) : null}

          {segment === "payments" ? (
            <>
              {summary.isPending ? (
                <ActivityIndicator className="my-6" color={tokens.ink} />
              ) : null}
              {/* "Trả cả tháng 11" for the month viewed (C2, po.md §2.1; S3-MOB-7). */}
              <PayMonth projectId={id} month={month} />
              <PaymentsPanel
                rows={paymentRows}
                canRecord={canManageInvoices}
                onRow={(row) => {
                  setPaymentRow(row);
                  paymentSheet.current?.present();
                }}
                onRecord={() => {
                  setPaymentRow(
                    paymentRows.find((row) => rowDue(row) > 0) ??
                      paymentRows[0] ??
                      null,
                  );
                  paymentSheet.current?.present();
                }}
              />
              {unassignedLabor.length > 0 ? (
                <View className="gap-2">
                  <Text className="font-sans-medium text-[11px] uppercase tracking-[1.1px] text-muted">
                    {t("labor.payments.unassigned")}
                  </Text>
                  {unassignedLabor.map((invoice) => (
                    <Pressable
                      key={invoice.id}
                      testID={`unassigned-invoice-${invoice.id}`}
                      accessibilityRole="button"
                      onPress={() =>
                        router.push(`/projects/${id}/invoices/${invoice.id}`)
                      }
                      className="flex-row items-center justify-between rounded-[14px] border border-line bg-card px-3.5 py-3 active:opacity-70"
                    >
                      <View className="min-w-0 flex-1">
                        <Text
                          className="font-sans-medium text-[14px] text-ink"
                          numberOfLines={1}
                        >
                          {invoice.recipient_name}
                        </Text>
                        <Text className="font-sans text-[11.5px] text-muted">
                          {invoice.invoice_number}
                        </Text>
                      </View>
                      <Text className="font-mono text-[14px] text-ink">
                        {formatMoney(invoice.total_amount)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
        {segment === "weekPlan" ? <WeekPlanDock /> : null}

        <LogDaySheet
          ref={logDaySheet}
          projectId={id}
          date={selectedDay}
          workers={workers.data ?? []}
          loggedWorkerIds={new Set(dayEntries.map((e) => e.worker_id))}
          lastDayEntries={lastDayEntries}
          submitting={bulkLog.isPending}
          onSubmit={(bulkEntries) => void submitBulk(bulkEntries)}
        />
        <EditEntrySheet
          ref={entrySheet}
          entry={editingEntry}
          submitting={updateEntry.isPending}
          onSubmit={async (values) => {
            if (!editingEntry || !(await confirmWrite([editingEntry.date])))
              return;
            updateEntry.mutate(
              { entryId: editingEntry.id, ...values },
              { onSuccess: () => entrySheet.current?.close() },
            );
          }}
          onDelete={async () => {
            if (editingEntry && (await confirmWrite([editingEntry.date])))
              setDeletingEntry(editingEntry);
          }}
          deciding={validateEntry.isPending || decideChange.isPending}
          onDecide={async (approve) => {
            if (!editingEntry) return;
            // Refusing a worker's change request leaves the day as it was: nothing to ask.
            const changesDay = approve || editingEntry.status === "pending";
            if (changesDay && !(await confirmWrite([editingEntry.date])))
              return;
            if (!approve) return setRejectingEntry(editingEntry);
            const done = (key: string) => () => {
              entrySheet.current?.close();
              showToast(t(key), "success");
            };
            const ids = { projectId: id, entryId: editingEntry.id };
            if (editingEntry.status === "pending")
              validateEntry.mutate(ids, {
                onSuccess: done("notifications.attendance.validatedToast"),
              });
            else
              decideChange.mutate(
                { ...ids, approve: true },
                {
                  onSuccess: done(
                    "notifications.attendance.validatedChangeToast",
                  ),
                },
              );
          }}
        />
        <ConfirmDialog
          visible={rejectingEntry !== null}
          title={t("notifications.attendance.reject")}
          message={
            rejectingEntry
              ? t(
                  rejectingEntry.status === "pending"
                    ? "notifications.attendance.rejectConfirm"
                    : "notifications.attendance.rejectChangeConfirm",
                  {
                    worker: rejectingEntry.worker_name,
                    date: formatDate(rejectingEntry.date),
                  },
                )
              : undefined
          }
          confirmLabel={t("notifications.attendance.reject")}
          cancelLabel={t("common.cancel")}
          destructive
          loading={rejectEntry.isPending || decideChange.isPending}
          onCancel={() => setRejectingEntry(null)}
          onConfirm={() => {
            if (!rejectingEntry) return;
            const ids = { projectId: id, entryId: rejectingEntry.id };
            const settle = {
              onSuccess: () => {
                entrySheet.current?.close();
                showToast(
                  t(
                    rejectingEntry.status === "pending"
                      ? "notifications.attendance.rejectedToast"
                      : "notifications.attendance.rejectedChangeToast",
                  ),
                  "success",
                );
              },
              onSettled: () => setRejectingEntry(null),
            };
            if (rejectingEntry.status === "pending")
              rejectEntry.mutate(ids, settle);
            else decideChange.mutate({ ...ids, approve: false }, settle);
          }}
        />
        <DayDetailsSheet
          ref={detailsSheet}
          projectId={id}
          readOnly={!canManageLabor}
          date={selectedDay}
          entries={dayEntries}
          activities={(activities.data ?? []).filter(
            (a) => a.date === selectedDay,
          )}
          description={
            dayDescriptions.data?.find((d) => d.date === selectedDay)
              ?.description ?? ""
          }
        />
        <WorkerFormSheet
          ref={workerForm}
          projectId={id}
          companyId={project.data?.company_id ?? null}
          worker={editingWorker}
          submitting={createWorker.isPending || updateWorker.isPending}
          onSubmit={(values) =>
            editingWorker
              ? updateWorker.mutate(
                  { workerId: editingWorker.id, ...values },
                  {
                    onSuccess: () => workerForm.current?.close(),
                    onError: (error) => {
                      if (isInvalidLaborRoleError(error))
                        workerForm.current?.rejectRole();
                    },
                  },
                )
              : createWorker.mutate(
                  values as Parameters<typeof createWorker.mutate>[0],
                  {
                    onSuccess: () => workerForm.current?.close(),
                    onError: (error) => {
                      if (isInvalidLaborRoleError(error))
                        workerForm.current?.rejectRole();
                    },
                  },
                )
          }
        />
        <WorkerActionsSheet
          ref={actionsSheet}
          worker={actionWorker}
          onEdit={(worker) => {
            setEditingWorker(worker);
            setTimeout(() => workerForm.current?.open(), 0);
          }}
          onRates={(worker) => {
            setRateWorker(worker);
            setTimeout(() => rateSheet.current?.open(), 0);
          }}
          onDelete={(worker) => setDeletingWorker(worker)}
          onReactivate={(worker) =>
            updateWorker.mutate({ workerId: worker.id, is_active: true })
          }
        />
        <RateChangesSheet ref={rateSheet} projectId={id} worker={rateWorker} />
        <PaymentSheet
          ref={paymentSheet}
          projectId={id}
          companyId={project.data?.company_id ?? null}
          month={month}
          rows={paymentRows}
          initial={paymentRow}
        />
        <LaborExportSheet
          ref={exportSheet}
          projectId={id}
          workers={workers.data ?? []}
          allowAllWorkers={fullLaborView}
          onExport={exportLabor}
        />

        <ConfirmDialog
          visible={deletingEntry !== null}
          title={t("labor.entry.deleteConfirm")}
          message={
            deletingEntry
              ? `${deletingEntry.worker_name} · ${formatDate(deletingEntry.date)}`
              : undefined
          }
          confirmLabel={t("common.delete")}
          cancelLabel={t("common.cancel")}
          destructive
          loading={deleteEntry.isPending}
          onCancel={() => setDeletingEntry(null)}
          onConfirm={() =>
            deletingEntry &&
            deleteEntry.mutate(
              { entryId: deletingEntry.id },
              {
                onSuccess: () => entrySheet.current?.close(),
                onSettled: () => setDeletingEntry(null),
              },
            )
          }
        />
        <ConfirmDialog
          visible={deletingWorker !== null}
          title={t("labor.workers.deleteConfirm", {
            name: deletingWorker?.name ?? "",
          })}
          message={t("labor.workers.deactivateCompanyHint")}
          confirmLabel={t("labor.workers.deactivate")}
          cancelLabel={t("common.cancel")}
          destructive
          loading={deleteWorker.isPending}
          onCancel={() => setDeletingWorker(null)}
          onConfirm={() =>
            deletingWorker &&
            deleteWorker.mutate(
              { workerId: deletingWorker.id },
              { onSettled: () => setDeletingWorker(null) },
            )
          }
        />
        <ConfirmDialog
          visible={conflicts !== null}
          title={t("labor.log.conflictTitle")}
          message={
            (conflicts ?? [])
              .map(
                (group) =>
                  `${group.person_name}: ${group.entries.map((e) => `${e.project_name} (${e.shift_type ? t(`labor.shift.${e.shift_type}`) : `+${e.supplement_hours} h`})`).join(", ")}`,
              )
              .join("\n") || t("labor.log.conflictGeneric")
          }
          confirmLabel={t("labor.log.conflictConfirm")}
          cancelLabel={t("common.cancel")}
          loading={bulkLog.isPending}
          onCancel={() => {
            setConflicts(null);
            setPendingBulk(null);
          }}
          onConfirm={() => pendingBulk && void submitBulk(pendingBulk, true)}
        />
        {closureGuard.dialog}
      </View>
    </LaborMonthClosureContext.Provider>
  );
}

/** Worker mode (no project:manage_labor): this tab becomes the worker's own profile (rate + history). */
/** S4-H-4: mounted again when the phone's text size changes (see FontScaleRelayout). */
export default function LaborTab() {
  return (
    <FontScaleRelayout>
      <LaborTabRoute />
    </FontScaleRelayout>
  );
}

function LaborTabRoute() {
  const { workerMode } = useWorkerMode();
  const restricted = useRestrictedMember();
  if (workerMode) return <WorkerProfileTab />;
  // An unlinked member without labor or pay access gets empty lists from every labor endpoint
  // but the weekly plan (project:read): they read the plan, the other segments stay reserved.
  if (restricted) return <MemberLaborTab />;
  return <LaborTabContent />;
}
