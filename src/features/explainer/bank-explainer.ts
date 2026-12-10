/**
 * The parts of "Chưa giải ngân" for its (i) sheet on the phone (S3-MOB-13, po.md §11.4, sprint-3
 * po.md §17.8, §14.5, §14.8; D2 `explainer-chua-giai-ngan-*`): bank credit − "Giải ngân" (manual
 * releases not flagged "Không phải tiền NH") − bank refunds of expenses − client payments marked
 * "Ngân hàng đã hoàn cho khách". The same model as the web's `buildBankExplainer`
 * (`src/lib/dashboard/bank-release-explainer.ts`), on the phone's list meta.
 *
 * Every amount is read from the answers the home's bank figure reads (the site's credit and the
 * invoice list meta, contract S3-BE-6 / S3-BE-10); nothing is added up again from rows. The rows
 * of the same answer only give dates. The parts must give the home's figure to the cent: when a
 * part is missing, or the parts do not give the figure, the sheet is in its error state and no
 * equation is shown.
 */
import type { TFunction } from "i18next";

import type { Invoice } from "@/features/invoices/invoice-types";
import { computeBankReleaseMetrics } from "@/lib/dashboard/bank-release-metrics";
import type { BankCreditListMeta } from "@/lib/dashboard/bank-release-metrics";
import { formatDate } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";

import { explainerEquation } from "./explainer-equation";
import type { ExplainerEquation } from "./explainer-equation";

/** The list meta this model reads: the bank card's fields plus the two deducted parts. */
export type BankExplainerMeta = BankCreditListMeta & {
  bank_credit_manual_drawn_total?: number | null;
  bank_credit_manual_drawn_count?: number | null;
  bank_credit_bank_refund_total?: number | null;
  bank_credit_bank_refund_count?: number | null;
};

export type BankExplainerRow = Pick<
  Invoice,
  | "issue_date"
  | "invoice_number"
  | "bank_credit_kind"
  | "bank_credit_drawn"
  | "not_bank_money"
>;

export interface BankExplainerParts {
  /** All amounts in cents, as the server stores them. */
  creditCents: number;
  manualCents: number;
  manualCount: number;
  /** Dates ("YYYY-MM-DD") of the deducted manual releases, oldest first; null when the rows do not match the count. */
  manualDates: string[] | null;
  bankRefundCents: number;
  bankRefundCount: number;
  clientTickedCents: number;
  clientTickedCount: number;
  /** Every client payment, marked or not. */
  clientCount: number;
  /** The client payments not marked: not deducted. */
  clientUntickedCents: number;
  clientUntickedCount: number;
  /** Dates of the unmarked client payments, oldest first; null when the rows do not match the count. */
  clientUntickedDates: string[] | null;
  /** Manual releases flagged "Không phải tiền NH": not deducted. Null when none. */
  notBank: { cents: number; count: number } | null;
  /** credit − drawn in cents: the home's figure (below zero when drawn above the credit). */
  resultCents: number;
  overDrawn: boolean;
}

export type BankExplainerModel =
  | { status: "ready"; parts: BankExplainerParts }
  | { status: "error"; reason: "missing" | "mismatch" };

const cents = (amount: number) => Math.round(amount * 100);
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const dateOrder = (a: BankExplainerRow, b: BankExplainerRow) =>
  a.issue_date.localeCompare(b.issue_date) ||
  a.invoice_number.localeCompare(b.invoice_number);

/** The rows' dates when there are exactly `count` of them; otherwise null (no date is better than a wrong one). */
function datesOf(rows: BankExplainerRow[], count: number): string[] | null {
  if (rows.length !== count) return null;
  return [...rows].sort(dateOrder).map((row) => row.issue_date);
}

