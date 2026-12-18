/**
 * Small shared pieces of the weekly plan: the rating mark, the group chip, the star, the
 * progress bar, the "late" label, the reason chips, worker avatars, and the fields that save
 * while typing.
 *
 * Nothing here has a fixed height: at a larger text size a label wraps and its box grows.
 */

import { useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { Avatar } from "@/components/ui/avatar";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { IconName } from "@/components/ui/icon";
import { formatQuantity } from "@/lib/format/money";
import {
  delayInfo,
  dowKey,
  groupColor,
  isDefaultGroup,
  isOverPlan,
  parseQty,
  progressRatio,
  totalActual,
} from "@/lib/labor/week-plan";
import { useTokens } from "@/theme/tokens";
import type { Tokens } from "@/theme/tokens";

import type { PlanWorker } from "./week-plan-context";
import { WEEK_PLAN_REASONS } from "./week-plan-types";
import type {
  WeekPlanItem,
  WeekPlanReason,
  WeekPlanStatus,
} from "./week-plan-types";

// ---- Stamps ----

export type StampTone =
  "accent" | "positive" | "warning" | "negative" | "muted";

// Text on the accent and warning tints is ink; success and danger use their text tokens (the
// same pairs as `Badge`).
const STAMP_TONE: Record<StampTone, { box: string; text: string }> = {
  accent: { box: "bg-accent-tint", text: "text-ink" },
  positive: { box: "bg-positive-tint", text: "text-positive-ink" },
  warning: { box: "bg-warning-tint", text: "text-ink" },
  negative: { box: "bg-negative-tint", text: "text-negative-ink" },
  muted: { box: "bg-paper-2", text: "text-muted" },
};

function stampInk(tone: StampTone, tokens: Tokens): string {
  if (tone === "positive") return tokens.positiveInk;
  if (tone === "negative") return tokens.negativeInk;
  return tone === "muted" ? tokens.muted : tokens.ink;
}

/** A tinted pill with an optional icon: a rating, "Hôm nay", "Tuần này", "Đã lưu". */
export function Stamp({
  label,
  tone,
  icon,
  testID,
}: {
  label: string;
  tone: StampTone;
  icon?: IconName;
  testID?: string;
}) {
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      className={`shrink flex-row items-center gap-1 self-start rounded-full px-2.5 py-1 ${STAMP_TONE[tone].box}`}
    >
      {icon ? (
        <Icon name={icon} size={12} color={stampInk(tone, tokens)} />
      ) : null}
      <Text
        className={`shrink font-sans-medium text-[12px] leading-[16px] ${STAMP_TONE[tone].text}`}
      >
        {label}
      </Text>
    </View>
  );
}

// ---- Rating ----

export const STATUS_ICON: Record<WeekPlanStatus, IconName> = {
  achieved: "check",
  acceptable: "contrast",
  not_achieved: "x",
  skipped: "ban",
  unrated: "circle-dashed",
};

export const STATUS_TONE: Record<WeekPlanStatus, StampTone> = {
  achieved: "positive",
  acceptable: "warning",
  not_achieved: "negative",
  skipped: "muted",
  unrated: "muted",
};

/** The classes and the ink of a tone, for a control that marks its state like a stamp. */
export function toneLook(
  tone: StampTone,
  tokens: Tokens,
): { box: string; text: string; ink: string } {
  return { ...STAMP_TONE[tone], ink: stampInk(tone, tokens) };
}

/** The solid colour of a rating, for the edge of a pressed button and a count's mark. */
export function statusFill(status: WeekPlanStatus, tokens: Tokens): string {
  if (status === "achieved") return tokens.positive;
  if (status === "acceptable") return tokens.warning;
  if (status === "not_achieved") return tokens.negative;
  return status === "skipped" ? tokens.muted : tokens.line2;
}

