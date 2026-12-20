/**
 * The rating of a task: four buttons, pressed by hand, once for the whole task. "Tạm được"
 * and "Chưa đạt" are saved only with a reason; "Không làm" may carry one. The app never
 * proposes a rating from the quantities.
 *
 * The reason form (the reasons, the note) is open only while a reason is being given. Once
 * the rating is saved it folds into one line, "Lý do: …", which opens it again on a tap; a
 * task rated before shows that line too.
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { Button, BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useTokens } from "@/theme/tokens";

import { useWeekPlanContext } from "./week-plan-context";
import {
  Cap,
  DraftField,
  PlanField,
  REASON_ICON,
  ReasonChips,
  STATUS_ICON,
  STATUS_TONE,
  statusFill,
  toneLook,
} from "./week-plan-parts";
import { WEEK_PLAN_NOTE_MAX, WEEK_PLAN_RATINGS } from "./week-plan-types";
import type {
  WeekPlanItem,
  WeekPlanRating,
  WeekPlanReason,
} from "./week-plan-types";

type NeedsReason = "acceptable" | "not_achieved";

function needsReason(status: string | null): status is NeedsReason {
  return status === "acceptable" || status === "not_achieved";
}

const WHY_KEY = {
  acceptable: "labor.weekPlan.rating.whyAcceptable",
  not_achieved: "labor.weekPlan.rating.whyNotAchieved",
  skipped: "labor.weekPlan.rating.whySkipped",
} as const;

export function RatingButtons({ item }: { item: WeekPlanItem }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const { editItem, commit } = useWeekPlanContext();
  // A rating that needs a reason, pressed but not saved yet.
  const [pending, setPending] = useState<NeedsReason | null>(null);
  // "Khác" was chosen and waits for its note.
  const [otherDraft, setOtherDraft] = useState<string | null>(null);
  // The reason of a rating already saved is being changed.
  const [editing, setEditing] = useState(false);

  const shown = pending ?? item.status;
  const reset = () => {
    setPending(null);
    setOtherDraft(null);
    setEditing(false);
  };

  const press = (rating: WeekPlanRating) => {
    if (pending === rating || (!pending && item.status === rating)) {
      // Pressing the chosen one again takes the rating away.
      const wasPending = pending !== null;
      reset();
      if (!wasPending)
        editItem(item.id, {
          status: "unrated",
          reason_code: null,
          reason_note: null,
        });
      return;
    }
    reset();
    if (!needsReason(rating)) {
      // "Không làm" is saved at once; its reason, optional, is offered right away.
      if (rating === "skipped") setEditing(true);
      editItem(
        item.id,
        rating === "achieved"
          ? { status: rating, reason_code: null, reason_note: null }
          : { status: rating },
      );
      return;
    }
    // A reason already given (rated before, or "Không làm" with a reason) is kept.
    const complete =
      item.reason_code &&
      (item.reason_code !== "other" || item.reason_note?.trim());
    if (complete) editItem(item.id, { status: rating });
    else setPending(rating);
  };

  const required = needsReason(shown);

  const chooseReason = (code: WeekPlanReason | null) => {
    if (code === null) {
      // The reason of "Không làm" is optional and can be cleared; a required one cannot.
      if (!required) editItem(item.id, { reason_code: null });
      return;
    }
    if (code === "other" && required && !item.reason_note?.trim()) {
      setOtherDraft("");
      return;
    }
    editItem(
      item.id,
      pending ? { status: pending, reason_code: code } : { reason_code: code },
    );
    // Saved: the form folds.
    reset();
  };

  const saveOther = () => {
    const note = otherDraft?.trim();
    if (!note) return;
    editItem(item.id, {
      ...(pending ? { status: pending } : {}),
      reason_code: "other",
      reason_note: note,
    });
    reset();
  };

  const showReason = required || shown === "skipped";
  const reasonCode = otherDraft !== null ? "other" : item.reason_code;
  const formOpen = pending !== null || otherDraft !== null || editing;
  const note = item.reason_note?.trim();
  // The folded line: the reason and its note, or the question when none was given.
  const summary = item.reason_code
    ? [t(`labor.weekPlan.reason.${item.reason_code}`), note]
        .filter(Boolean)
        .join(" · ")
    : note || null;

  return (
    <View testID={`wp-rate-${item.id}`} className="gap-2.5">
      <View
        accessibilityLabel={t("labor.weekPlan.status.group")}
        className="flex-row flex-wrap gap-2"
      >
        {WEEK_PLAN_RATINGS.map((rating) => {
          const pressed = shown === rating;
          const look = toneLook(STATUS_TONE[rating], tokens);
          return (
            <Pressable
              key={rating}
              testID={`wp-rate-${item.id}-${rating}`}
              accessibilityRole="button"
              accessibilityState={{ selected: pressed }}
              onPress={() => press(rating)}
              className={`flex-row items-center justify-center gap-1.5 rounded-xl px-2 py-2 active:opacity-70 ${pressed ? look.box : "bg-card"}`}
              style={{
                // Two per row; at a large text size a long label wraps and the button grows.
                flexGrow: 1,
                flexBasis: "45%",
                minHeight: BUTTON_MIN_HEIGHT.sm,
                // The chosen rating is marked by its tint, a thick edge and the weight, never
                // by colour alone; one still waiting for its reason has a dashed edge.
                borderWidth: pressed ? 2 : 1,
                borderStyle: pending === rating ? "dashed" : "solid",
                borderColor: pressed
                  ? statusFill(rating, tokens)
                  : tokens.lineStrong,
              }}
            >
              <Icon
                name={STATUS_ICON[rating]}
                size={15}
                color={pressed ? look.ink : tokens.ink}
              />
              <Text
                className={`shrink text-center text-[13.5px] leading-[18px] ${pressed ? `font-sans-semibold ${look.text}` : "font-sans-medium text-ink"}`}
              >
                {t(`labor.weekPlan.status.${rating}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {showReason && !formOpen ? (
        <Pressable
          testID={`wp-rate-summary-${item.id}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: false }}
          accessibilityLabel={
            summary
              ? `${t("labor.weekPlan.rating.reason")}: ${summary}`
              : t(WHY_KEY[shown as keyof typeof WHY_KEY])
          }
          accessibilityHint={t("common.edit")}
          onPress={() => setEditing(true)}
          className="flex-row items-center gap-2 rounded-xl border border-line-2 bg-card px-3 py-1.5 active:opacity-70"
          style={{ minHeight: BUTTON_MIN_HEIGHT.sm }}
        >
          {item.reason_code ? (
            <Icon
              name={REASON_ICON[item.reason_code]}
              size={15}
              color={tokens.ink}
            />
          ) : null}
          <Text className="min-w-0 flex-1 font-sans text-[13.5px] leading-[19px] text-ink">
            {summary ? (
              <>
                <Text className="text-muted">
                  {t("labor.weekPlan.rating.reason")}:{" "}
                </Text>
                <Text className="font-sans-semibold">{summary}</Text>
              </>
            ) : (
              <Text className="text-muted">
                {t(WHY_KEY[shown as keyof typeof WHY_KEY])}
              </Text>
            )}
          </Text>
          <Icon name="edit-3" size={15} color={tokens.muted} />
        </Pressable>
      ) : null}

      {showReason && formOpen ? (
        <View testID={`wp-rate-reason-${item.id}`} className="gap-2">
          <Cap>{t(WHY_KEY[shown as keyof typeof WHY_KEY])}</Cap>
          <ReasonChips
            testID={`wp-rate-why-${item.id}`}
            reason={reasonCode}
            onChange={chooseReason}
          />
          {pending && otherDraft === null ? (
            <Text
              testID={`wp-rate-hint-${item.id}`}
              accessibilityLiveRegion="polite"
              className="font-sans-medium text-[13px] leading-[18px] text-negative-ink"
            >
              {t("labor.weekPlan.rating.reasonRequired", {
                rating: t(`labor.weekPlan.status.${pending}`),
              })}
            </Text>
          ) : null}
          {otherDraft !== null ? (
            <View className="gap-2">
              <PlanField
                testID={`wp-rate-other-${item.id}`}
                value={otherDraft}
                onChangeText={setOtherDraft}
                onSubmitEditing={saveOther}
                returnKeyType="done"
                autoFocus
                placeholder={t("labor.weekPlan.rating.otherPlaceholder")}
                accessibilityLabel={t("labor.weekPlan.reason.noteAria")}
                maxLength={WEEK_PLAN_NOTE_MAX}
              />
              <View className="flex-row flex-wrap justify-end gap-2">
                <Button
                  testID={`wp-rate-cancel-${item.id}`}
                  label={t("labor.weekPlan.rating.cancel")}
                  variant="ghost"
                  size="sm"
                  onPress={reset}
                />
                <Button
                  testID={`wp-rate-save-${item.id}`}
                  label={t("labor.weekPlan.rating.save")}
                  size="sm"
                  disabled={!otherDraft.trim()}
                  onPress={saveOther}
                />
              </View>
            </View>
          ) : pending ? (
            <View className="flex-row justify-end">
              <Button
                testID={`wp-rate-cancel-${item.id}`}
                label={t("labor.weekPlan.rating.cancel")}
                variant="ghost"
                size="sm"
                onPress={reset}
              />
            </View>
          ) : (
            <DraftField
              testID={`wp-rate-note-${item.id}`}
              value={item.reason_note ?? ""}
              // The note of "Khác" is the reason itself: it cannot be emptied.
              required={required && item.reason_code === "other"}
              onEdit={(reason_note) =>
                editItem(item.id, { reason_note }, "typing")
              }
              onCommit={() => {
                commit(item.id);
                // The note is done with: the form folds, with the note on its line.
                setEditing(false);
              }}
              placeholder={t("labor.weekPlan.reason.notePlaceholder")}
              accessibilityLabel={t("labor.weekPlan.reason.noteAria")}
              returnKeyType="done"
              maxLength={WEEK_PLAN_NOTE_MAX}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}
