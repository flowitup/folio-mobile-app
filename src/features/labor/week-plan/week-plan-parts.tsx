/**
 * Small shared pieces of the weekly plan: result and reason marks, the result switch, the
 * reason chips, worker avatars, the day's ticks, and the text field that saves while typing.
 *
 * Nothing here has a fixed height: at a larger text size a label wraps and its box grows.
 */

import { useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";

import { Avatar } from "@/components/ui/avatar";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { IconName } from "@/components/ui/icon";
import { statusKey } from "@/lib/labor/week-plan";
import type { StatusKey } from "@/lib/labor/week-plan";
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

/** A tinted pill with an optional icon: a result, a reason, "Hôm nay", "Tuần này". */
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

// ---- Result ----

export const STATUS_ICON: Record<StatusKey, IconName> = {
  done: "check",
  partial: "contrast",
  skipped: "x",
  todo: "circle-dashed",
};

const STATUS_TONE: Record<StatusKey, StampTone> = {
  done: "positive",
  partial: "warning",
  skipped: "negative",
  todo: "muted",
};

export function StatusStamp({
  status,
  testID,
}: {
  status: WeekPlanStatus;
  testID?: string;
}) {
  const { t } = useTranslation();
  const key = statusKey(status);
  return (
    <Stamp
      testID={testID}
      tone={STATUS_TONE[key]}
      icon={STATUS_ICON[key]}
      label={t(`labor.weekPlan.status.${key}`)}
    />
  );
}

/** The round mark at the start of a job's line. A day still to come shows "not yet". */
export function StatusGlyph({
  status,
  future,
}: {
  status: WeekPlanStatus;
  future: boolean;
}) {
  const tokens = useTokens();
  const key: StatusKey = future ? "todo" : statusKey(status);
  const tone = STATUS_TONE[key];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={`h-6 w-6 items-center justify-center rounded-full ${STAMP_TONE[tone].box}`}
    >
      <Icon name={STATUS_ICON[key]} size={14} color={stampInk(tone, tokens)} />
    </View>
  );
}

/** The fill of a status, for a line's left edge and the progress bar. */
export function statusFill(key: StatusKey, tokens: Tokens): string {
  if (key === "done") return tokens.positive;
  if (key === "partial") return tokens.warning;
  return key === "skipped" ? tokens.negative : tokens.line2;
}

const RESULTS = ["done", "partial", "skipped"] as const;

/** Done / partial / not done. Pressing the chosen one again clears the result. */
export function StatusSeg({
  status,
  onChange,
  testID,
}: {
  status: WeekPlanStatus;
  onChange: (status: WeekPlanStatus) => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  return (
    <View
      testID={testID}
      accessibilityLabel={t("labor.weekPlan.status.group")}
      className="flex-row overflow-hidden rounded-[12px] border border-line-strong bg-card"
    >
      {RESULTS.map((result, index) => {
        const pressed = status === result;
        const tone = STATUS_TONE[result];
        return (
          <Pressable
            key={result}
            testID={testID ? `${testID}-${result}` : undefined}
            accessibilityRole="button"
            accessibilityState={{ selected: pressed }}
            onPress={() => onChange(pressed ? "planned" : result)}
            className={`flex-1 flex-row items-center justify-center gap-1.5 px-1.5 py-2 active:opacity-70 ${index > 0 ? "border-l border-line-strong" : ""} ${pressed ? STAMP_TONE[tone].box : ""}`}
            style={{
              minHeight: BUTTON_MIN_HEIGHT.sm,
              // The chosen result is marked by its tint, a bar and the weight, not by colour alone.
              borderBottomWidth: 3,
              borderBottomColor: pressed
                ? statusFill(result, tokens)
                : "transparent",
            }}
          >
            <Icon
              name={STATUS_ICON[result]}
              size={14}
              color={pressed ? stampInk(tone, tokens) : tokens.ink}
            />
            <Text
              className={`shrink text-center text-[13px] leading-[18px] ${pressed ? `font-sans-semibold ${STAMP_TONE[tone].text}` : "font-sans-medium text-ink"}`}
            >
              {t(`labor.weekPlan.status.${result}`)}
            </Text>
          </Pressable>
        );
      })}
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

export function ReasonStamp({
  item,
}: {
  item: Pick<WeekPlanItem, "status" | "reason_code">;
}) {
  const { t } = useTranslation();
  if (!item.reason_code) return null;
  return (
    <Stamp
      tone={item.status === "skipped" ? "negative" : "warning"}
      icon={REASON_ICON[item.reason_code]}
      label={t(`labor.weekPlan.reason.${item.reason_code}`)}
    />
  );
}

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
      ? t("labor.weekPlan.row.crewAria", {
          names: known.map((worker) => worker.name).join(", "),
        })
      : t("labor.weekPlan.row.crewCountAria", { count: ids.length });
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

// ---- A day's jobs as little squares ----

/** One square per job, coloured by result. Decorative: the summary beside it says the same. */
export function DayTicks({ statuses }: { statuses: WeekPlanStatus[] }) {
  const tokens = useTokens();
  if (statuses.length === 0) return null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row flex-wrap items-center gap-[3px]"
    >
      {statuses.map((status, index) => {
        const key = statusKey(status);
        return (
          <View
            key={index}
            style={{
              width: 9,
              height: 9,
              borderRadius: 2,
              ...(key === "todo"
                ? { borderWidth: 1, borderColor: tokens.lineStrong }
                : { backgroundColor: statusFill(key, tokens) }),
            }}
          />
        );
      })}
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

/** A section's small caption: "Dự kiến", "Thực tế", "Tiến độ tuần 51". */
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
  /** The icon after the label ("Lập kế hoạch tuần 52 →"). */
  iconAfter?: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** As wide as its label (a card header) instead of the whole row. */
  compact?: boolean;
  accessibilityLabel?: string;
  /** Set on a toggle ("Ghi thực tế" ⇄ "Xong"). */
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
