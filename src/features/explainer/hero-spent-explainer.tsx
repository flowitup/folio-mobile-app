import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { businessToday, formatDate } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import { useTokens } from "@/theme/tokens";

import {
  ExplainerLine,
  ExplainerLink,
  ExplainerNote,
  ExplainerSheet,
  ExplainerTrigger,
} from "./explainer-sheet";
import {
  companyPurseCardSpent,
  pursesFromAnswer,
  siteRemainingExplainer,
  siteSpentExplainer,
} from "./site-spent-explainer";
import type {
  CompanyPurseCardMeta,
  SiteSpentExplainer,
} from "./site-spent-explainer";

/** The home's own list answer (`useInvoices(projectId)`), as the home holds it. */
export type HeroSpentAnswer = CompanyPurseCardMeta & {
  spent_by_purse_and_type?: unknown;
};

/**
 * What the home hands the hero for its (i): the list answer it already holds (no second
 * request), the site's name and "Lương chưa trả" as the home shows them, and two actions.
 */
export type HeroSpentExplainerData = {
  answer: HeroSpentAnswer | undefined;
  siteName: string | undefined;
  /** `labor_unpaid` of the site, as the home's "Lương chưa trả" row shows it (gate 7c). */
  laborUnpaid: number | null | undefined;
  onRetry: () => void;
  /** "Xem các khoản chi": today's Chi phí list. */
  onOpenExpenses: () => void;
};

type Props = HeroSpentExplainerData & {
  /** "remaining": owner and admin, beside "Còn lại để chi"; "spent": site manager, beside "Đã chi". */
  mode: "remaining" | "spent";
  /** The hero's own figures, as it holds them: nothing is added up again here. */
  budget: number | null;
  spent: number;
  left: number;
  /** The (i)'s colour: the hero label's own. */
  color: string;
};

const NOT_READY: SiteSpentExplainer = {
  equation: { ok: false },
  reading: "",
  madeOf: null,
  cashLine: null,
  wagesLine: "",
};

/**
 * The 44 pt / 48 dp target sits on the label's line: its whole height is taken back with
 * negative margins (its box counts 0 high in the row), so the row keeps the label's own line
 * height on every platform and the figure does not move (MB's pre-read, 01:04Z). The row centres
 * the target on the label; it keeps its full size (no hit slop) and nothing tappable is under it.
 */
const TRIGGER_ON_LABEL = {
  marginVertical: -BUTTON_MIN_HEIGHT.sm / 2,
} as const;

/**
 * The (i) of the home hero's spend figure and its sheet (S3-MOB-13, po.md §11.4 row 7, gate 7b
 * and 7c, D2 `explainer-con-lai-*`, `explainer-manager-da-chi-*`). The purses come from the same
 * list answer as the hero; the result is the hero's own string; the cash sentence quotes the
 * "Quỹ công ty" card's own figure (`companyPurseCardSpent`).
 */
export function HeroSpentExplainer({
  mode,
  budget,
  spent,
  left,
  color,
  answer,
  siteName,
  laborUnpaid,
  onRetry,
  onOpenExpenses,
}: Props) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const ref = useRef<BottomSheetModal>(null);
  const figureText = formatMoney(mode === "remaining" ? left : spent);
  const name =
    mode === "remaining"
      ? t("explainer.site.figure")
      : t("explainer.site.spent");
  const input = {
    budget,
    spent,
    left,
    figureText,
    purses: pursesFromAnswer(answer?.spent_by_purse_and_type),
    cashAdvanced: answer?.company_cash_advanced_total ?? null,
    companyTileSpent: answer ? companyPurseCardSpent(answer) : null,
    laborUnpaid: typeof laborUnpaid === "number" ? laborUnpaid : null,
  };
  const sheet = !answer
    ? NOT_READY
    : mode === "remaining"
      ? siteRemainingExplainer(input, t)
      : siteSpentExplainer(input, t);
  const today = formatDate(businessToday());
  const openExpenses = () => {
    ref.current?.dismiss();
    onOpenExpenses();
  };
  return (
    <>
      <View style={TRIGGER_ON_LABEL}>
        <ExplainerTrigger
          testID={`hero-${mode}-explainer`}
          name={name}
          color={color}
          onPress={() => ref.current?.present()}
        />
      </View>
      <ExplainerSheet
        ref={ref}
        name={name}
        context={siteName ? `${siteName} · ${today}` : today}
        equation={sheet.equation}
        reading={sheet.reading}
        onRetry={onRetry}
      >
        {sheet.madeOf ? (
          <View testID="explainer-site-purses" style={{ marginTop: 14 }}>
            <Text
              style={{
                fontFamily: "Inter_600SemiBold",
                fontSize: 13,
                lineHeight: 18,
                color: tokens.ink,
              }}
            >
              {sheet.madeOf.title}
            </Text>
            {sheet.madeOf.rows.map((row) => (
              <View
                key={row.id}
                testID={`explainer-site-purse-${row.id}`}
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  columnGap: 12,
                  paddingVertical: 6,
                  borderBottomWidth: 1,
                  borderBottomColor: tokens.line,
                }}
              >
                <Text
                  style={{
                    fontFamily: "Inter_400Regular",
                    fontSize: 13,
                    lineHeight: 18,
                    color: tokens.ink,
                  }}
                >
                  {row.label}
                </Text>
                <Text
                  style={{
                    fontFamily: "Inter_600SemiBold",
                    fontSize: 13,
                    lineHeight: 18,
                    color: tokens.ink,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {row.text}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {sheet.cashLine ? (
          <ExplainerLine testID="explainer-site-cash" text={sheet.cashLine} />
        ) : null}
        {sheet.wagesLine ? (
          // D2 FIXED 7.c (ruling R3, PO W5-1): the wages sentence in the note box, word for
          // word, after "Không trừ:" under the subtraction or "Không có trong phép cộng:"
          // under the manager's sum.
          <ExplainerNote
            testID="explainer-site-wages"
            label={
              mode === "remaining"
                ? t("explainer.notDeducted")
                : t("explainer.notInSum")
            }
            text={sheet.wagesLine}
          />
        ) : null}
        <ExplainerLink
          testID="explainer-site-see-expenses"
          label={t("explainer.site.seeExpenses")}
          onPress={openExpenses}
        />
      </ExplainerSheet>
    </>
  );
}
