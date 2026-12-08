/**
 * "Chưa giải ngân" (bank credit not yet released) and the draws behind it, as on the web.
 *
 * Rule A (owner, 2026-12-08, po.md §14; reverses the 24/11 rule and Sprint-2 T-01): the bank
 * credit is drawn by manual releases, bank-refund releases and client payments that carry the
 * tick "Ngân hàng đã hoàn cho khách". A client payment without the tick is not drawn. The server
 * applies the rule (S3-BE-6) and answers `bank_credit_drawn_total` in the list meta and
 * `bank_credit_drawn` on each row: the phone reads those, so web and phone show the same figure
 * from the same fields, never from two client-side sums.
 *
 * [owner 13:57Z] po.md §14.8 (S3-BE-10): a manual "Giải ngân" flagged "Không phải tiền NH" is not
 * drawn either. The server leaves it out of `bank_credit_drawn_total` and answers
 * `bank_credit_drawn: false` on the row; the purse figures count it as before.
 */
import type {
  BankCreditKind,
  Invoice,
} from "@/features/invoices/invoice-types";

export interface BankReleaseMetrics {
  credit: number;
  released: number;
  remaining: number;
  hasCredit: boolean;
  pct: number;
  pctClamped: number;
  /** Drawn above the credit: the figure reads "Vượt quá" with the amount over. */
  overDrawn: boolean;
}

/** `releasedTotal`: what the bank credit has given so far (bankCreditDrawnTotal of the list). */
export function computeBankReleaseMetrics(
  credit: number | null | undefined,
  releasedTotal: number,
): BankReleaseMetrics {
  const hasCredit = typeof credit === "number" && credit > 0;
  const creditValue = hasCredit ? (credit as number) : 0;
  const pct = hasCredit ? Math.round((releasedTotal / creditValue) * 100) : 0;
  // On the cent, as on web, so the shown remaining + released add up to the credit.
  const remaining = Math.round((creditValue - releasedTotal) * 100) / 100;
  return {
    credit: creditValue,
    released: releasedTotal,
    remaining,
    hasCredit,
    pct,
    pctClamped: Math.min(Math.max(pct, 0), 100),
    overDrawn: hasCredit && remaining < 0,
  };
}

/** The list meta fields this file reads (the invoice list of a project). */
export type BankCreditListMeta = {
  funds_released_total?: number | null;
  bank_credit_drawn_total?: number | null;
  bank_credit_client_payments_total?: number | null;
  bank_credit_client_payments_count?: number | null;
  bank_credit_client_payments_refunded_total?: number | null;
  bank_credit_client_payments_refunded_count?: number | null;
  bank_credit_manual_not_bank_total?: number | null;
  bank_credit_manual_not_bank_count?: number | null;
};

/**
 * What the bank credit has given so far: the server's `bank_credit_drawn_total` (rule A). A
 * backend older than S3-BE-6 does not send it; its own rule is then credit − every release
 * (`funds_released_total`), the figure that server's web shows too.
 */
export function bankCreditDrawnTotal(
  list: BankCreditListMeta | null | undefined,
): number {
  if (typeof list?.bank_credit_drawn_total === "number")
    return list.bank_credit_drawn_total;
  return list?.funds_released_total ?? 0;
}

/** A client payment: the release a paid facture creates ("Khách đã trả (tự động)"). */
export function isClientPayment(inv: Invoice): boolean {
  if (inv.bank_credit_kind !== undefined)
    return inv.bank_credit_kind === "client_payment";
  return (
    inv.type === "released_funds" &&
    !inv.is_cash_advance &&
    Boolean(inv.source_billing_document_id)
  );
}

/** The tick "Ngân hàng đã hoàn cho khách" is set on this row. */
export function isBankRefundedClient(inv: Invoice): boolean {
  return Boolean(inv.bank_refunded_client_at);
}

/**
 * The row may carry "Không phải tiền NH" (S3-BE-10 contract §2): a "Giải ngân" typed by a user.
 * Not a cash advance, a client payment, a bank-refund release or an orphaned automatic release
 * (nobody may edit that one today), and no other type.
 */
export function canCarryNotBankMoney(inv: Invoice): boolean {
  return (
    inv.type === "released_funds" &&
    !inv.is_cash_advance &&
    !inv.is_auto_generated
  );
}

/** "Không phải tiền NH" is set: the row is not deducted from "Chưa giải ngân". */
export function isNotBankMoney(inv: Invoice): boolean {
  return canCarryNotBankMoney(inv) && inv.not_bank_money === true;
}

export interface NotBankMoney {
  /** Manual "Giải ngân" rows flagged "Không phải tiền NH": apart, not deducted. */
  total: number;
  count: number;
}

