/** Credit − drawn helpers for the bank release card, copied from the web helper. */
import type { Invoice } from "@/features/invoices/invoice-types";

export interface BankReleaseMetrics {
  credit: number;
  released: number;
  remaining: number;
  hasCredit: boolean;
  pct: number;
  pctClamped: number;
}

export function computeBankReleaseMetrics(
  credit: number | null | undefined,
  releasedTotal: number,
): BankReleaseMetrics {
  const hasCredit = typeof credit === "number" && credit > 0;
  const creditValue = hasCredit ? (credit as number) : 0;
  const pct = hasCredit ? Math.round((releasedTotal / creditValue) * 100) : 0;
  return {
    credit: creditValue,
    released: releasedTotal,
    // On the cent, as on web, so the shown remaining + released add up to the credit.
    remaining: Math.round((creditValue - releasedTotal) * 100) / 100,
    hasCredit,
    pct,
    pctClamped: Math.min(Math.max(pct, 0), 100),
  };
}

/**
 * Money the client paid on a facture, booked as a release generated from it
 * (`source_billing_document_id`). Like every release it counts against the bank credit
 * (owner's call, 2026-11-24; same as web and the API): this total only lets the hero say
 * it apart on its own line.
 */
export function computeClientPaid(invoices: Invoice[]): number {
  return invoices
    .filter(
      (inv) =>
        inv.type === "released_funds" &&
        Boolean(inv.source_billing_document_id),
    )
    .reduce((sum, inv) => sum + inv.total_amount, 0);
}

export interface BankDraw {
  id: string;
  number: string;
  date: string;
  amount: number;
}

export interface DrawSeries {
  draws: BankDraw[];
  totalDrawn: number;
  largest: BankDraw | null;
  last: BankDraw | null;
}

/**
 * Draws attribute to `issue_date` (the day the bank moved the money), never `service_month`.
 * Cash-advance releases are company money handed to a person, not a draw from the bank
 * credit — the backend keeps them out of funds_released_total, so they are skipped here too.
 */
export function buildDrawSeries(invoices: Invoice[]): DrawSeries {
  const draws: BankDraw[] = invoices
    .filter((inv) => inv.type === "released_funds" && !inv.is_cash_advance)
    .map((inv) => ({
      id: inv.id,
      number: inv.invoice_number,
      date: inv.issue_date,
      amount: inv.total_amount,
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
    totalDrawn,
    largest,
    last: draws.length > 0 ? draws[draws.length - 1] : null,
  };
}