export function buildBankExplainer(
  credit: number | null | undefined,
  meta: BankExplainerMeta | null | undefined,
  rows: BankExplainerRow[],
): BankExplainerModel {
  if (
    !meta ||
    !isNumber(credit) ||
    !(credit > 0) ||
    !isNumber(meta.bank_credit_drawn_total) ||
    !isNumber(meta.bank_credit_manual_drawn_total) ||
    !isNumber(meta.bank_credit_manual_drawn_count) ||
    !isNumber(meta.bank_credit_bank_refund_total) ||
    !isNumber(meta.bank_credit_bank_refund_count) ||
    !isNumber(meta.bank_credit_client_payments_total) ||
    !isNumber(meta.bank_credit_client_payments_count) ||
    !isNumber(meta.bank_credit_manual_not_bank_total)
  ) {
    return { status: "error", reason: "missing" };
  }

  // The figure exactly as the home computes it: the same function, the same field.
  const metrics = computeBankReleaseMetrics(
    credit,
    meta.bank_credit_drawn_total,
  );
  const resultCents = cents(metrics.remaining);

  const creditCents = cents(credit);
  const manualCents = cents(meta.bank_credit_manual_drawn_total);
  const bankRefundCents = cents(meta.bank_credit_bank_refund_total);
  const clientTickedCents = cents(
    meta.bank_credit_client_payments_refunded_total ?? 0,
  );
  const clientTickedCount =
    meta.bank_credit_client_payments_refunded_count ?? 0;
  // The parts must give the figure to the cent, or no equation is shown.
  if (
    creditCents - manualCents - bankRefundCents - clientTickedCents !==
    resultCents
  ) {
    return { status: "error", reason: "mismatch" };
  }

  const manualRows = rows.filter(
    (row) =>
      row.bank_credit_kind === "manual" &&
      row.bank_credit_drawn === true &&
      row.not_bank_money !== true,
  );
  const untickedRows = rows.filter(
    (row) =>
      row.bank_credit_kind === "client_payment" &&
      row.bank_credit_drawn !== true,
  );
  const clientCount = meta.bank_credit_client_payments_count;
  const clientUntickedCount = Math.max(0, clientCount - clientTickedCount);
  const notBankCount = meta.bank_credit_manual_not_bank_count ?? 0;

  return {
    status: "ready",
    parts: {
      creditCents,
      manualCents,
      manualCount: meta.bank_credit_manual_drawn_count,
      manualDates: datesOf(manualRows, meta.bank_credit_manual_drawn_count),
      bankRefundCents,
      bankRefundCount: meta.bank_credit_bank_refund_count,
      clientTickedCents,
      clientTickedCount,
      clientCount,
      clientUntickedCents:
        cents(meta.bank_credit_client_payments_total) - clientTickedCents,
      clientUntickedCount,
      clientUntickedDates: datesOf(untickedRows, clientUntickedCount),
      notBank:
        notBankCount > 0
          ? {
              cents: cents(meta.bank_credit_manual_not_bank_total),
              count: notBankCount,
            }
          : null,
      resultCents,
      overDrawn: resultCents < 0,
    },
  };
}

/** What the "Chưa giải ngân" sheet prints: the web's words (`explainer.bank.*`), one place. */
export type BankExplainerSheet = {
  equation: ExplainerEquation;
  /** Under "Đọc là:" (the sheet adds the label). */
  reading: string;
  cashLine: string | null;
  /** The client payments not marked, after "Không trừ:" in the note box; null when none. */
  notDeducted: string | null;
  /** G11, in the same box: "Không phải tiền NH: {amount} · {n} khoản"; null when none. */
  notBankLine: string | null;
  seeReleases: string | null;
  seeClientPayments: string | null;
};

const NO_SHEET: BankExplainerSheet = {
  equation: { ok: false },
  reading: "",
  cashLine: null,
  notDeducted: null,
  notBankLine: null,
  seeReleases: null,
  seeClientPayments: null,
};

const euros = (centsValue: number) => centsValue / 100;

/** Up to three dates as the web's `Intl.ListFormat` long conjunction writes them; more: none. */
function dateList(dates: string[] | null, t: TFunction): string {
  if (!dates || dates.length === 0 || dates.length > 3) return "";
  const [a, b, c] = dates.map((d) => formatDate(d));
  if (dates.length === 1) return `, ${a}`;
  if (dates.length === 2) return `, ${t("explainer.bank.datesTwo", { a, b })}`;
  return `, ${t("explainer.bank.datesThree", { a, b, c })}`;
}