/** The rating of a task as a mark: icon and words, never colour alone. */
export function StatusStamp({
  status,
  testID,
}: {
  status: WeekPlanStatus;
  testID?: string;
}) {
  const { t } = useTranslation();
  return (
    <Stamp
      testID={testID}
      tone={STATUS_TONE[status]}
      icon={STATUS_ICON[status]}
      label={t(`labor.weekPlan.status.${status}`)}
    />
  );
}

// ---- Groups ----

/** The name of a group: translated for the default ones, as typed for the others. */
export function useGroupLabel(): (group: string) => string {
  const { t } = useTranslation();
  return (group) =>
    isDefaultGroup(group) ? t(`labor.weekPlan.group.${group}`) : group;
}

/** A group as a chip: a dot of the group's colour and its name (never the colour alone). */
export function GroupChip({
  group,
  testID,
}: {
  group: string | null;
  testID?: string;
}) {
  const label = useGroupLabel();
  if (!group) return null;
  return (
    <View
      testID={testID}
      className="shrink flex-row items-center gap-1.5 self-start rounded-full border border-line-2 bg-paper-2 px-2.5 py-1"
    >
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: groupColor(group),
        }}
      />
      <Text className="shrink font-sans-medium text-[12px] leading-[16px] text-ink">
        {label(group)}
      </Text>
    </View>
  );
}

// ---- Quantities: progress, star, late ----

/** "3/5 cửa", "6 m²", "3/5". */
export function qtyLabel(
  total: number | null,
  planned: number | null,
  unit: string | null,
): string {
  const figure =
    planned === null
      ? formatQuantity(total ?? 0)
      : `${formatQuantity(total ?? 0)}/${formatQuantity(planned)}`;
  return unit ? `${figure} ${unit}` : figure;
}

/**
 * The star of a task that did more than planned: a small friendly face in a rounded star with
 * a dark outline, the web's drawing. Its colours are the drawing's own, the same in light and
 * dark mode.
 */
export function StarIcon({
  size = 22,
  testID,
}: {
  size?: number;
  testID?: string;
}) {
  return (
    // A drawing without a name: wherever it stands, the words beside it say "over plan".
    <View testID={testID}>
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <Path
          d="M16 3.2c.9 0 1.7.5 2.1 1.4l2.7 5.9 6.4.8c2 .2 2.8 2.7 1.3 4.1l-4.7 4.4 1.2 6.4c.4 2-1.7 3.5-3.5 2.5L16 25.6l-5.5 3.1c-1.8 1-3.9-.5-3.5-2.5l1.2-6.4-4.7-4.4c-1.5-1.4-.7-3.9 1.3-4.1l6.4-.8 2.7-5.9c.4-.9 1.2-1.4 2.1-1.4z"
          fill="#ffd34d"
          stroke="#1a1a1a"
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
        <Circle cx={12.6} cy={15.2} r={1.35} fill="#1a1a1a" />
        <Circle cx={19.4} cy={15.2} r={1.35} fill="#1a1a1a" />
        <Path
          d="M12.4 18.9c1 1.5 2.2 2.2 3.6 2.2s2.6-.7 3.6-2.2"
          fill="none"
          stroke="#1a1a1a"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
        <Circle cx={10.4} cy={18} r={1.1} fill="#ff9d8a" opacity={0.9} />
        <Circle cx={21.6} cy={18} r={1.1} fill="#ff9d8a" opacity={0.9} />
      </Svg>
    </View>
  );
}