/**
 * The breakdown line "Không phải tiền NH: {amount} · {count} khoản" (po.md §14.8). The list meta
 * when the server sends it (S3-BE-10), else the same sum over the rows; count 0 hides the line.
 */
export function computeNotBankMoney(
  list: BankCreditListMeta | null | undefined,
  invoices: Invoice[],
): NotBankMoney {
  if (typeof list?.bank_credit_manual_not_bank_total === "number")
    return {
      total: list.bank_credit_manual_not_bank_total,
      count: list.bank_credit_manual_not_bank_count ?? 0,
    };
  const flagged = invoices.filter(isNotBankMoney);
  return { total: sumOf(flagged), count: flagged.length };
}

export interface ClientPayments {
  /** Every client payment, ticked or not: the hero's "Khách đã trả" line. */
  total: number;
  count: number;
  /** The ticked ones: drawn from the bank credit. */
  refundedTotal: number;
  refundedCount: number;
}

/**
 * Money the client paid on factures. The list meta when the server sends it (S3-BE-6), else the
 * same sums over the rows (an older backend: nothing can be ticked there).
 */
export function computeClientPayments(
  list: BankCreditListMeta | null | undefined,
  invoices: Invoice[],
): ClientPayments {
  if (typeof list?.bank_credit_client_payments_total === "number")
    return {
      total: list.bank_credit_client_payments_total,
      count: list.bank_credit_client_payments_count ?? 0,
      refundedTotal: list.bank_credit_client_payments_refunded_total ?? 0,
      refundedCount: list.bank_credit_client_payments_refunded_count ?? 0,
    };
  const payments = invoices.filter(isClientPayment);
  const refunded = payments.filter(isBankRefundedClient);
  return {
    total: sumOf(payments),
    count: payments.length,
    refundedTotal: sumOf(refunded),
    refundedCount: refunded.length,
  };
}

/** Money the client paid on factures (every client payment, ticked or not). */
export function computeClientPaid(invoices: Invoice[]): number {
  return sumOf(invoices.filter(isClientPayment));
}

function sumOf(rows: Invoice[]): number {
  return (
    Math.round(rows.reduce((sum, inv) => sum + inv.total_amount, 0) * 100) / 100
  );
}

export interface BankDraw {
  id: string;
  number: string;
  date: string;
  amount: number;
  /** For the segment's tooltip: "Giải ngân", "Ngân hàng hoàn chi phí", "Khách trả · …". */
  kind: BankCreditKind;
}

export interface DrawSeries {
  draws: BankDraw[];
  totalDrawn: number;
  largest: BankDraw | null;
  last: BankDraw | null;
}

/** The row counts against the bank credit: the server's flag, else that older server's rule. */
function isDrawn(inv: Invoice): boolean {
  if (inv.bank_credit_drawn !== undefined) return inv.bank_credit_drawn;
  // Older backend: every release except a cash advance (company money handed to a person) and,
  // by rule A's flag, a manual row that is not the bank's money.
  return (
    inv.type === "released_funds" &&
    !inv.is_cash_advance &&
    !isNotBankMoney(inv)
  );
}

function kindOf(inv: Invoice): BankCreditKind {
  if (inv.bank_credit_kind) return inv.bank_credit_kind;
  if (inv.source_billing_document_id) return "client_payment";
  if (inv.refunds_invoice_id) return "bank_refund";
  return "manual";
}

/**
 * One draw per row the bank credit gave (rule A): manual releases not flagged "Không phải tiền
 * NH", bank refunds and ticked client payments; an unticked client payment, a flagged manual
 * release and a cash advance are not draws. Draws attribute
 * to `issue_date` (the day the money moved; a ticked client payment sits at its payment date),
 * never `service_month`. "Giải ngân lớn nhất", "gần nhất" and the count are over these draws.
 */
export function buildDrawSeries(invoices: Invoice[]): DrawSeries {
  const draws: BankDraw[] = invoices
    .filter(isDrawn)
    .map((inv) => ({
      id: inv.id,
      number: inv.invoice_number,
      date: inv.issue_date,
      amount: inv.total_amount,
      kind: kindOf(inv),
    }))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.number.localeCompare(b.number),
    );

  let totalDrawn = 0;
  let largest: BankDraw | null = null;
  for (const draw of draws) {
    totalDrawn += draw.amount;
    if (!largest || draw.amount > largest.amount) largest = draw;
  }
  return {
    draws,
    totalDrawn: Math.round(totalDrawn * 100) / 100,
    largest,
    last: draws.length > 0 ? draws[draws.length - 1] : null,
  };
}
