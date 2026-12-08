import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { useAuthConfig } from "@/auth/auth-config";
import { useAuth } from "@/auth/auth-context";
import { can } from "@/auth/permissions";
import { useChatFabReserve } from "@/components/shell/chat-fab";
import { ProjectTopBar } from "@/components/shell/project-top-bar";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/month-picker";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
} from "@/components/ui/primitives";
import { showToast } from "@/components/ui/toast";
import { ScreenTitle } from "@/components/ui/typography";
import { AttendanceCalendar } from "@/features/labor/attendance-calendar";
import { DayRoster } from "@/features/labor/day-roster";
import {
  useEditOwnAttendance,
  useLaborEntries,
  useLaborSummary,
  useSelfLogAttendance,
  useWorkers,
} from "@/features/labor/labor-api";
import type { LaborEntry, ShiftType } from "@/features/labor/labor-types";
import { useRoster } from "@/features/labor/roster-api";
import { useSelectedProject } from "@/features/projects/selected-project";
import {
  currentMonth,
  formatDate,
  formatMonth,
  toIsoDate,
} from "@/lib/format/date";
import { formatMoney, formatNumber } from "@/lib/format/money";
import {
  SELF_ATTENDANCE_MAX_BACKDATE_DAYS,
  canSelfLogDay,
  dayInMonth,
} from "@/lib/labor/attendance-day";
import { monthRange } from "@/lib/labor/month-range";
import { classifyOwnEdit } from "@/lib/labor/own-attendance-edit";
import { parseSupplementHours } from "@/lib/labor/supplement-hours";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { useTokens } from "@/theme/tokens";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

const SHIFTS: ShiftType[] = ["full", "half", "overtime"];

/**
 * Worker mode · Chấm công: the signed-in worker's own attendance on the selected project.
 * The backend already narrows every list to the worker linked to this account; this screen
 * adds a one-tap "log this day" card (pending until a manager validates), the month calendar,
 * the day list with pending / validated badges and three KPIs (days, earned, pending).
 */
