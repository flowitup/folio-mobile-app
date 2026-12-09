import { useTranslation } from "react-i18next";
import { Pressable, Text, View, useWindowDimensions } from "react-native";

import { Icon } from "@/components/ui/icon";
import { InkFigure } from "@/components/ui/ink-sheet-screen";
import { HeroSpentExplainer } from "@/features/explainer/hero-spent-explainer";
import type { HeroSpentExplainerData } from "@/features/explainer/hero-spent-explainer";
import { BankRemainingExplainer } from "@/features/explainer/bank-remaining-explainer";
import type { BankRemainingExplainerProps } from "@/features/explainer/bank-remaining-explainer";
import { RingGauge } from "@/components/ui/ring-gauge";
import type { BudgetMetrics } from "@/lib/dashboard/overview-metrics";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { formatMoney, formatPercent } from "@/lib/format/money";
import { useLargeText } from "@/lib/hooks/use-large-text";
import { INK_BLOCK } from "@/theme/tokens";

type Props = {
  budget: BudgetMetrics;
  spentTotal: number;
  spentByCredits: number;
  spentPersonal: number;
  /**
   * "Chưa giải ngân": the bank credit not yet released, credit − what the server counts as drawn
   * (rule A, po.md §14). Null when the project has no bank credit. Below 0 reads "Vượt quá".
   */
  bankRemaining: number | null;
  /** Paid by the client on factures (every client payment, ticked or not); 0 hides the line. */
  clientPaid?: number;
  /** Opens the Chi phí list on the client payments; absent leaves the line as plain text. */
  onOpenClientPayments?: () => void;
  /**
   * Manual "Giải ngân" rows flagged "Không phải tiền NH" (po.md §14.8): one more line of the
   * bank figure's breakdown, apart and not deducted, shown only when count is 1 or more. It opens
   * the same list as "Khách đã trả" (the Chi phí list on the type "Giải ngân").
   */
  notBankMoney?: { total: number; count: number };
  /**
   * Whether the caller holds `project:view_budget`. False swaps the headline
   * from "remaining to spend" (budget − spent) to plain total spent and drops
   * everything measured against the project's financing: the ring gauge and its
   * caption, both shares of a denominator the caller cannot see, and the
   * "release funds" action, which the backend refuses anyway.
   */
  canViewBudget?: boolean;
  /**
   * Whether the caller holds `project:manage_invoices`. False drops both actions that open
   * the invoice form — recording an expense and releasing funds — because `POST /invoices`
   * refuses them either way.
   */
  canManageInvoices?: boolean;
  /**
   * Whether the caller may see or record labor pay (`project:manage_labor` or
   * `project:view_pay`). False drops the "pay labor" action, whose payments segment would
   * show nothing to such a caller.
   */
  canPayLabor?: boolean;
  /** False for a member who may see neither the ledger nor the budget: figures are omitted. */
  showMoney?: boolean;
  /**
   * S3-MOB-13: what the (i) beside the label needs (the home's list answer, the site's name,
   * "Lương chưa trả", retry and "Xem các khoản chi"). Absent: no (i).
   */
  spendExplainer?: HeroSpentExplainerData;
  /**
   * S3-MOB-13: what the (i) after "Chưa giải ngân" needs (the home's own list answer and rows,
   * the site's credit and name, retry and the sheet's two links). The sheet's result is this
   * line's own string. Absent, or no bank line: no (i).
   */
  bankExplainer?: Omit<BankRemainingExplainerProps, "figureText" | "color">;
  onAddInvoice: () => void;
  onAddRelease: () => void;
  onPayLabor: () => void;
};

/**
 * Wave 7, item 5: the hero's controls are drawn at least the platform's touch minimum (44 pt
 * iOS, 48 dp Android and the web build): "Chi phí / Giải ngân / Trả lương" were `h-11`, 38.5 pt
 * on the phone (1rem = 14 pt there), and the "Khách đã trả" line 17 dp with a hit slop that
 * TalkBack and uiautomator do not count. Object styles, never a function (css-interop).
 */
const HERO_TOUCH = { minHeight: BUTTON_MIN_HEIGHT.sm } as const;
/** A link line of the hero: its text keeps its size, centred in a touch-size band. */
const HERO_LINE_TOUCH = {
  minHeight: BUTTON_MIN_HEIGHT.sm,
  justifyContent: "center",
} as const;