/**
 * The words of the "Chưa giải ngân" sheet from the model: four parts (credit − Giải ngân − bank
 * refunds − marked client payments), the result as the home's own string `figureText`, the
 * reading, the cash sentence, the "Không trừ:" note (unmarked client payments with up to three
 * dates; G11's flagged releases) and the two links. The error state when the model is.
 */
export function bankRemainingSheet(
  model: BankExplainerModel,
  figureText: string,
  t: TFunction,
): BankExplainerSheet {
  if (model.status !== "ready") return NO_SHEET;
  const p = model.parts;
  const manualDetail =
    p.manualCount === 0
      ? t("explainer.bank.timesNone")
      : p.manualDates && p.manualDates.length > 0
        ? p.manualCount === 1
          ? t("explainer.bank.timesOne", { date: formatDate(p.manualDates[0]) })
          : t("explainer.bank.timesMany", {
              n: p.manualCount,
              date: formatDate(p.manualDates[p.manualDates.length - 1]),
            })
        : t("explainer.bank.times", { count: p.manualCount });
  const equation = explainerEquation(
    [
      {
        id: "credit",
        label: t("explainer.bank.credit"),
        amount: euros(p.creditCents),
      },
      {
        id: "manual",
        op: "−",
        label: t("explainer.bank.manual"),
        detail: manualDetail,
        amount: euros(p.manualCents),
      },
      {
        id: "bank-refund",
        op: "−",
        label: t("explainer.bank.bankRefund"),
        detail:
          p.bankRefundCount === 0
            ? t("explainer.bank.timesNone")
            : t("explainer.bank.times", { count: p.bankRefundCount }),
        amount: euros(p.bankRefundCents),
      },
      {
        id: "client-ticked",
        op: "−",
        label: t("explainer.bank.clientTicked"),
        detail:
          p.clientCount === 0
            ? t("explainer.bank.noClientPayments")
            : t("explainer.bank.tickedOf", {
                marked: p.clientTickedCount,
                count: p.clientCount,
              }),
        amount: euros(p.clientTickedCents),
      },
    ],
    {
      label: p.overDrawn
        ? t("explainer.bank.resultOver")
        : t("explainer.bank.resultRemaining"),
      amount: euros(p.resultCents),
      text: figureText,
    },
  );
  if (!equation.ok) return NO_SHEET;
  const amounts = {
    credit: formatMoneyCents(p.creditCents),
    manual: formatMoneyCents(p.manualCents),
    bankRefund: formatMoneyCents(p.bankRefundCents),
    clientTicked: formatMoneyCents(p.clientTickedCents),
  };
  return {
    equation,
    reading: p.overDrawn
      ? t("explainer.bank.readingOver", {
          ...amounts,
          result: formatMoneyCents(p.resultCents),
          over: figureText,
        })
      : t("explainer.bank.reading", { ...amounts, result: figureText }),
    cashLine: t("explainer.bank.cashAdvance"),
    notDeducted:
      p.clientUntickedCount > 0
        ? t(
            p.clientTickedCount === 0
              ? "explainer.bank.notDeductedClientNone"
              : "explainer.bank.notDeductedClientSome",
            {
              amount: formatMoneyCents(p.clientUntickedCents),
              count: p.clientUntickedCount,
              dates: dateList(p.clientUntickedDates, t),
            },
          )
        : null,
    notBankLine: p.notBank
      ? t("notBankMoney.breakdown", {
          amount: formatMoneyCents(p.notBank.cents),
          count: p.notBank.count,
        })
      : null,
    seeReleases:
      p.manualCount > 0
        ? t("explainer.bank.seeReleases", { count: p.manualCount })
        : null,
    seeClientPayments:
      p.clientCount > 0
        ? t("explainer.bank.seeClientPayments", { count: p.clientCount })
        : null,
  };
}

function formatMoneyCents(centsValue: number): string {
  return formatMoney(centsValue / 100);
}
