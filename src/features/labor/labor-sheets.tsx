import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { isCompanyAdminOrManager } from "@/auth/permissions";
import { BUTTON_MIN_HEIGHT, Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { useCompanyPersons } from "@/features/companies/company-members-api";
import { useMembers } from "@/features/projects/members-api";
import { formatDate, toIsoDate } from "@/lib/format/date";
import { normalizePhone } from "@/lib/auth/phone-number";
import {
  formatMoney,
  parseCentsInput,
  parseMoneyInput,
} from "@/lib/format/money";
import { MAX_DAILY_AMOUNT } from "@/lib/format/numeric-bounds";
import {
  NEW_PERSON,
  directoryCandidates,
  prefillFromDirectory,
} from "@/lib/labor/company-directory-candidates";
import { accountOptionLabel } from "@/lib/labor/account-option-label";
import { laborRoleLabel } from "@/lib/labor/labor-role-label";
import {
  countRepricedDays,
  dayBefore,
  nextRateChangeDate,
} from "@/lib/labor/rate-change-impact";
import { currentDailyRate } from "@/lib/labor/rate-history";
import { parseSupplementHours } from "@/lib/labor/supplement-hours";

import {
  useCreateRateChange,
  useDeleteRateChange,
  useLaborEntries,
  useLaborRoles,
  useRateChanges,
  useWorkers,
} from "./labor-api";
import type {
  BulkLogEntry,
  CreateWorkerPayload,
  LaborEntry,
  ShiftType,
  UpdateAttendancePayload,
  UpdateWorkerPayload,
  Worker,
  WorkerRateChange,
} from "./labor-types";
import {
  groupWorkersForLog,
  logSelectionSummary,
  recentCrewWindow,
  workersForLog,
} from "./log-day-list";
import { useClosedMonths } from "./month-closure";

export type SheetHandle = { open: () => void; close: () => void };

/** The worker form also hears when the API refused its role (deleted, or another company's). */
export type WorkerFormHandle = SheetHandle & { rejectRole: () => void };

export const SHIFT_TYPES: ShiftType[] = ["full", "half", "overtime"];

// ---- worker form -----------------------------------------------------------

type WorkerFormProps = {
  worker?: Worker;
  submitting: boolean;
  onSubmit: (values: CreateWorkerPayload | UpdateWorkerPayload) => void;
  /** When set, the sheet offers to link a project member's app account (worker mode / self-log). */
  projectId?: string;
  /**
   * Owning company. Unlocks the person directory so someone who already works for the
   * company is added to this project as the SAME person instead of a fresh duplicate.
   */
  companyId?: string | null;
};

const NO_ACCOUNT = "__none__";

/** Add / edit worker — name, daily rate (create only; later via rate changes), phone, role, linked account. */
export const WorkerFormSheet = forwardRef<WorkerFormHandle, WorkerFormProps>(
  function WorkerFormSheet(
    { worker, submitting, onSubmit, projectId, companyId },
    ref,
  ) {
    const { t } = useTranslation();
    const { user } = useAuth();
    const sheet = useRef<BottomSheetModal>(null);
    const roles = useLaborRoles(companyId);
    const members = useMembers(projectId ?? "");
    // The backend reserves the directory for a company admin or manager: anyone else
    // must never issue the request, not even once (it would 403).
    const mayReadDirectory =
      !worker && isCompanyAdminOrManager(user, companyId);
    const directory = useCompanyPersons(
      mayReadDirectory ? (companyId ?? undefined) : undefined,
    );
    // Deactivated workers too: adding them again is refused (one row per person), they
    // are reactivated from the roster instead.
    const projectWorkers = useWorkers(projectId ?? "", true, true);
    const candidates = useMemo(
      () => directoryCandidates(directory.data, projectWorkers.data),
      [directory.data, projectWorkers.data],
    );
    // Both answers are needed before offering anyone: until the project's workers are
    // known, the "already works here" filter cannot run and the picker would offer a
    // duplicate. The options fill in when they settle; the picker itself is mounted
    // from the start (see below) and offers only "someone new" until then.
    const offered =
      directory.isFetched && projectWorkers.isFetched ? candidates : [];
    const [personId, setPersonId] = useState<string>(NEW_PERSON);
    const [userId, setUserId] = useState<string | null>(
      worker?.user_id ?? null,
    );
    const [name, setName] = useState(worker?.name ?? "");
    const [rate, setRate] = useState(worker ? String(worker.daily_rate) : "");
    // The phone every screen shows is the shared person's; the worker row only copies it.
    const [phone, setPhone] = useState(
      worker?.person_phone ?? worker?.phone ?? "",
    );
    const [roleId, setRoleId] = useState<string | null>(
      worker?.role_id ?? null,
    );
    // One message per field, so the rate error is shown under the rate and not under the name.
    const [nameError, setNameError] = useState<string | null>(null);
    const [rateError, setRateError] = useState<string | null>(null);
    const [roleError, setRoleError] = useState<string | null>(null);

    const picked =
      personId === NEW_PERSON
        ? null
        : (offered.find((entry) => entry.person_id === personId) ?? null);

    useImperativeHandle(ref, () => ({
      open: () => {
        setPersonId(NEW_PERSON);
        setName(worker?.name ?? "");
        setRate(worker ? String(worker.daily_rate) : "");
        setPhone(worker?.person_phone ?? worker?.phone ?? "");
        setRoleId(worker?.role_id ?? null);
        setUserId(worker?.user_id ?? null);
        setNameError(null);
        setRateError(null);
        setRoleError(null);
        // Roles created or deleted elsewhere since the last open.
        if (companyId) void roles.refetch();
        sheet.current?.present();
      },
      close: () => sheet.current?.dismiss(),
      rejectRole: () => {
        setRoleId(null);
        setRoleError(t("labor.errors.roleUnavailable"));
      },
    }));

    /** Company profile supplies identity, rate, role and account — each still editable below. */
    function pickPerson(value: string) {
      setPersonId(value);
      setNameError(null);
      setRateError(null);
      if (value === NEW_PERSON) {
        setName("");
        setPhone("");
        setRate("");
        setRoleId(null);
        setUserId(null);
        return;
      }
      const entry = offered.find((item) => item.person_id === value);
      if (!entry) return;
      const prefill = prefillFromDirectory(entry);
      setRate(prefill.rate);
      setRoleId(prefill.roleId);
      setUserId(prefill.userId);
    }

    function submit() {
      if (worker) {
        if (!name.trim()) return setNameError(t("labor.workers.nameRequired"));
        return onSubmit({
          name: name.trim(),
          // Always sent, empty included: the backend clears the phone on "" but leaves the
          // stored value untouched when the field is missing (and the app still toasts Saved).
          phone: normalizePhone(phone) ?? phone.trim(),
          role_id: roleId,
          user_id: userId,
        });
      }
      // Identity comes from the picked Person; only the legacy manual path needs a name.
      if (!picked && !name.trim())
        return setNameError(t("labor.workers.nameRequired"));
      // Rounded as the server stores it: "0,004" is a rate of 0, refused like 0.
      const dailyRate = parseCentsInput(rate);
      if (!dailyRate || dailyRate <= 0)
        return setRateError(t("labor.workers.rateRequired"));
      if (dailyRate > MAX_DAILY_AMOUNT)
        return setRateError(
          t("labor.workers.rateTooLarge", {
            max: formatMoney(MAX_DAILY_AMOUNT),
          }),
        );
      onSubmit({
        // Sent alone, without name/phone: the server resolves both from the Person,
        // which stays the single source of truth for who this worker is.
        ...(picked
          ? { person_id: picked.person_id }
          : {
              name: name.trim(),
              phone: normalizePhone(phone) ?? (phone.trim() || undefined),
            }),
        daily_rate: dailyRate,
        role_id: roleId ?? undefined,
        user_id: userId ?? undefined,
      });
    }

    return (
      <Sheet
        ref={sheet}
        title={worker ? t("labor.workers.edit") : t("labor.workers.add")}
        snapPoints={["70%"]}
      >
        <View className="p-4">
          {/* Mounted for the whole life of the sheet, never gated on the directory query.
              A nested bottom sheet that appears while its parent is already open corrupts
              gorhom's sheet stack: the next dismiss closes both and the form stops
              re-opening. `mayReadDirectory` only reads the caller's company role, which
              cannot change while the sheet is up. */}
          {mayReadDirectory ? (
            <Select
              testID="worker-person"
              label={t("labor.workers.fromCompany")}
              placeholder={t("labor.workers.fromCompanyNew")}
              value={personId}
              options={[
                ...offered.map((entry) => ({
                  value: entry.person_id,
                  // Never "phone · phone" for someone added by number alone.
                  label:
                    entry.phone && entry.phone !== entry.name
                      ? `${entry.name} · ${entry.phone}`
                      : entry.name,
                })),
                { value: NEW_PERSON, label: t("labor.workers.fromCompanyNew") },
              ]}
              onChange={pickPerson}
            />
          ) : null}
          {picked ? (
            <Card className="mb-4 p-3">
              <Text
                testID="worker-person-name"
                className="font-sans text-base text-ink"
              >
                {picked.name}
              </Text>
              <Text className="mt-0.5 font-sans text-[13px] text-muted">
                {picked.phone
                  ? `${picked.phone} · ${t("labor.workers.fromCompanyHint")}`
                  : t("labor.workers.fromCompanyHint")}
              </Text>
            </Card>
          ) : (
            <Input
              testID="worker-name"
              label={t("labor.workers.name")}
              value={name}
              onChangeText={(value) => {
                setName(value);
                setNameError(null);
              }}
              error={nameError}
              autoFocus
            />
          )}
          {!worker ? (
            <Input
              testID="worker-rate"
              label={t("labor.workers.dailyRate")}
              value={rate}
              onChangeText={(value) => {
                setRate(value);
                setRateError(null);
              }}
              keyboardType="decimal-pad"
              error={rateError}
            />
          ) : null}
          {!picked ? (
            <Input
              testID="worker-phone"
              label={t("labor.workers.phone")}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
            />
          ) : null}
          <Select
            testID="worker-role"
            clearable
            label={t("labor.workers.role")}
            placeholder={t("labor.workers.roleNone")}
            value={roleId}
            error={roleError}
            options={(roles.data?.roles ?? []).map((role) => ({
              value: role.id,
              label: laborRoleLabel(role, t),
            }))}
            onChange={(value) => {
              setRoleError(null);
              setRoleId(value);
            }}
          />
          {projectId ? (
            <Select
              testID="worker-account"
              label={t("labor.workers.account")}
              placeholder={t("labor.workers.accountNone")}
              value={userId ?? NO_ACCOUNT}
              options={[
                { value: NO_ACCOUNT, label: t("labor.workers.accountNone") },
                ...(members.data ?? []).map((member) => ({
                  value: member.user_id,
                  label: accountOptionLabel(member, t),
                })),
              ]}
              onChange={(value) =>
                setUserId(value === NO_ACCOUNT ? null : value)
              }
            />
          ) : null}
          <Button
            testID="worker-submit"
            label={t("common.save")}
            loading={submitting}
            onPress={submit}
          />
        </View>
      </Sheet>
    );
  },
);

// ---- rate changes ------------------------------------------------------------

/** Rate history for a worker + add a change effective from a date. */
export const RateChangesSheet = forwardRef<
  SheetHandle,
  { projectId: string; worker: Worker | null }
>(function RateChangesSheet({ projectId, worker }, ref) {
  const { t } = useTranslation();
  const sheet = useRef<BottomSheetModal>(null);
  const changes = useRateChanges(projectId, worker?.id ?? null);
  const create = useCreateRateChange(projectId);
  const remove = useDeleteRateChange(projectId);
  const { closures, confirmWrite } = useClosedMonths();
  const [date, setDate] = useState<string | null>(toIsoDate(new Date()));
  const [rate, setRate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<WorkerRateChange | null>(null);
  // Days already logged from the picked date onward: the backend re-prices them
  // on read, so show the admin how far back this change reaches before saving.
  // The `worker` prop is captured when the actions sheet opens, so its
  // current_daily_rate is stale the moment a change is saved. The mutation
  // invalidates the workers query, so read the rate off that fresh row.
  const workers = useWorkers(projectId);
  const fresh =
    workers.data?.find((candidate) => candidate.id === worker?.id) ?? worker;
  const today = toIsoDate(new Date());
  // A later rate change keeps its own days: only count up to it.
  const until = date ? nextRateChangeDate(changes.data ?? [], date) : null;
  const logged = useLaborEntries(
    projectId,
    date ?? undefined,
    until ? dayBefore(until) : undefined,
    Boolean(worker && date),
  );
  const repricedDays = countRepricedDays(
    logged.data ?? [],
    worker?.id ?? "",
    date ?? "",
    until,
  );

  // The sheet is mounted once and reused for every worker, so a rate typed for one worker
  // would otherwise still be in the field when the next one's sheet opens.
  useImperativeHandle(ref, () => ({
    open: () => {
      setRate("");
      setDate(toIsoDate(new Date()));
      setError(null);
      setRemoving(null);
      sheet.current?.present();
    },
    close: () => sheet.current?.dismiss(),
  }));

  async function submit() {
    // Rounded as the server stores it: "0,004" is a rate of 0, refused like 0.
    const dailyRate = parseCentsInput(rate);
    if (!dailyRate || dailyRate <= 0)
      return setError(t("labor.workers.rateRequired"));
    if (dailyRate > MAX_DAILY_AMOUNT)
      return setError(
        t("labor.workers.rateTooLarge", { max: formatMoney(MAX_DAILY_AMOUNT) }),
      );
    if (!worker || !date) return;
    setError(null);
    // The worker's days this change re-prices: asked first when any is in a closed month.
    const repriced = (logged.data ?? []).filter(
      (entry) => entry.worker_id === worker.id && entry.date >= date,
    );
    if (!(await confirmWrite(repriced.map((entry) => entry.date)))) return;
    create.mutate(
      { workerId: worker.id, effective_date: date, daily_rate: dailyRate },
      { onSuccess: () => setRate("") },
    );
  }

  return (
    <>
      <Sheet
        ref={sheet}
        title={t("labor.rates.title", { name: worker?.name ?? "" })}
        snapPoints={["75%"]}
      >
        <View className="p-4">
          <Text className="mb-3 text-sm text-muted-foreground">
            {t("labor.rates.current", {
              rate: formatMoney(
                fresh ? currentDailyRate(fresh, changes.data ?? [], today) : 0,
              ),
            })}
          </Text>
          {(changes.data ?? []).map((change) => (
            <Card
              key={change.id}
              className="mb-2 flex-row items-center justify-between"
            >
              <Text className="text-sm text-primary">
                {formatDate(change.effective_date)} →{" "}
                {formatMoney(change.daily_rate)}
              </Text>
              <Pressable
                testID={`rate-change-delete-${change.id}`}
                onPress={async () => {
                  // Its days go back to the previous rate: asked first when a closed month
                  // may be among them.
                  const from = change.effective_date.slice(0, 7);
                  const months = closures
                    .map((closure) => closure.month)
                    .filter((month) => month >= from);
                  if (await confirmWrite(months)) setRemoving(change);
                }}
              >
                <Text className="text-sm text-danger">
                  {t("common.delete")}
                </Text>
              </Pressable>
            </Card>
          ))}
          <DatePicker
            testID="rate-change-date"
            label={t("labor.rates.effectiveDate")}
            value={date}
            onChange={setDate}
            doneLabel={t("common.ok")}
          />
          {date && !logged.isPending ? (
            <Text
              testID="rate-change-impact"
              className="mb-2 text-xs text-muted-foreground"
            >
              {t("labor.rates.impact", {
                count: repricedDays,
                date: formatDate(date),
              })}
            </Text>
          ) : null}
          <Input
            testID="rate-change-rate"
            label={t("labor.workers.dailyRate")}
            value={rate}
            onChangeText={(value) => {
              setRate(value);
              setError(null);
            }}
            keyboardType="decimal-pad"
            error={error}
          />
          <Button
            testID="rate-change-submit"
            label={t("labor.rates.add")}
            loading={create.isPending}
            onPress={submit}
          />
        </View>
      </Sheet>
      <ConfirmDialog
        visible={removing !== null}
        title={t("labor.rates.deleteConfirm", {
          date: removing ? formatDate(removing.effective_date) : "",
          rate: formatMoney(removing?.daily_rate ?? 0),
        })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() =>
          worker &&
          removing &&
          remove.mutate(
            { workerId: worker.id, rateChangeId: removing.id },
            { onSettled: () => setRemoving(null) },
          )
        }
      />
    </>
  );
});

// ---- log day (bulk) --------------------------------------------------------------

export type TileState = {
  checked: boolean;
  shift_type: ShiftType;
  supplement_hours: number;
};

/** Mirrors the web `buildBulkPayload`: checked tiles become bulk entries. */
export function buildBulkEntries(
  states: Record<string, TileState>,
): BulkLogEntry[] {
  return Object.entries(states)
    .filter(([, state]) => state.checked)
    .map(([workerId, state]) => ({
      worker_id: workerId,
      shift_type: state.shift_type,
      ...(state.supplement_hours > 0
        ? { supplement_hours: state.supplement_hours }
        : {}),
    }));
}

type LogDayProps = {
  date: string | null;
  workers: Worker[];
  loggedWorkerIds: Set<string>;
  lastDayEntries: LaborEntry[];
  submitting: boolean;
  onSubmit: (entries: BulkLogEntry[]) => void;
  /** The site, to read who worked here in the 7 days before `date` (the first group). */
  projectId?: string;
};

/** The supplement stepper's − and + at the touch minimum: 44 pt iOS, 48 dp Android (J2-004). */
const STEPPER_TARGET = {
  minWidth: BUTTON_MIN_HEIGHT.sm,
  minHeight: BUTTON_MIN_HEIGHT.sm,
};

/**
 * Worker tiles for one day (L41 to L44): an accent-free search, the site's crew of the last
 * 7 days first, then the other workers; tap toggles, shift chip cycles full → half →
 * overtime, supplement stepper; the selection's figures above the confirm button. Nothing
 * is ticked on open and nothing is saved before the confirm; the payload is unchanged.
 */
export const LogDaySheet = forwardRef<SheetHandle, LogDayProps>(
  function LogDaySheet(
    {
      date,
      workers,
      loggedWorkerIds,
      lastDayEntries,
      submitting,
      onSubmit,
      projectId,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const sheet = useRef<BottomSheetModal>(null);
    const [states, setStates] = useState<Record<string, TileState>>({});
    const [query, setQuery] = useState("");
    const crewWindow = date ? recentCrewWindow(date) : null;
    const recentEntries = useLaborEntries(
      projectId ?? "",
      crewWindow?.from,
      crewWindow?.to,
      Boolean(projectId && crewWindow),
    );

    useEffect(() => {
      const next: Record<string, TileState> = {};
      for (const worker of workers)
        next[worker.id] = {
          checked: false,
          shift_type: "full",
          supplement_hours: 0,
        };
      setStates(next);
      setQuery("");
    }, [workers, date]);

    useImperativeHandle(ref, () => ({
      open: () => sheet.current?.present(),
      close: () => sheet.current?.dismiss(),
    }));

    const available = workersForLog(workers, loggedWorkerIds, "");
    const shown = workersForLog(workers, loggedWorkerIds, query);
    const groups = date
      ? groupWorkersForLog(shown, recentEntries.data ?? [], date)
      : { recent: [], others: shown };
    const update = (id: string, patch: Partial<TileState>) =>
      setStates((current) => ({
        ...current,
        [id]: { ...current[id], ...patch },
      }));
    const cycleShift = (current: ShiftType): ShiftType =>
      SHIFT_TYPES[(SHIFT_TYPES.indexOf(current) + 1) % SHIFT_TYPES.length];

    function applyLastDay() {
      setStates((current) => {
        const next = { ...current };
        for (const entry of lastDayEntries)
          if (next[entry.worker_id] && !loggedWorkerIds.has(entry.worker_id))
            next[entry.worker_id] = {
              checked: true,
              shift_type: entry.shift_type ?? "full",
              supplement_hours: entry.supplement_hours,
            };
        return next;
      });
    }

    const selection = logSelectionSummary(states);
    const selectedCount = selection.count;
    const summaryParts = [
      t("laborLogSheet.selected", { count: selection.count }),
      ...SHIFT_TYPES.filter((shift) => selection.byShift[shift] > 0).map(
        (shift) =>
          `${selection.byShift[shift]} ${t(`labor.shift.${shift}`).toLowerCase()}`,
      ),
      ...(selection.extraHours > 0
        ? [t("laborLogSheet.extraHours", { count: selection.extraHours })]
        : []),
    ];

    const renderRow = (worker: Worker) => {
      const state = states[worker.id] ?? {
        checked: false,
        shift_type: "full" as ShiftType,
        supplement_hours: 0,
      };
      return (
        <Card
          key={worker.id}
          testID={`log-card-${worker.id}`}
          padded={false}
          className={`mb-2 ${state.checked ? "border-primary bg-paper-2" : ""}`}
        >
          <View className="flex-row items-center">
            {/* J2-004: the tick is the card's whole width and height (at least 48), not the
                24 pt line of the name; the shift chip and the stepper stay their own controls.
                `self-stretch`: the tick fills the row when the chip makes it taller. `aria-checked`
                as well: react-native-web does not read `accessibilityState`, and a checkbox with
                no state fails axe on the web build. */}
            <Pressable
              testID={`log-tile-${worker.id}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: state.checked }}
              aria-checked={state.checked}
              accessibilityLabel={worker.name}
              onPress={() => update(worker.id, { checked: !state.checked })}
              className="min-h-[48px] flex-1 flex-row items-center self-stretch py-4 pl-4 pr-2 active:opacity-70"
            >
              <View
                className={`mr-3 h-5 w-5 items-center justify-center rounded border ${state.checked ? "border-primary bg-primary" : "border-border"}`}
              >
                {state.checked ? (
                  <Text className="text-xs text-primary-foreground">✓</Text>
                ) : null}
              </View>
              <View
                className="mr-2 h-3 w-3 rounded-full"
                style={{
                  backgroundColor: worker.role_color ?? "#a3a3a3",
                }}
              />
              <Text className="flex-1 text-base text-primary">
                {worker.name}
              </Text>
            </Pressable>
            {state.checked ? (
              <Pressable
                testID={`log-shift-${worker.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${t("labor.log.shiftType")}: ${t(`labor.shift.${state.shift_type}`)}`}
                onPress={() =>
                  update(worker.id, {
                    shift_type: cycleShift(state.shift_type),
                  })
                }
                // J2-004: the touch minimum (44 pt iOS, 48 dp Android) with a 3:1 edge and the 12
                // radius of the controls; 8 above and below, so it never touches the card's edge
                // or the stepper's row.
                className="my-2 mr-4 items-center justify-center rounded-[12px] border border-line-strong px-3"
                style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
              >
                <Text className="font-sans text-[13px] text-ink">
                  {t(`labor.shift.${state.shift_type}`)}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {state.checked ? (
            <View className="flex-row items-center px-4 pb-4">
              <Text className="mr-2 min-w-0 flex-1 text-xs text-muted-foreground">
                {t("labor.log.supplement")}
              </Text>
              <Pressable
                testID={`log-supp-minus-${worker.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${t("labor.log.supplement")} −1`}
                onPress={() =>
                  update(worker.id, {
                    supplement_hours: Math.max(0, state.supplement_hours - 1),
                  })
                }
                className="items-center justify-center rounded-lg border border-border"
                style={STEPPER_TARGET}
              >
                <Text className="text-lg text-primary">−</Text>
              </Pressable>
              {/* Wide enough for "12 h" so the value never breaks onto two lines. */}
              <Text
                testID={`log-supp-value-${worker.id}`}
                className="mx-1 min-w-[48px] text-center text-sm text-primary"
                numberOfLines={1}
              >
                {state.supplement_hours}
                {"\u00a0"}h
              </Text>
              <Pressable
                testID={`log-supp-plus-${worker.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${t("labor.log.supplement")} +1`}
                onPress={() =>
                  update(worker.id, {
                    supplement_hours: Math.min(12, state.supplement_hours + 1),
                  })
                }
                className="items-center justify-center rounded-lg border border-border"
                style={STEPPER_TARGET}
              >
                <Text className="text-lg text-primary">+</Text>
              </Pressable>
            </View>
          ) : null}
        </Card>
      );
    };

    return (
      <Sheet
        ref={sheet}
        title={t("labor.log.title", { date: date ? formatDate(date) : "" })}
        snapPoints={["85%"]}
      >
        <View className="p-4">
          {lastDayEntries.length > 0 ? (
            <Button
              testID="log-day-same-as-last"
              label={t("labor.log.sameAsLastDay")}
              variant="secondary"
              size="sm"
              className="mb-3"
              onPress={applyLastDay}
            />
          ) : null}
          {available.length > 0 ? (
            <Input
              testID="log-day-search"
              value={query}
              onChangeText={setQuery}
              placeholder={t("laborLogSheet.search", {
                count: available.length,
              })}
              accessibilityLabel={t("laborLogSheet.search", {
                count: available.length,
              })}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              className="mb-3"
            />
          ) : null}
          {available.length === 0 ? (
            <Text className="text-muted-foreground">
              {t("labor.log.noWorkers")}
            </Text>
          ) : null}
          {available.length > 0 && shown.length === 0 ? (
            <Text testID="log-day-no-match" className="text-muted-foreground">
              {t("laborLogSheet.noMatch", { q: query.trim() })}
            </Text>
          ) : null}
          {groups.recent.length > 0 ? (
            <Text
              testID="log-group-recent"
              accessibilityRole="header"
              className="mb-2 mt-1 text-sm font-semibold text-muted-foreground"
            >
              {t("laborLogSheet.groupRecent", { count: groups.recent.length })}
            </Text>
          ) : null}
          {groups.recent.map(renderRow)}
          {groups.others.length > 0 ? (
            <Text
              testID="log-group-others"
              accessibilityRole="header"
              className="mb-2 mt-3 text-sm font-semibold text-muted-foreground"
            >
              {t("laborLogSheet.groupOthers", { count: groups.others.length })}
            </Text>
          ) : null}
          {groups.others.map(renderRow)}
          {selectedCount > 0 ? (
            <Text
              testID="log-day-summary"
              className="mb-2 mt-2 text-center text-sm text-muted-foreground"
            >
              {summaryParts.join(" · ")}
            </Text>
          ) : null}
          <Button
            testID="log-day-submit"
            label={t("labor.log.submit", { count: selectedCount })}
            disabled={selectedCount === 0}
            loading={submitting}
            onPress={() => onSubmit(buildBulkEntries(states))}
          />
        </View>
      </Sheet>
    );
  },
);

// ---- edit entry ------------------------------------------------------------------

type EditEntryProps = {
  entry: LaborEntry | null;
  submitting: boolean;
  onSubmit: (values: UpdateAttendancePayload) => void;
  onDelete: () => void;
  /**
   * Settle a worker's self-logged day (status pending) or their change request
   * from here, as the bell does: true validates/applies, false refuses.
   */
  onDecide?: (approve: boolean) => void;
  deciding?: boolean;
};

/** Edit one attendance row: shift, supplement, override, note; delete. */
export const EditEntrySheet = forwardRef<SheetHandle, EditEntryProps>(
  function EditEntrySheet(
    { entry, submitting, onSubmit, onDelete, onDecide, deciding = false },
    ref,
  ) {
    const { t } = useTranslation();
    const sheet = useRef<BottomSheetModal>(null);
    const [shift, setShift] = useState<ShiftType | "none">("full");
    const [supplement, setSupplement] = useState("0");
    const [override, setOverride] = useState("");
    const [note, setNote] = useState("");

    useEffect(() => {
      setShift(entry?.shift_type ?? "none");
      setSupplement(String(entry?.supplement_hours ?? 0));
      setOverride(
        entry?.amount_override != null ? String(entry.amount_override) : "",
      );
      setNote(entry?.note ?? "");
    }, [entry]);

    // The sheet is mounted once and reused for every row, so the effect above does not
    // re-run when the same entry is opened twice: reset from the stored entry on open,
    // or last time's unsaved edits would come back as if they had been saved.
    useImperativeHandle(ref, () => ({
      open: () => {
        setShift(entry?.shift_type ?? "none");
        setSupplement(String(entry?.supplement_hours ?? 0));
        setOverride(
          entry?.amount_override != null ? String(entry.amount_override) : "",
        );
        setNote(entry?.note ?? "");
        sheet.current?.present();
      },
      close: () => sheet.current?.dismiss(),
    }));

    // The backend rejects these shapes (web: `canSubmit`), so Save stays inert and says why
    // instead of letting the request fail with a raw server message.
    const parsedSupplement = parseSupplementHours(supplement);
    const isSupplementInvalid = parsedSupplement === null;
    const supplementHours = parsedSupplement ?? 0;
    const overrideValue = override.trim() ? parseMoneyInput(override) : null;
    const isEmptyRow = shift === "none" && supplementHours === 0;
    const isOverrideWithoutShift = shift === "none" && override.trim() !== "";
    // A typed override the parser cannot read, or one that is zero or negative, is a 400
    // from the backend; catch it here so the row is not saved on a silent failure.
    const isOverrideInvalid =
      override.trim() !== "" && (overrideValue === null || overrideValue <= 0);
    const isOverrideTooLarge =
      overrideValue !== null && overrideValue > MAX_DAILY_AMOUNT;
    const blockedReason = isSupplementInvalid
      ? t("labor.log.supplementInvalidHint")
      : isEmptyRow
        ? t("labor.log.emptyRowHint")
        : isOverrideWithoutShift
          ? t("labor.log.overrideNeedsShiftHint")
          : isOverrideInvalid
            ? t("labor.log.overrideInvalidHint")
            : isOverrideTooLarge
              ? t("labor.log.overrideTooLargeHint", {
                  max: formatMoney(MAX_DAILY_AMOUNT),
                })
              : null;

    const decision =
      entry?.status === "pending"
        ? "pending"
        : entry?.change_requested_at
          ? "change"
          : null;

    return (
      <Sheet
        ref={sheet}
        title={entry ? `${entry.worker_name} · ${formatDate(entry.date)}` : ""}
        snapPoints={["80%"]}
      >
        <ScrollView contentContainerClassName="p-4">
          {onDecide && decision ? (
            <View
              testID="entry-decision"
              className="mb-4 rounded-[14px] bg-warning-tint p-3"
            >
              <Text className="mb-2 text-sm text-ink">
                {decision === "pending"
                  ? t("labor.entry.pendingHint")
                  : t("notifications.attendance.changeTitle")}
              </Text>
              <View className="flex-row gap-2">
                <Button
                  testID="entry-validate"
                  size="sm"
                  label={
                    decision === "pending"
                      ? t("notifications.attendance.validate")
                      : t("notifications.attendance.validateChange")
                  }
                  loading={deciding}
                  onPress={() => onDecide(true)}
                />
                <Button
                  testID="entry-reject"
                  size="sm"
                  variant="secondary"
                  label={t("notifications.attendance.reject")}
                  disabled={deciding}
                  onPress={() => onDecide(false)}
                />
              </View>
            </View>
          ) : null}
          <Select<ShiftType | "none">
            testID="entry-shift"
            label={t("labor.log.shiftType")}
            value={shift}
            options={[
              { value: "none", label: t("labor.shift.none") },
              ...SHIFT_TYPES.map((value) => ({
                value,
                label: t(`labor.shift.${value}`),
              })),
            ]}
            onChange={setShift}
          />
          <Input
            testID="entry-supplement"
            label={t("labor.log.supplement")}
            value={supplement}
            onChangeText={setSupplement}
            keyboardType="number-pad"
          />
          <Input
            testID="entry-override"
            label={t("labor.log.amountOverride")}
            value={override}
            onChangeText={setOverride}
            keyboardType="decimal-pad"
            hint={t("labor.log.amountOverrideHint")}
          />
          <Input
            testID="entry-note"
            label={t("labor.log.note")}
            value={note}
            onChangeText={setNote}
            multiline
          />
          <Text className="mb-3 text-sm text-muted-foreground">
            {t("labor.log.effectiveCost", {
              amount: formatMoney(entry?.effective_cost ?? 0),
            })}
          </Text>
          {blockedReason ? (
            <Text
              testID="entry-blocked-hint"
              className="mb-2 text-sm text-danger"
            >
              {blockedReason}
            </Text>
          ) : null}
          <Button
            testID="entry-save"
            label={t("common.save")}
            loading={submitting}
            disabled={blockedReason !== null}
            className="mb-3"
            onPress={() =>
              onSubmit({
                shift_type: shift === "none" ? null : shift,
                supplement_hours: supplementHours,
                amount_override: overrideValue,
                note: note.trim() || null,
              })
            }
          />
          <Button
            testID="entry-delete"
            label={t("common.delete")}
            variant="danger"
            onPress={onDelete}
          />
        </ScrollView>
      </Sheet>
    );
  },
);
