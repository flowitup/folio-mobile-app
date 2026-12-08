import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { forwardRef } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ErrorState } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useLargeText } from "@/lib/hooks/use-large-text";
import { useHeroTokens, useTokens } from "@/theme/tokens";
import { useColorScheme } from "nativewind";

import type { ExplainerEquation, ExplainerPart } from "./explainer-equation";

/** Width of the operator column (−, +, =) left of the boxes (D2's build spec, J2 150 % rule). */
export const OPERATOR_COLUMN = 28;

type BodyProps = {
  /** The figure's name, as beside its (i): "Chưa giải ngân", "Còn lại để chi", … */
  name: string;
  /** "{site} · đến {date}": the rest of the sub-line, after the name. */
  context?: string;
  equation: ExplainerEquation;
  /**
   * The sentence that reads the equation, after the label "Đọc là:" (same words as the web).
   * Required: it is the equation's only name for VoiceOver and TalkBack, so an empty sentence
   * gives the error state, never an image without a name (TL should-fix 1, 23:19Z).
   */
  reading: string;
  onClose?: () => void;
  onRetry: () => void;
  /** What a sheet adds under the sentence: its "Không trừ:" note, its links to today's lists. */
  children?: ReactNode;
};

const LABEL = { fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 18 };
const AMOUNT = {
  fontFamily: "Inter_600SemiBold",
  fontSize: 16,
  lineHeight: 22,
};

/**
 * One part of the equation: its operator, then its box. Side by side the label is on the left
 * and the amount on the right, never wrapped. From font scale 1.3 (`useLargeText`, the rule of
 * S4-H-3) the box stacks: the label line, then the amount line, right-aligned and never cut
 * (TL gate C16, J2's 150 % rule); the operator column stays.
 */