export function WorkerAttendanceTab() {
  const { t } = useTranslation();
  const bottomPadding = useChatFabReserve();
  const tokens = useTokens();
  const { user } = useAuth();
  const {
    projectId,
    project,
    isPending: projectPending,
  } = useSelectedProject();
  const [month, setMonth] = useState(currentMonth());
  const range = useMemo(() => monthRange(month), [month]);
  const today = toIsoDate(new Date());
  // Derived, never reset in an effect: a day picked in another month must not survive the
  // month stepper, or the log card would offer to log a day the calendar no longer shows.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const selectedDay = dayInMonth(pickedDay, month, today);
  const [shift, setShift] = useState<ShiftType>("full");

  const workers = useWorkers(projectId);
  const entries = useLaborEntries(projectId, range.from, range.to);
  const summary = useLaborSummary(projectId, range.from, range.to);
  // B8 (po.md; PO 15:29Z, po-check-wave5 Q2): the crew block is today's crew, the people
  // logged today on this site. On another day the server answers only the worker's own line,
  // so the block is not drawn there (the day card shows the worker's own day): today's roster
  // is the only one read.
  const roster = useRoster(projectId, today);
  // `project:view_pay` gates seeing anyone else's rate/cost (D3) — the roster endpoint itself
  // never returns it, so pay comes from a single-day labor-summary call, fetched only when the
  // caller actually holds the permission (never issued otherwise).
  const canViewPay = can(user, "project:view_pay", project?.my_permissions);
  const dayPaySummary = useLaborSummary(
    canViewPay ? projectId : "",
    today,
    today,
  );
  const payByWorkerId = useMemo(() => {
    if (!canViewPay || !dayPaySummary.data) return undefined;
    return Object.fromEntries(
      dayPaySummary.data.rows.map((row) => [row.worker_id, row.total_cost]),
    );
  }, [canViewPay, dayPaySummary.data]);
  const selfLog = useSelfLogAttendance(projectId);
  const editOwn = useEditOwnAttendance(projectId);
  // Inline "edit this day" form, open for one entry only: once another day is selected (list row,
  // calendar, month stepper) it is closed, so a draft can never be sent for another day.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editShift, setEditShift] = useState<ShiftType>("full");
  const [editHours, setEditHours] = useState("0");
  const [editNote, setEditNote] = useState("");
  const editHoursInvalid = parseSupplementHours(editHours) === null;
  useRefetchOnFocus(entries.refetch);
  useRefetchOnFocus(summary.refetch);
  // A manager's validation lands on the roster too (pending → present) and, for a caller with
  // view_pay, on the day's cost next to it; refresh both with the rest.
  useRefetchOnFocus(roster.refetch);
  useRefetchOnFocus(dayPaySummary.refetch);
  const pullToRefresh = usePullToRefresh([refreshKeys.projects]);

  // Only the worker linked to this account — never a first-row fallback, which would show
  // (and log against) a colleague's row for a member the backend answers with every worker.
  const myWorker = user?.id
    ? (workers.data ?? []).find((w) => w.user_id === user.id)
    : undefined;
  const monthEntries = useMemo(
    () => [...(entries.data ?? [])].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [entries.data],
  );
  const pendingCount = monthEntries.filter(
    (e) => e.status === "pending",
  ).length;
  const selectedEntry = monthEntries.find((e) => e.date === selectedDay);
  const editing = editingId !== null && editingId === selectedEntry?.id;
  const scrollRef = useRef<ScrollView>(null);
  // The backend refuses anything older than today − SELF_ATTENDANCE_MAX_BACKDATE_DAYS.
  const authConfig = useAuthConfig();
  // The deployment publishes the window on /auth/config; the constant is the fallback.
  const backdateDays =
    authConfig.data?.self_attendance_max_backdate_days ??
    SELF_ATTENDANCE_MAX_BACKDATE_DAYS;
  const dayInSelfLogWindow = canSelfLogDay(selectedDay, today, backdateDays);
  const canLogSelected = dayInSelfLogWindow && !selectedEntry;
  const colorOf = () => tokens.positive;

  function selectDay(iso: string) {
    setPickedDay(iso);
    setEditingId(null);
    // The day card is the first block: from the calendar or the month list it is off-screen,
    // so a tap seemed to do nothing. Bring it into view.
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  /** Stepping the month re-derives the selected day, so an open edit form no longer matches it. */
  function selectMonth(next: string) {
    setMonth(next);
    setEditingId(null);
  }

  function startEdit(entry: LaborEntry) {
    setEditShift(entry.proposed_shift_type ?? entry.shift_type ?? "full");
    setEditHours(
      String(entry.proposed_supplement_hours ?? entry.supplement_hours ?? 0),
    );
    setEditNote(entry.proposed_note ?? entry.note ?? "");
    setEditingId(entry.id);
  }

  function submitEdit(entry: LaborEntry) {
    const hours = parseSupplementHours(editHours);
    // Blocked in the form; a typed "1,5" or "14" is never sent as another value.
    if (hours === null) return;
    const proposal = {
      shift_type: editShift,
      supplement_hours: hours,
      note: editNote.trim() || null,
    };
    // Refuse a request identical to the validated day or to the one already waiting.
    const verdict = classifyOwnEdit(entry, proposal);
    if (verdict !== "ok") {
      showToast(
        t(
          verdict === "unchanged"
            ? "worker.editUnchanged"
            : "worker.editDuplicate",
        ),
        "info",
      );
      return;
    }
    editOwn.mutate(
      { entryId: entry.id, ...proposal },
      { onSuccess: () => setEditingId(null) },
    );
  }

  if (!projectPending && !project)
    return (
      <View className="flex-1 bg-paper">
        <ProjectTopBar />
        <EmptyState message={t("dashboard.noProjects")} />
      </View>
    );

  return (
    <View className="flex-1 bg-paper">
      <ProjectTopBar />
      <ScrollView
        refreshControl={pullToRefresh}
        ref={scrollRef}
        className="flex-1"
        contentContainerClassName="px-4 pt-3.5"
        // The last row must clear the floating chat button.
        contentContainerStyle={{ gap: 16, paddingBottom: bottomPadding }}
      >
        {/* The month pill moves under the title when both do not fit one line (Vietnamese
            at 360 dp), instead of squeezing the title onto two lines and cutting the month. */}
        <View
          testID="worker-attendance-header"
          className="flex-row flex-wrap items-end justify-between gap-x-3 gap-y-2.5"
        >
          <View className="max-w-full">
            <ScreenTitle testID="worker-attendance-title">
              {t("worker.attendanceTitle")}
            </ScreenTitle>
            <Text
              className="mt-1 font-sans text-[12.5px] text-muted"
              numberOfLines={1}
            >
              {myWorker?.name
                ? `${myWorker.name} · ${formatMonth(month)}`
                : formatMonth(month)}
            </Text>
          </View>
          <MonthPicker
            testID="worker-month"
            value={month}
            onChange={selectMonth}
            compact
          />
        </View>

        {workers.isError ? (
          <ErrorState
            message={t("common.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => void workers.refetch()}
          />
        ) : null}
        {workers.isSuccess && !myWorker ? (
          <Card radius={14} testID="worker-not-linked">
            <Text className="font-sans text-[13px] text-muted">
              {t("worker.notLinked")}
            </Text>
          </Card>
        ) : null}

        {myWorker ? (
          <Card radius={14} elevated testID="worker-log-card">
            <Text className="font-sans-semibold text-[15px] text-ink">
              {selectedDay === today
                ? t("worker.logToday")
                : t("worker.logDay", { date: formatDate(selectedDay) })}
            </Text>
            {selectedEntry ? (
              <>
                <View className="mt-2 flex-row flex-wrap items-center gap-2">
                  <Badge
                    testID="worker-selected-status"
                    label={t(
                      `worker.status.${selectedEntry.status ?? "validated"}`,
                    )}
                    tone={
                      selectedEntry.status === "pending" ? "warning" : "success"
                    }
                  />
                  {selectedEntry.change_requested_at ? (
                    <Badge
                      testID="worker-selected-change"
                      label={t("worker.changeRequested")}
                      tone="warning"
                    />
                  ) : null}
                  <Text className="font-sans text-[12.5px] text-muted">
                    {shiftLabel(
                      t,
                      selectedEntry.shift_type,
                      selectedEntry.supplement_hours,
                    )}
                  </Text>
                </View>
                {selectedEntry.change_requested_at && !editing ? (
                  <Text className="mt-1 font-sans text-[12px] text-muted">
                    {t("worker.proposedLine", {
                      value: shiftLabel(
                        t,
                        selectedEntry.proposed_shift_type ?? null,
                        selectedEntry.proposed_supplement_hours ?? 0,
                      ),
                    })}
                  </Text>
                ) : null}
                {editing ? (
                  <View className="mt-3 gap-3">
                    <Segmented<ShiftType>
                      testID="worker-edit-shift"
                      value={editShift}
                      onChange={setEditShift}
                      options={SHIFTS.map((value) => ({
                        value,
                        label: t(`labor.shift.${value}`),
                      }))}
                    />
                    <Input
                      testID="worker-edit-hours"
                      label={t("worker.supplement")}
                      value={editHours}
                      onChangeText={setEditHours}
                      keyboardType="number-pad"
                      error={
                        editHoursInvalid
                          ? t("labor.log.supplementInvalidHint")
                          : null
                      }
                    />
                    <Input
                      testID="worker-edit-note"
                      label={t("worker.note")}
                      value={editNote}
                      onChangeText={setEditNote}
                    />
                    <View className="flex-row gap-2">
                      <View className="flex-1">
                        <Button
                          testID="worker-edit-cancel"
                          label={t("common.cancel")}
                          variant="secondary"
                          onPress={() => setEditingId(null)}
                        />
                      </View>
                      <View className="flex-1">
                        <Button
                          testID="worker-edit-submit"
                          label={
                            selectedEntry.status === "pending"
                              ? t("common.save")
                              : t("worker.editSubmit")
                          }
                          loading={editOwn.isPending}
                          disabled={editHoursInvalid}
                          onPress={() => submitEdit(selectedEntry)}
                        />
                      </View>
                    </View>
                  </View>
                ) : (
                  <View className="mt-3">
                    <Button
                      testID="worker-edit-open"
                      label={t("worker.edit")}
                      variant="secondary"
                      onPress={() => startEdit(selectedEntry)}
                    />
                  </View>
                )}
              </>
            ) : (
              <>
                <View className="mt-3">
                  <Segmented<ShiftType>
                    testID="worker-shift"
                    value={shift}
                    onChange={setShift}
                    options={SHIFTS.map((value) => ({
                      value,
                      label: t(`labor.shift.${value}`),
                    }))}
                  />
                </View>
                <View className="mt-3">
                  <Button
                    testID="worker-log-submit"
                    label={t("worker.submit")}
                    loading={selfLog.isPending}
                    disabled={!canLogSelected}
                    onPress={() =>
                      selfLog.mutate({ date: selectedDay, shift_type: shift })
                    }
                  />
                </View>
                {!dayInSelfLogWindow ? (
                  <Text
                    testID="worker-log-window-hint"
                    className="mt-2 font-sans text-[12px] text-muted"
                  >
                    {t("worker.futureDay", {
                      days: backdateDays,
                    })}
                  </Text>
                ) : null}
              </>
            )}
          </Card>
        ) : null}

        {selectedDay === today ? (
          <View className="gap-2" testID="worker-roster">
            <Text className="font-sans-medium text-[11px] uppercase tracking-[1.1px] text-muted">
              {t("worker.roster.title", { date: formatDate(today) })}
            </Text>
            {/* D3: names, presence, hours, day type — never money (the roster endpoint never
                returns rate/cost, whatever the caller's permissions); pay is layered in
                separately via `payByWorkerId`, only fetched for a caller with view_pay. */}
            <DayRoster
              rows={roster.data}
              loading={roster.isPending}
              error={roster.isError}
              onRetry={() => void roster.refetch()}
              payByWorkerId={payByWorkerId}
            />
          </View>
        ) : null}

        <View className="flex-row gap-2">
          <Kpi
            label={t("worker.kpi.days")}
            value={formatNumber(summary.data?.total_days ?? 0, 2) || "0"}
            testID="worker-kpi-days"
          />
          <Kpi
            label={t("worker.kpi.earned")}
            value={formatMoney(summary.data?.total_cost ?? 0)}
            testID="worker-kpi-earned"
          />
          <Kpi
            label={t("worker.kpi.pending")}
            value={String(pendingCount)}
            testID="worker-kpi-pending"
            warning={pendingCount > 0}
          />
        </View>

        {entries.isPending ? (
          <ActivityIndicator className="my-6" color={tokens.ink} />
        ) : (
          <AttendanceCalendar
            month={month}
            entries={monthEntries}
            colorOf={colorOf}
            selected={selectedDay}
            onSelectDay={selectDay}
          />
        )}

        <View className="gap-2">
          <Text className="font-sans-medium text-[11px] uppercase tracking-[1.1px] text-muted">
            {t("worker.monthList")}
          </Text>
          {entries.isFetched && monthEntries.length === 0 ? (
            <EmptyState message={t("worker.empty")} />
          ) : null}
          {monthEntries.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              onPress={() => selectDay(entry.date)}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** "Cả ngày · +2 h" style label for a shift + extra hours. */
function shiftLabel(
  t: (key: string) => string,
  shift: ShiftType | null | undefined,
  hours: number | null | undefined,
): string {
  const base = t(`labor.shift.${shift ?? "none"}`);
  return hours && hours > 0 ? `${base} · +${hours} h` : base;
}

function Kpi({
  label,
  value,
  testID,
  warning = false,
}: {
  label: string;
  value: string;
  testID: string;
  warning?: boolean;
}) {
  return (
    <Card radius={14} elevated className="flex-1 p-3">
      <Text className="font-sans text-[11.5px] text-muted">{label}</Text>
      <Text
        className={`mt-0.5 font-mono text-xl ${warning ? "text-accent-ink" : "text-ink"}`}
        testID={testID}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </Card>
  );
}

/** A month row selects its day (the day card and roster above follow), like a calendar tap. */
function EntryRow({
  entry,
  onPress,
}: {
  entry: LaborEntry;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const pending = entry.status === "pending";
  return (
    <Pressable
      testID={`worker-entry-${entry.id}`}
      onPress={onPress}
      accessibilityRole="button"
      className="flex-row items-center justify-between rounded-[14px] border border-line bg-card px-3.5 py-3 active:opacity-70"
    >
      <View className="min-w-0 flex-1">
        <Text className="font-sans-medium text-[14px] text-ink">
          {formatDate(entry.date)}
        </Text>
        <Text className="font-sans text-[11.5px] text-muted">
          {t(`labor.shift.${entry.shift_type ?? "none"}`)}
          {entry.supplement_hours > 0 ? ` · +${entry.supplement_hours} h` : ""}
          {pending ? "" : ` · ${formatMoney(entry.effective_cost)}`}
        </Text>
      </View>
      <Badge
        label={
          entry.change_requested_at
            ? t("worker.changeRequested")
            : t(`worker.status.${pending ? "pending" : "validated"}`)
        }
        tone={pending || entry.change_requested_at ? "warning" : "success"}
      />
    </Pressable>
  );
}