/** A thin bar filled to `ratio` (0–1). It has no name of its own: the row it stands in says the figure. */
export function Bar({
  ratio,
  fill,
  testID,
}: {
  ratio: number;
  fill?: string;
  testID?: string;
}) {
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      className="overflow-hidden rounded-full bg-paper-2"
      style={{ height: 8, borderWidth: 1, borderColor: tokens.line2 }}
    >
      <View
        style={{
          width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`,
          height: "100%",
          backgroundColor: fill ?? tokens.ink,
        }}
      />
    </View>
  );
}

type ProgressFields = Pick<
  WeekPlanItem,
  "id" | "entries" | "qty_planned" | "unit"
>;

/**
 * Total done against the plan ("3/5 cửa") with its bar; the star when more was done than
 * planned. A task without a planned quantity shows what was done, without a bar.
 */
export function TaskProgress({ item }: { item: ProgressFields }) {
  const { t } = useTranslation();
  const total = totalActual(item);
  const ratio = progressRatio(item);
  const over = isOverPlan(item);
  if (ratio === null)
    return total === null ? (
      <Cap>{t("labor.weekPlan.task.noPlannedQty")}</Cap>
    ) : (
      <Text
        testID={`wp-detail-progress-${item.id}`}
        className="font-mono text-[14px] leading-[20px] text-ink"
      >
        {t("labor.weekPlan.task.totalOnly", {
          total: qtyLabel(total, null, item.unit),
        })}
      </Text>
    );
  const label = qtyLabel(total, item.qty_planned, item.unit);
  return (
    <View
      testID={`wp-detail-progress-${item.id}`}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={
        over
          ? `${t("labor.weekPlan.task.progressAria", { label })}, ${t("labor.weekPlan.task.overPlan")}`
          : t("labor.weekPlan.task.progressAria", { label })
      }
      accessibilityValue={{
        min: 0,
        max: item.qty_planned ?? 0,
        now: total ?? 0,
        text: label,
      }}
      className="flex-row flex-wrap items-center gap-x-2.5 gap-y-1"
    >
      <View style={{ flexGrow: 1, flexBasis: 96, maxWidth: 180 }}>
        <Bar ratio={ratio} testID={`wp-detail-bar-${item.id}`} />
      </View>
      <Text
        testID={`wp-detail-progress-label-${item.id}`}
        className="font-mono text-[15px] leading-[21px] text-ink"
      >
        {label}
      </Text>
      {over ? <StarIcon testID={`wp-detail-star-${item.id}`} /> : null}
    </View>
  );
}

/** The sentence of a late task: "Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư". Null when it is not late. */
export function useDelayLabel(): (
  item: WeekPlanItem,
  today: string,
) => string | null {
  const { t } = useTranslation();
  return (item, today) => {
    const info = delayInfo(item, today);
    if (!info) return null;
    const values = {
      day: t(`labor.weekPlan.dow.inline.${dowKey(info.day)}`),
      qty: qtyLabel(info.total, info.planned, info.unit),
    };
    return info.reason
      ? t("labor.weekPlan.delay.labelReason", {
          ...values,
          reason: t(`labor.weekPlan.reasonInline.${info.reason}`),
        })
      : t("labor.weekPlan.delay.label", values);
  };
}

export function DelayLabel({
  item,
  today,
  compact = false,
  testID,
}: {
  item: WeekPlanItem;
  today: string;
  testID: string;
  /** On a card of the list: tighter, so the card stays short. */
  compact?: boolean;
}) {
  const tokens = useTokens();
  const label = useDelayLabel()(item, today);
  if (!label) return null;
  return (
    <View
      testID={testID}
      className={`flex-row items-start rounded-[10px] bg-warning-tint ${compact ? "gap-1.5 px-2.5 py-1" : "gap-2 px-3 py-2"}`}
      style={{ borderWidth: 1, borderColor: tokens.warning }}
    >
      <View className="pt-[2px]">
        <Icon
          name="alert-triangle"
          size={compact ? 13 : 15}
          color={tokens.ink}
        />
      </View>
      <Text
        className={`min-w-0 flex-1 font-sans-medium text-ink ${compact ? "text-[12.5px] leading-[17px]" : "text-[13.5px] leading-[19px]"}`}
      >
        {label}
      </Text>
    </View>
  );
}

// ---- Reasons ----

export const REASON_ICON: Record<WeekPlanReason, IconName> = {
  materials: "box",
  weather: "cloud-rain",
  labor: "user-x",
  drawings: "ruler",
  client: "hourglass",
  other: "help-circle",
};

/** One reason at most. Pressing the chosen one again clears it. */
export function ReasonChips({
  reason,
  disabled = false,
  onChange,
  testID,
}: {
  reason: WeekPlanReason | null;
  disabled?: boolean;
  onChange: (reason: WeekPlanReason | null) => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      accessibilityLabel={t("labor.weekPlan.reason.group")}
      className={`flex-row flex-wrap gap-1.5 ${disabled ? "opacity-50" : ""}`}
    >
      {WEEK_PLAN_REASONS.map((code) => {
        const pressed = reason === code;
        return (
          <Pressable
            key={code}
            testID={testID ? `${testID}-${code}` : undefined}
            accessibilityRole="button"
            accessibilityState={{ selected: pressed, disabled }}
            disabled={disabled}
            onPress={() => onChange(pressed ? null : code)}
            className="justify-center active:opacity-70"
            style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
          >
            <View
              className={`min-h-[34px] flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${pressed ? "border-ink bg-ink" : "border-line-2 bg-card"}`}
            >
              <Icon
                name={REASON_ICON[code]}
                size={14}
                color={pressed ? tokens.onInk : tokens.ink}
              />
              <Text
                className={`shrink font-sans-medium text-[13px] leading-[18px] ${pressed ? "text-on-ink" : "text-ink"}`}
              >
                {t(`labor.weekPlan.reason.${code}`)}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---- Workers ----

/**
 * The workers of a job as overlapping avatars. A worker the viewer cannot name counts in
 * "+N", never as an id.
 */
export function WorkerAvatars({
  ids,
  workersById,
  max = 3,
  testID,
}: {
  ids: string[];
  workersById: Map<string, PlanWorker>;
  max?: number;
  testID?: string;
}) {
  const { t } = useTranslation();
  if (ids.length === 0) return null;
  const known = ids
    .map((id) => workersById.get(id))
    .filter((worker): worker is PlanWorker => Boolean(worker));
  const shown = known.slice(0, max);
  const more = ids.length - shown.length;
  const label =
    known.length === ids.length
      ? t("labor.weekPlan.task.crewAria", {
          names: known.map((worker) => worker.name).join(", "),
        })
      : t("labor.weekPlan.task.crewCountAria", { count: ids.length });
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      className="flex-row items-center"
    >
      {shown.map((worker, index) => (
        <View
          key={worker.id}
          className="rounded-full border-2 border-card"
          style={index > 0 ? { marginLeft: -8 } : null}
        >
          <Avatar name={worker.name} size={26} color={worker.color} />
        </View>
      ))}
      {more > 0 ? (
        <Text className="ml-1 font-sans-medium text-[12px] leading-[16px] text-muted">
          +{more}
        </Text>
      ) : null}
    </View>
  );
}

// ---- Text fields ----

type FieldProps = TextInputProps & {
  className?: string;
  ref?: Ref<TextInput>;
};

/**
 * A field of the plan: the look of `SearchInput` (card fill, `lineStrong` edge, at least 48
 * high, 16 sp), with a ref so a new line can take the cursor. A multiline one grows with its
 * text.
 */
export function PlanField({ className, multiline, ref, ...rest }: FieldProps) {
  const tokens = useTokens();
  return (
    <TextInput
      ref={ref}
      multiline={multiline}
      textAlignVertical={multiline ? "top" : "center"}
      placeholderTextColor={tokens.muted}
      autoCorrect={false}
      className={`min-h-[48px] rounded-[12px] border border-line-strong bg-card px-[14px] font-sans text-[16px] text-ink ${multiline ? "py-[12px]" : ""} ${className ?? ""}`}
      {...rest}
    />
  );
}

type QtyFieldProps = Omit<
  FieldProps,
  "value" | "onChangeText" | "onBlur" | "keyboardType"
> & {
  /** The saved quantity. */
  value: number | null;
  /** Each keystroke that leaves a quantity worth saving (null = emptied). */
  onEdit: (value: number | null) => void;
  /** The field was left: save now. */
  onCommit?: () => void;
};

/**
 * A quantity typed by hand ("3", "2,5"). While it has focus it shows what is being typed;
 * something that is not a quantity is marked and never sent.
 */
export function QtyField({
  value,
  onEdit,
  onCommit,
  className,
  ...rest
}: QtyFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && parseQty(draft) === undefined;
  return (
    <PlanField
      {...rest}
      keyboardType="decimal-pad"
      selectTextOnFocus
      className={`text-right font-mono ${invalid ? "border-negative" : ""} ${className ?? ""}`}
      aria-invalid={invalid || undefined}
      value={draft ?? (value === null ? "" : formatQuantity(value))}
      onChangeText={(next) => {
        setDraft(next);
        const parsed = parseQty(next);
        if (parsed !== undefined) onEdit(parsed);
      }}
      onBlur={() => {
        setDraft(null);
        onCommit?.();
      }}
    />
  );
}

type DraftFieldProps = Omit<
  FieldProps,
  "value" | "onChangeText" | "onBlur" | "onFocus"
> & {
  /** The saved text. */
  value: string;
  /** Each keystroke that leaves a text worth saving. */
  onEdit: (value: string) => void;
  /** The field was left: save now. */
  onCommit?: () => void;
  /** An empty text is never sent; leaving the field empty brings the last text back. */
  required?: boolean;
};

/**
 * A text field bound to a saved value. While it has focus it shows what is being typed; when
 * it is left it shows the saved value again.
 */
export function DraftField({
  value,
  onEdit,
  onCommit,
  required = false,
  ...rest
}: DraftFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  // The text when the field got focus: what an emptied required field goes back to.
  const start = useRef(value);
  return (
    <PlanField
      {...rest}
      value={draft ?? value}
      onChangeText={(next) => {
        setDraft(next);
        if (!required || next.trim()) onEdit(next);
      }}
      onFocus={() => {
        start.current = value;
      }}
      onBlur={() => {
        if (required && draft !== null && !draft.trim()) onEdit(start.current);
        setDraft(null);
        onCommit?.();
      }}
    />
  );
}

// ---- Layout ----

/** A section's small caption: "Đánh giá", "Tổng kết tuần 51". */
export function Cap({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <Text
      className={`font-sans text-[12.5px] leading-[17px] text-muted ${className ?? ""}`}
    >
      {children}
    </Text>
  );
}

/** An outlined action with an icon, as tall as a touch target; its label wraps. */
export function OutlineAction({
  label,
  icon,
  iconAfter = false,
  onPress,
  disabled = false,
  compact = false,
  accessibilityLabel,
  selected,
  testID,
}: {
  label: string;
  icon?: IconName;
  /** The icon after the label. */
  iconAfter?: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** As wide as its label (a card header) instead of the whole row. */
  compact?: boolean;
  accessibilityLabel?: string;
  /** Set on a toggle. */
  selected?: boolean;
  testID?: string;
}) {
  const tokens = useTokens();
  const mark = icon ? (
    <Icon name={icon} size={15} color={disabled ? tokens.muted : tokens.ink} />
  ) : null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 rounded-xl border px-3 py-2 active:opacity-70 ${disabled ? "border-line bg-paper-2" : "border-line-strong bg-card"} ${compact ? "self-start" : ""}`}
      style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
    >
      {iconAfter ? null : mark}
      <Text
        className={`shrink text-center font-sans-semibold text-[13.5px] leading-[18px] ${disabled ? "text-muted" : "text-ink"}`}
      >
        {label}
      </Text>
      {iconAfter ? mark : null}
    </Pressable>
  );
}