function PartRow({
  op,
  label,
  detail,
  text,
  stacked,
  result,
  testID,
}: {
  op?: string;
  label: string;
  detail?: string;
  text: string;
  stacked: boolean;
  result?: boolean;
  testID: string;
}) {
  const tokens = useTokens();
  const hero = useHeroTokens();
  const dark = useColorScheme().colorScheme === "dark";
  const ink = result ? hero.text : tokens.ink;
  const muted = result ? hero.muted : tokens.muted;
  return (
    <View style={{ flexDirection: "row", alignItems: "stretch", marginTop: 8 }}>
      <View
        style={{
          width: OPERATOR_COLUMN,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {op ? (
          <Text
            importantForAccessibility="no"
            style={{ ...AMOUNT, color: tokens.muted }}
          >
            {op}
          </Text>
        ) : null}
      </View>
      <View
        testID={testID}
        style={{
          flex: 1,
          flexDirection: stacked ? "column" : "row",
          alignItems: stacked ? "stretch" : "center",
          gap: stacked ? 4 : 12,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: 12,
          backgroundColor: result ? hero.bg : tokens.card,
          borderWidth: 1,
          // In dark the hero's fill is close to the part boxes': the result keeps an edge (DL 7.2).
          borderColor: result
            ? dark
              ? tokens.lineStrong
              : hero.bg
            : tokens.line,
        }}
      >
        <View style={stacked ? undefined : { flex: 1 }}>
          <Text style={{ ...LABEL, color: muted }}>{label}</Text>
          {detail ? (
            <Text style={{ ...LABEL, fontSize: 12, color: muted }}>
              {detail}
            </Text>
          ) : null}
        </View>
        <Text
          testID={`${testID}-amount`}
          // Side by side: one line. Stacked: the whole width under the label, never "…".
          numberOfLines={stacked ? undefined : 1}
          style={{
            ...AMOUNT,
            color: ink,
            textAlign: "right",
            ...(stacked ? { alignSelf: "stretch" } : { flexShrink: 0 }),
          }}
        >
          {text}
        </Text>
      </View>
    </View>
  );
}

/**
 * The content of an (i) sheet "Số này tính thế nào" (S3-MOB-13; sprint-3 po.md §17.8, the gate
 * of sprint-4 wave 2): title and close button, the figure's name and context, the parts stacked
 * with the operator column, the result in the hero's colours, then "Đọc là: …". For a screen
 * reader the equation is one image read as that sentence, not loose numbers. Without an
 * equation (a part missing, or parts that do not give the figure to the cent) it is the error
 * state with "Thử lại", and no figure at all.
 */
export function ExplainerSheetBody({
  name,
  context,
  equation,
  reading,
  onClose,
  onRetry,
  children,
}: BodyProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const stacked = useLargeText();
  const readAs = t("explainer.readAs");
  const sentence = reading.trim();
  const shown = equation.ok && sentence.length > 0;
  return (
    <View testID="explainer-sheet" className="px-4 pb-2">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text
          testID="explainer-title"
          accessibilityRole="header"
          style={{
            flex: 1,
            fontFamily: "Inter_600SemiBold",
            fontSize: 18,
            lineHeight: 24,
            color: tokens.ink,
          }}
        >
          {t("explainer.title")}
        </Text>
        {onClose ? (
          <Pressable
            testID="explainer-close"
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
            onPress={onClose}
            style={{
              width: BUTTON_MIN_HEIGHT.sm,
              height: BUTTON_MIN_HEIGHT.sm,
              borderRadius: 999,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: tokens.card,
              borderWidth: 1,
              borderColor: tokens.line,
            }}
          >
            <Icon name="x" size={20} color={tokens.ink} />
          </Pressable>
        ) : null}
      </View>
      <Text
        testID="explainer-subline"
        style={{ ...LABEL, marginTop: 2, color: tokens.muted }}
      >
        {context ? `${name} · ${context}` : name}
      </Text>
      {shown ? (
        <>
          <View
            testID="explainer-equation"
            accessible
            accessibilityRole="image"
            accessibilityLabel={`${readAs} ${sentence}`}
            style={{ marginTop: 8 }}
          >
            {equation.parts.map((part: ExplainerPart) => (
              <PartRow
                key={part.id}
                testID={`explainer-part-${part.id}`}
                op={part.op}
                label={part.label}
                detail={part.detail}
                text={part.text}
                stacked={stacked}
              />
            ))}
            <PartRow
              testID="explainer-result"
              op="="
              label={equation.result.label}
              text={equation.result.text}
              stacked={stacked}
              result
            />
          </View>
          <Text
            testID="explainer-reading"
            style={{ ...LABEL, marginTop: 12, color: tokens.ink }}
          >
            <Text style={{ fontFamily: "Inter_600SemiBold" }}>{readAs}</Text>{" "}
            {sentence}
          </Text>
          {children}
        </>
      ) : (
        <ErrorState
          message={t("explainer.errorTitle")}
          detail={t("explainer.errorBody")}
          retryLabel={t("common.retry")}
          onRetry={onRetry}
        />
      )}
    </View>
  );
}

type SheetProps = Omit<BodyProps, "onClose"> & {
  /** Called once the sheet has closed (swipe, backdrop, Android Back, "Đóng"). */
  onDismiss?: () => void;
};

/**
 * The bottom sheet an (i) opens: `ref.current?.present()`. Android's Back and a swipe down close
 * it, as every app sheet (the `Sheet` piece); it scrolls inside when taller than the screen.
 */
export const ExplainerSheet = forwardRef<BottomSheetModal, SheetProps>(
  function ExplainerSheet({ onDismiss, ...body }, ref) {
    const close = () => {
      if (ref && typeof ref !== "function") ref.current?.dismiss();
    };
    return (
      <Sheet ref={ref} snapPoints={["90%"]} onDismiss={onDismiss}>
        <ExplainerSheetBody {...body} onClose={close} />
      </Sheet>
    );
  },
);