/**
 * S3-MOB-13: the (i) after the "Chưa giải ngân" amount keeps its 44 pt / 48 dp target with no hit
 * slop, and the line keeps its own height: the target counts 0 high (as on the hero's label) and
 * starts 8 before the line's end (over the amount, which is not tappable). In the row it counts
 * only `BANK_TRIGGER_COUNTED_WIDTH`, so the line's text (which may shrink, and then wraps) keeps
 * one line wherever it and 14 more fit: Vitry's line at 360 dp and 390 dp. The icon then hangs at
 * most 10-12 past the column, into the 18 before the ring; a longer line or large text wraps.
 */
const BANK_TRIGGER_COUNTED_WIDTH = 14;
const TRIGGER_AFTER_BANK = {
  marginVertical: -BUTTON_MIN_HEIGHT.sm / 2,
  marginLeft: -8,
  marginRight: -(BUTTON_MIN_HEIGHT.sm - 8 - BANK_TRIGGER_COUNTED_WIDTH),
} as const;

/**
 * S3-MOB-13: the label's (i) counts 0 high, so the lower 11 of its 48 box hang over the top of
 * the figure's line, where nothing is drawn. The figure comes later in the tree, so without this
 * it is first in the hit test on iOS, Android and the web, and a tap there did nothing (35 of 49
 * grid points reached the (i)). Drawn above the figure, the label row gives the whole box to the
 * (i); nothing moves and the figure is not tappable.
 */
const HERO_LABEL_ROW = { zIndex: 1 } as const;

/**
 * Mac round 5, check 1 (iOS): the "Ể" of "ĐỂ" carries two marks. In Inter its top is 1.105 em
 * above the baseline, 0.136 em above the font's ascent (0.969 em), and iOS draws a Text only
 * inside its own box, which starts at the ascent: the hook was cut and the label read "CÒN LẠI
 * ĐÊ CHI". The label gets 0.2 em of room above its line (its 11 px, with the text size) and gives
 * it back with a negative margin, so nothing moves on any platform and iOS draws the hook.
 * Android (font padding) and the web drew it already.
 */
const HERO_LABEL_SIZE = 11;
function heroLabelRoom(fontScale: number) {
  const room = Math.ceil(HERO_LABEL_SIZE * 0.2 * Math.max(1, fontScale));
  return { paddingTop: room, marginTop: -room };
}

/** The ring's size at the default text size, and the most it grows to at large text. */
const RING_SIZE = 104;
const RING_SIZE_LARGE_TEXT_MAX = 200;

/**
 * 1b ink hero of the overview: "Còn lại để chi" 40px mono figure with a 104px ring gauge
 * (credit spend on-ink, personal spend muted, "61 % ĐÃ CHI" inside), the spent-of-credit
 * caption, the bank credit still to draw, then three quick actions — accent "+ Hoá đơn", outlined "Giải ngân" / "Trả lương".
 */
