/**
 * The site's money figures of the home hero, named once so that every screen that prints them
 * calls the same rules on the same list answer: "Đã chi", "Còn lại để chi" (`budget.left`) and
 * "Chưa giải ngân" (`bank.remaining`). Nothing new is worked out here: these are the three calls
 * the home made in place. Chi phí › Biểu đồ prints the same figures (owner, 09/12/2026).
 */
import type { Invoice } from "@/features/invoices/invoice-types";
import {
  bankCreditDrawnTotal,
  computeBankReleaseMetrics,
  type BankCreditListMeta,
  type BankReleaseMetrics,
} from "@/lib/dashboard/bank-release-metrics";
import {
  computeBudgetMetrics,
  computeSpentTotal,
  type BudgetMetrics,
} from "@/lib/dashboard/overview-metrics";

export interface SiteMoney {
  spentTotal: number;
  budget: BudgetMetrics;
  bank: BankReleaseMetrics;
}

/**
 * `list` is the site's invoice list answer, `rows` its invoices, `budget` the site's budget or
 * bank credit as a number (null without one).
 */
export function buildSiteMoney(
  list: BankCreditListMeta | null | undefined,
  rows: Invoice[],
  budget: number | null,
): SiteMoney {
  const spentTotal = computeSpentTotal(rows);
  return {
    spentTotal,
    budget: computeBudgetMetrics(
      budget,
      spentTotal,
      list?.funds_released_total ?? 0,
    ),
    // Rule A (po.md §14): the bank credit minus what the server counts as drawn.
    bank: computeBankReleaseMetrics(budget, bankCreditDrawnTotal(list)),
  };
}
