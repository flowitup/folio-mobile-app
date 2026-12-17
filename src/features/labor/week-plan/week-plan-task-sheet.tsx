/**
 * The task form, in a bottom sheet: create a task or change one. Name, kind (the crew's work
 * or "Việc của tôi"), group, planned quantity with its unit, how many days it should take, the
 * first day, the workers.
 *
 * The form is filled, then saved with its one button: nothing is sent while typing here
 * (unlike the day cells of the board), so "Lưu" means what it says. There is no second
 * "Xong": the sheet closes on save, on "Hủy", or by pulling it down.
 */

import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { forwardRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/ui/avatar";
import { Button, BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Eyebrow } from "@/components/ui/typography";
import { formatDayMonth } from "@/lib/format/date";
import { formatQuantity } from "@/lib/format/money";
import {
  WEEK_PLAN_UNIT_SUGGESTIONS,
  dowKey,
  groupColor,
  parseQty,
  toggleWorker,
} from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";

import type { PlanWorker } from "./week-plan-context";
import {
  Cap,
  OutlineAction,
  PlanField,
  useGroupLabel,
} from "./week-plan-parts";
import {
  WEEK_PLAN_DAYS_MAX,
  WEEK_PLAN_GROUP_MAX,
  WEEK_PLAN_TITLE_MAX,
  WEEK_PLAN_UNIT_MAX,
} from "./week-plan-types";
import type {
  CreateWeekPlanItemPayload,
  WeekPlanItem,
  WeekPlanKind,
} from "./week-plan-types";

/** What the form is open on: a new task (with the day it starts from) or an existing one. */
export type TaskFormTarget =
  | { mode: "create"; kind: WeekPlanKind; day: string }
  | { mode: "edit"; item: WeekPlanItem };

interface TaskSheetProps {
  /** Null = closed. */
  target: TaskFormTarget | null;
  /** The days of the week shown. */
  days: string[];
  /** The workers a task can be given to (active ones). */
  roster: PlanWorker[];
  workersById: Map<string, PlanWorker>;
  /** The groups to offer: defaults first, then the project's own. */
  groups: string[];
  onClose: () => void;
  onDismiss: () => void;
  /** Save the form. Resolves to false when the save failed (the form stays open). */
  onSubmit: (
    target: TaskFormTarget,
    payload: CreateWeekPlanItemPayload,
  ) => Promise<boolean>;
  onDelete: (item: WeekPlanItem) => void;
}

const SNAP_POINTS = ["92%"];
const KINDS: WeekPlanKind[] = ["site", "owner"];

export const TaskSheet = forwardRef<BottomSheetModal, TaskSheetProps>(
  function TaskSheet({ target, onDismiss, ...rest }, ref) {
    return (
      <Sheet ref={ref} snapPoints={SNAP_POINTS} onDismiss={onDismiss}>
        {target ? (
          <TaskForm
            // A form opened on another task starts from that task.
            key={target.mode === "edit" ? target.item.id : "new"}
            target={target}
            {...rest}
          />
        ) : null}
      </Sheet>
    );
  },
);

function Field({
  label,
  optional = false,
  error,
  help,
  children,
}: {
  label: string;
  optional?: boolean;
  error?: string | null;
  help?: string | null;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1.5">
      <Eyebrow>
        {label}
        {optional ? ` ${t("labor.weekPlan.form.optional")}` : ""}
      </Eyebrow>
      {children}
      {error ? (
        <Text
          accessibilityRole="alert"
          className="font-sans-medium text-[13px] leading-[18px] text-negative-ink"
        >
          {error}
        </Text>
      ) : help ? (
        <Cap>{help}</Cap>
      ) : null}
    </View>
  );
}

/** A choice chip: pressed is ink on the card, with a check, never colour alone. */
function Choice({
  label,
  pressed,
  onPress,
  dot,
  icon,
  testID,
}: {
  label: string;
  pressed: boolean;
  onPress: () => void;
  /** The group's colour, as a dot before the name. */
  dot?: string;
  icon?: "plus";
  testID?: string;
}) {
  const tokens = useTokens();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: pressed }}
      onPress={onPress}
      className="justify-center active:opacity-70"
      style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
    >
      <View
        className={`min-h-[34px] flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${pressed ? "border-ink bg-ink" : "border-line-2 bg-card"}`}
      >
        {dot ? (
          <View
            style={{
              width: 9,
              height: 9,
              borderRadius: 5,
              backgroundColor: dot,
              borderWidth: pressed ? 1 : 0,
              borderColor: tokens.onInk,
            }}
          />
        ) : null}
        {icon ? <Icon name={icon} size={13} color={tokens.ink} /> : null}
        {pressed && !dot ? (
          <Icon name="check" size={13} color={tokens.onInk} />
        ) : null}
        <Text
          className={`shrink font-sans-medium text-[13px] leading-[18px] ${pressed ? "text-on-ink" : "text-ink"}`}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function TaskForm({
  target,
  days,
  roster,
  workersById,
  groups,
  onClose,
  onSubmit,
  onDelete,
}: Omit<TaskSheetProps, "onDismiss" | "target"> & { target: TaskFormTarget }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const groupLabel = useGroupLabel();
  const editing = target.mode === "edit" ? target.item : null;

  const [title, setTitle] = useState(editing?.title ?? "");
  const [kind, setKind] = useState<WeekPlanKind>(
    editing?.kind ?? (target.mode === "create" ? target.kind : "site"),
  );
  const [group, setGroup] = useState<string | null>(editing?.group ?? null);
  const [ownGroups, setOwnGroups] = useState<string[]>([]);
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroup, setNewGroup] = useState("");
  const [qty, setQty] = useState(
    editing?.qty_planned != null ? formatQuantity(editing.qty_planned) : "",
  );
  const [unit, setUnit] = useState(editing?.unit ?? "");
  const [plannedDays, setPlannedDays] = useState(
    editing?.planned_days != null ? String(editing.planned_days) : "",
  );
  const [startDate, setStartDate] = useState(
    editing?.start_date ?? (target.mode === "create" ? target.day : days[0]),
  );
  const [workerIds, setWorkerIds] = useState<string[]>(
    editing?.worker_ids ?? [],
  );
  const [errors, setErrors] = useState<{
    title?: boolean;
    qty?: boolean;
    days?: boolean;
  }>({});
  const [saving, setSaving] = useState(false);

  const site = kind === "site";
  const groupChoices = [
    ...groups,
    ...ownGroups.filter((name) => !groups.includes(name)),
  ];
  if (group && !groupChoices.includes(group)) groupChoices.push(group);
  const dayChoices = days.includes(startDate) ? days : [startDate, ...days];
  const dayLabel = (day: string) =>
    `${t(`labor.weekPlan.dow.long.${dowKey(day)}`)} ${formatDayMonth(day)}`;

  const rosterIds = roster.map((worker) => worker.id);
  const assigned = workerIds
    .map((id) => workersById.get(id))
    .filter((worker): worker is PlanWorker => Boolean(worker));
  const workerList = [
    ...roster,
    ...assigned.filter((worker) => !rosterIds.includes(worker.id)),
  ];

  const confirmGroup = () => {
    const name = newGroup.trim().slice(0, WEEK_PLAN_GROUP_MAX);
    if (name) {
      setOwnGroups((previous) =>
        previous.includes(name) ? previous : [...previous, name],
      );
      setGroup(name);
    }
    setNewGroup("");
    setAddingGroup(false);
  };

  async function submit() {
    if (saving) return;
    const parsedQty = site ? parseQty(qty) : null;
    const parsedDays = site && plannedDays.trim() ? Number(plannedDays) : null;
    const nextErrors = {
      title: !title.trim(),
      qty: parsedQty === undefined,
      days:
        parsedDays !== null &&
        !(
          Number.isInteger(parsedDays) &&
          parsedDays >= 1 &&
          parsedDays <= WEEK_PLAN_DAYS_MAX
        ),
    };
    setErrors(nextErrors);
    if (nextErrors.title || nextErrors.qty || nextErrors.days) return;
    setSaving(true);
    const ok = await onSubmit(target, {
      title: title.trim(),
      start_date: startDate,
      kind,
      group: site ? group : null,
      planned_days: parsedDays,
      qty_planned: parsedQty ?? null,
      unit: site ? unit.trim() || null : null,
      worker_ids: site ? workerIds : [],
    });
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <View testID="wp-form">
      <View className="border-b border-line px-4 pb-3">
        <Text
          testID="wp-form-heading"
          accessibilityRole="header"
          className="font-serif-medium text-[20px] leading-[26px] text-ink"
        >
          {t(
            editing
              ? "labor.weekPlan.form.editTitle"
              : "labor.weekPlan.form.createTitle",
          )}
        </Text>
      </View>

      <View className="gap-4 px-4 pt-4">
        {editing ? null : (
          <Field
            label={t("labor.weekPlan.form.kind")}
            help={site ? null : t("labor.weekPlan.form.ownerHint")}
          >
            <Segmented<WeekPlanKind>
              testID="wp-form-kind"
              size="sm"
              accessibilityLabel={t("labor.weekPlan.form.kind")}
              value={kind}
              onChange={setKind}
              options={KINDS.map((value) => ({
                value,
                label: t(
                  value === "site"
                    ? "labor.weekPlan.form.kindSite"
                    : "labor.weekPlan.form.kindOwner",
                ),
              }))}
            />
          </Field>
        )}

        <Field
          label={t("labor.weekPlan.form.title")}
          error={errors.title ? t("labor.weekPlan.form.errors.title") : null}
        >
          <PlanField
            testID="wp-form-title"
            value={title}
            onChangeText={setTitle}
            placeholder={t(
              site
                ? "labor.weekPlan.form.titlePlaceholder"
                : "labor.weekPlan.owner.addPlaceholder",
            )}
            accessibilityLabel={t("labor.weekPlan.form.title")}
            aria-invalid={errors.title || undefined}
            returnKeyType="done"
            maxLength={WEEK_PLAN_TITLE_MAX}
          />
        </Field>

        {site ? (
          <Field label={t("labor.weekPlan.group.label")} optional>
            <View className="flex-row flex-wrap gap-x-2">
              {groupChoices.map((name) => (
                <Choice
                  key={name}
                  testID={`wp-form-group-${name}`}
                  label={groupLabel(name)}
                  dot={groupColor(name)}
                  pressed={group === name}
                  onPress={() => setGroup(group === name ? null : name)}
                />
              ))}
              {addingGroup ? null : (
                <Choice
                  testID="wp-form-group-add"
                  label={t("labor.weekPlan.group.add")}
                  icon="plus"
                  pressed={false}
                  onPress={() => setAddingGroup(true)}
                />
              )}
            </View>
            {addingGroup ? (
              <View className="flex-row items-center gap-2">
                <View className="min-w-0 flex-1">
                  <PlanField
                    testID="wp-form-group-input"
                    value={newGroup}
                    onChangeText={setNewGroup}
                    onSubmitEditing={confirmGroup}
                    returnKeyType="done"
                    autoFocus
                    placeholder={t("labor.weekPlan.group.addPlaceholder")}
                    accessibilityLabel={t(
                      "labor.weekPlan.group.addPlaceholder",
                    )}
                    maxLength={WEEK_PLAN_GROUP_MAX}
                  />
                </View>
                <OutlineAction
                  testID="wp-form-group-confirm"
                  compact
                  label={t("labor.weekPlan.group.addConfirm")}
                  onPress={confirmGroup}
                />
              </View>
            ) : null}
          </Field>
        ) : null}

        {site ? (
          <View className="gap-2">
            <View className="flex-row flex-wrap gap-3">
              <View className="min-w-0 flex-1" style={{ minWidth: 132 }}>
                <Field
                  label={t("labor.weekPlan.form.qty")}
                  optional
                  error={
                    errors.qty ? t("labor.weekPlan.form.errors.qty") : null
                  }
                >
                  <PlanField
                    testID="wp-form-qty"
                    value={qty}
                    onChangeText={setQty}
                    keyboardType="decimal-pad"
                    placeholder={t("labor.weekPlan.form.qtyPlaceholder")}
                    accessibilityLabel={t("labor.weekPlan.form.qty")}
                    aria-invalid={errors.qty || undefined}
                    className="font-mono"
                  />
                </Field>
              </View>
              <View className="min-w-0 flex-1" style={{ minWidth: 132 }}>
                <Field label={t("labor.weekPlan.form.unit")}>
                  <PlanField
                    testID="wp-form-unit"
                    value={unit}
                    onChangeText={setUnit}
                    autoCapitalize="none"
                    placeholder={t("labor.weekPlan.form.unitPlaceholder")}
                    accessibilityLabel={t("labor.weekPlan.form.unit")}
                    returnKeyType="done"
                    maxLength={WEEK_PLAN_UNIT_MAX}
                  />
                </Field>
              </View>
            </View>
            <View
              accessibilityLabel={t("labor.weekPlan.form.unitSuggestions")}
              className="flex-row flex-wrap gap-x-2"
            >
              {WEEK_PLAN_UNIT_SUGGESTIONS.map((suggestion) => (
                <Choice
                  key={suggestion}
                  testID={`wp-form-unit-${suggestion}`}
                  label={suggestion}
                  pressed={unit.trim() === suggestion}
                  onPress={() => setUnit(suggestion)}
                />
              ))}
            </View>
          </View>
        ) : null}

        {/* `Select` brings its own bottom margin: taken back so the fields keep one rhythm. */}
        <View className="-mb-4">
          <Select
            testID="wp-form-start"
            label={t(
              site
                ? "labor.weekPlan.form.startDate"
                : "labor.weekPlan.form.day",
            )}
            value={startDate}
            options={dayChoices.map((day) => ({
              value: day,
              label: dayLabel(day),
            }))}
            onChange={setStartDate}
          />
        </View>

        {site ? (
          <Field
            label={t("labor.weekPlan.form.plannedDays")}
            optional
            error={errors.days ? t("labor.weekPlan.form.errors.days") : null}
            help={t(
              editing
                ? "labor.weekPlan.form.daysHintEdit"
                : "labor.weekPlan.form.daysHint",
            )}
          >
            <PlanField
              testID="wp-form-days"
              value={plannedDays}
              onChangeText={setPlannedDays}
              keyboardType="number-pad"
              placeholder={t("labor.weekPlan.form.plannedDaysPlaceholder")}
              accessibilityLabel={t("labor.weekPlan.form.plannedDays")}
              aria-invalid={errors.days || undefined}
              className="font-mono"
            />
          </Field>
        ) : null}

        {site ? (
          <Field label={t("labor.weekPlan.form.crew")} optional>
            {workerList.length > 0 ? (
              <View className="gap-1.5">
                {workerList.map((worker) => {
                  const on = workerIds.includes(worker.id);
                  return (
                    <Pressable
                      key={worker.id}
                      testID={`wp-form-worker-${worker.id}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={worker.name}
                      onPress={() =>
                        setWorkerIds(
                          toggleWorker(workerIds, worker.id, rosterIds),
                        )
                      }
                      className="flex-row items-center gap-3 rounded-[12px] border border-line-2 bg-card px-3 py-2 active:opacity-70"
                      style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
                    >
                      <Avatar
                        name={worker.name}
                        size={30}
                        color={worker.color}
                      />
                      <View className="min-w-0 flex-1">
                        <Text className="font-sans-medium text-[14.5px] leading-[20px] text-ink">
                          {worker.name}
                        </Text>
                        {worker.role ? <Cap>{worker.role}</Cap> : null}
                      </View>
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
            ) : (
              <Text
                testID="wp-form-no-workers"
                className="font-sans text-[14px] leading-[20px] text-muted"
              >
                {t("labor.weekPlan.form.noWorkers")}
              </Text>
            )}
          </Field>
        ) : null}

        <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          {editing ? (
            <Pressable
              testID="wp-form-delete"
              accessibilityRole="button"
              onPress={() => onDelete(editing)}
              className="flex-row items-center gap-2 rounded-xl px-2 active:opacity-70"
              style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
            >
              <Icon name="trash-2" size={16} color={tokens.negativeInk} />
              <Text className="font-sans-semibold text-[14px] leading-[20px] text-negative-ink">
                {t("labor.weekPlan.form.delete")}
              </Text>
            </Pressable>
          ) : (
            <Button
              testID="wp-form-cancel"
              label={t("labor.weekPlan.form.cancel")}
              variant="ghost"
              onPress={onClose}
            />
          )}
          <Button
            testID="wp-form-submit"
            label={t(
              editing
                ? "labor.weekPlan.form.save"
                : "labor.weekPlan.form.create",
            )}
            loading={saving}
            onPress={() => void submit()}
            style={{ minWidth: 132 }}
          />
        </View>
      </View>
    </View>
  );
}