export function OverviewHero({
  budget,
  spentTotal,
  spentByCredits,
  spentPersonal,
  bankRemaining,
  clientPaid = 0,
  notBankMoney,
  onOpenClientPayments,
  onAddInvoice,
  onAddRelease,
  onPayLabor,
  canViewBudget = true,
  canManageInvoices = true,
  canPayLabor = true,
  showMoney = true,
  spendExplainer,
  bankExplainer,
}: Props) {
  const { t } = useTranslation();
  // No budget and nothing released: a "remaining" figure would only be minus the spending,
  // shown next to a 0 % ring. Say what was spent and that there is nothing to measure it by.
  const measured = canViewBudget && budget.hasDenominator;
  const share = (value: number) =>
    budget.denominator > 0
      ? Math.min(100, Math.max(0, (value / budget.denominator) * 100))
      : 0;
  // S4-H-4 (J2-040, iOS Larger Text; Android 150 %): from the large-text threshold the figures
  // take the hero's whole width with the ring under them, the ring grows with the percentage it
  // holds (up to RING_SIZE_LARGE_TEXT_MAX), and the three quick actions take a line each, so no
  // label is cut or broken inside a word. Below the threshold nothing moves.
  const stacked = useLargeText();
  const { fontScale } = useWindowDimensions();
  const ringSize = stacked
    ? Math.min(Math.round(RING_SIZE * fontScale), RING_SIZE_LARGE_TEXT_MAX)
    : RING_SIZE;
  // S3-MOB-13 (sprint-3 po.md §17.2 rules 7 and 8): the (i) beside the label. Owner and admin
  // beside "Còn lại để chi" when it is measured against the budget; a site manager (no budget
  // right) beside "Đã chi", purses only; no (i) without a budget, nor without the home's data.
  const explainerMode = !spendExplainer
    ? null
    : measured && budget.usesBudget
      ? "remaining"
      : canViewBudget
        ? null
        : "spent";
  const actionWidth = stacked ? "" : "flex-1 ";
  const actionLabel = stacked ? " shrink text-center" : "";
  return (
    <View testID="overview-headline">
      {showMoney ? (
        <View
          testID="overview-hero-row"
          className={`${stacked ? "items-start" : "flex-row items-center"} gap-[18px] px-5 pb-[30px] pt-[26px]`}
        >
          <View className={stacked ? "self-stretch" : "min-w-0 flex-1"}>
            <View
              className="flex-row items-center"
              style={HERO_LABEL_ROW}
              testID="overview-hero-label-row"
            >
              <Text
                className="shrink font-sans text-[11px] uppercase tracking-[1.1px] text-ink-block-muted"
                style={heroLabelRoom(fontScale)}
                testID="overview-hero-label"
              >
                {measured
                  ? t("dashboard.remainingToSpend")
                  : t("invoices.summary.spent")}
              </Text>
              {explainerMode && spendExplainer ? (
                <HeroSpentExplainer
                  {...spendExplainer}
                  mode={explainerMode}
                  budget={budget.usesBudget ? budget.denominator : null}
                  spent={spentTotal}
                  left={budget.left}
                  color={INK_BLOCK.muted}
                />
              ) : null}
            </View>
            <View className="mt-1.5">
              <InkFigure
                amount={measured ? budget.left : spentTotal}
                negative={measured && budget.left < 0}
                testID="overview-remaining"
              />
            </View>
            {canViewBudget && !measured ? (
              <Text
                className="mt-1.5 font-sans text-[12.5px] leading-[17px] text-ink-block-muted"
                testID="overview-no-budget"
              >
                {t("dashboard.overview.noBudgetNoFunds")}
              </Text>
            ) : null}
            {measured ? (
              <Text className="mt-1.5 font-sans text-[12.5px] leading-[17px] text-ink-block-muted">
                {t(
                  budget.usesBudget
                    ? "dashboard.overview.spentOfCredit"
                    : "dashboard.overview.spentOfReleased",
                  {
                    spent: formatMoney(spentTotal),
                    total: formatMoney(budget.denominator),
                  },
                )}
              </Text>
            ) : null}
            {bankRemaining !== null ? (
              <View className="mt-0.5 flex-row items-center">
                <Text
                  className="shrink font-sans text-[12.5px] leading-[17px] text-ink-block-muted"
                  testID="overview-figure-bank"
                >
                  {/* Drawn above the credit: "Vượt quá" and the amount over, as the web's card. */}
                  {bankRemaining < 0
                    ? t("dashboard.bankRelease.overDrawn")
                    : t("dashboard.overview.bankRemaining")}{" "}
                  <Text className="font-mono text-on-ink-block">
                    {formatMoney(Math.abs(bankRemaining))}
                  </Text>
                </Text>
                {bankExplainer ? (
                  <View
                    testID="overview-bank-explainer-slot"
                    style={TRIGGER_AFTER_BANK}
                  >
                    {/* S3-MOB-13: the sheet's result is this line's own string. */}
                    <BankRemainingExplainer
                      {...bankExplainer}
                      figureText={formatMoney(Math.abs(bankRemaining))}
                      color={INK_BLOCK.muted}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
            {clientPaid > 0 ? (
              <ClientPaidLine
                label={t("dashboard.overview.clientPaid")}
                amount={formatMoney(clientPaid)}
                onPress={onOpenClientPayments}
              />
            ) : null}
            {bankRemaining !== null &&
            notBankMoney &&
            notBankMoney.count > 0 ? (
              <NotBankMoneyLine
                text={t("notBankMoney.breakdown", {
                  amount: formatMoney(notBankMoney.total),
                  count: notBankMoney.count,
                })}
                onPress={onOpenClientPayments}
              />
            ) : null}
          </View>
          {canViewBudget ? (
            <RingGauge
              testID="overview-ring"
              size={ringSize}
              // The label is the share of ALL spend: spend in neither purse (no company or
              // personal payment method) gets its own arc so the ring matches it.
              segments={[
                { pct: share(spentByCredits), color: INK_BLOCK.text },
                { pct: share(spentPersonal), color: INK_BLOCK.muted },
                {
                  pct: share(
                    Math.max(0, spentTotal - spentByCredits - spentPersonal),
                  ),
                  color: INK_BLOCK.warning,
                },
              ]}
              trackColor={INK_BLOCK.tile}
            >
              <Text
                className="font-mono text-[22px] leading-[26px] text-on-ink-block"
                testID="overview-ring-pct"
              >
                {measured ? formatPercent(budget.pct) : "—"}
              </Text>
              <Text className="font-sans text-[10px] uppercase tracking-[0.8px] text-ink-block-muted">
                {t("project.spent")}
              </Text>
            </RingGauge>
          ) : null}
        </View>
      ) : (
        <View className="h-4" />
      )}
      <View
        testID="overview-hero-actions"
        className={`${stacked ? "" : "flex-row "}gap-2 px-5 pb-6`}
      >
        {canManageInvoices ? (
          <Pressable
            testID="overview-add-invoice"
            accessibilityRole="button"
            onPress={onAddInvoice}
            className={`${actionWidth}flex-row items-center justify-center gap-1.5 rounded-xl bg-ink-block-accent active:opacity-70`}
            style={HERO_TOUCH}
          >
            <Icon name="plus" size={15} color={INK_BLOCK.bg} />
            <Text
              className={`font-sans-semibold text-[13px]${actionLabel}`}
              style={{ color: INK_BLOCK.bg }}
            >
              {t("dashboard.overview.addInvoice")}
            </Text>
          </Pressable>
        ) : null}
        {canViewBudget && canManageInvoices ? (
          <Pressable
            testID="overview-add-release"
            accessibilityRole="button"
            onPress={onAddRelease}
            className={`${actionWidth}items-center justify-center rounded-xl border border-ink-block-line active:opacity-70`}
            style={HERO_TOUCH}
          >
            <Text
              className={`font-sans-medium text-[13px] text-on-ink-block${actionLabel}`}
            >
              {t("dashboard.overview.addRelease")}
            </Text>
          </Pressable>
        ) : null}
        {canPayLabor ? (
          <Pressable
            testID="overview-pay-labor"
            accessibilityRole="button"
            onPress={onPayLabor}
            className={`${actionWidth}items-center justify-center rounded-xl border border-ink-block-line active:opacity-70`}
            style={HERO_TOUCH}
          >
            <Text
              className={`font-sans-medium text-[13px] text-on-ink-block${actionLabel}`}
            >
              {t("dashboard.overview.payLabor")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * "Không phải tiền NH: {amount} · {count} khoản" (po.md §14.8, phone): under "Khách đã trả", the
 * manual "Giải ngân" rows that are not the bank's money. It opens the Chi phí list on "Giải ngân".
 */
function NotBankMoneyLine({
  text,
  onPress,
}: {
  text: string;
  onPress?: () => void;
}) {
  const line = (
    <Text
      className="font-sans text-[12.5px] leading-[17px] text-ink-block-muted"
      testID="overview-figure-not-bank-money"
    >
      {text}
      {onPress ? " ›" : null}
    </Text>
  );
  if (!onPress) return <View className="mt-0.5">{line}</View>;
  return (
    <Pressable
      testID="overview-not-bank-money-link"
      accessibilityRole="link"
      accessibilityLabel={text}
      onPress={onPress}
      className="self-start active:opacity-70"
      style={HERO_LINE_TOUCH}
    >
      {line}
    </Pressable>
  );
}

/**
 * "Khách đã trả {amount}" (po.md §14.4, phone): opens the Chi phí list on the client payments.
 * The link is drawn at least the touch minimum tall (`HERO_LINE_TOUCH`), its text centred.
 */
function ClientPaidLine({
  label,
  amount,
  onPress,
}: {
  label: string;
  amount: string;
  onPress?: () => void;
}) {
  const text = (
    <Text
      className="font-sans text-[12.5px] leading-[17px] text-ink-block-muted"
      testID="overview-figure-client-paid"
    >
      {label} <Text className="font-mono text-on-ink-block">{amount}</Text>
      {onPress ? " ›" : null}
    </Text>
  );
  if (!onPress) return <View className="mt-0.5">{text}</View>;
  return (
    <Pressable
      testID="overview-client-paid-link"
      accessibilityRole="link"
      accessibilityLabel={`${label}, ${amount}`}
      onPress={onPress}
      className="self-start active:opacity-70"
      style={HERO_LINE_TOUCH}
    >
      {text}
    </Pressable>
  );
}
