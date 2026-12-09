import type { TFunction } from "i18next";

import { formatMoney } from "@/lib/format/money";

import { explainerEquation } from "./explainer-equation";
import type {
  ExplainerEquation,
  ExplainerPartInput,
} from "./explainer-equation";

/**
 * The (i) sheets of the home hero's spend figures (S3-MOB-13, po.md §11.4 row 7, gate rows 7b and
 * 7c, D2 `phone-explainers`), with the web's words (`explainer.site.*`):
 *
 * - owner and admin, beside "Còn lại để chi": Ngân sách − Đã chi = Còn lại để chi, then what
 *   "Đã chi" is made of, purse by purse;
 * - site manager (no budget), beside "Đã chi": the three purses added, = Đã chi.
 *
 * Every amount is the hero's own figure or a purse of the same list answer
 * (`spent_by_purse_and_type`); nothing is added up from rows here. The purses are checked against
 * "Đã chi" to the cent: a purse missing or one cent apart gives the error state, never a
 * breakdown that is partly guessed (the web's `buildSiteRemainingExplainer`).
 */

/** One purse of the invoice list's `spent_by_purse_and_type`: its own total and count. */
export type PurseSpend = { total: number; count: number };
export type SitePurses = {
  company: PurseSpend;
  personal: PurseSpend;
  unassigned: PurseSpend;
};

/** Euros as a number or a two-decimal string ("87678.50"); anything else is unreadable. */
function readAmount(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && /^-?\d+(\.\d{1,2})?$/.test(value.trim()))
    return Number(value);
  return null;
}

function readPurse(value: unknown): PurseSpend | null {
  if (!value || typeof value !== "object") return null;
  const { total, count } = value as { total?: unknown; count?: unknown };
  const amount = readAmount(total);
  if (
    amount === null ||
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 0
  )
    return null;
  return { total: amount, count };
}

/**
 * The three purses of the list answer's `spent_by_purse_and_type`, as stored. Absent field (an
 * older server), a purse missing or one unreadable total or count: null.
 */
export function pursesFromAnswer(field: unknown): SitePurses | null {
  if (!field || typeof field !== "object" || Array.isArray(field)) return null;
  const f = field as Record<string, unknown>;
  const company = readPurse(f.company);
  const personal = readPurse(f.personal);
  const unassigned = readPurse(f.unassigned);
  return company && personal && unassigned
    ? { company, personal, unassigned }
    : null;
}

/** The two fields of the list answer that make the "Quỹ công ty" purse card's "Đã chi". */
export type CompanyPurseCardMeta = {
  company_spent_total?: number;
  company_cash_advanced_total?: number;
};

/**
 * The "Quỹ công ty" purse card's own "Đã chi" (Chi phí tab): company-paid expenses plus the cash
 * handed out, two fields of the same list answer. One sum in one place: the card prints it and the
 * hero sheet's cash sentence quotes it (TL 00:16Z, PO W4-12: the same figure to the cent). Without
 * `company_spent_total` (an older server) the card passes its own rows' company sum; the sheet
 * passes nothing and gets null, so it prints no cash sentence rather than a second figure.
 */
export function companyPurseCardSpent(
  meta: CompanyPurseCardMeta,
  rowsCompanySpent: number,
): number;
export function companyPurseCardSpent(
  meta: CompanyPurseCardMeta,
): number | null;
export function companyPurseCardSpent(
  meta: CompanyPurseCardMeta,
  rowsCompanySpent?: number,
): number | null {
  const spent = meta.company_spent_total ?? rowsCompanySpent;
  if (typeof spent !== "number") return null;
  return spent + (meta.company_cash_advanced_total ?? 0);
}

export type SiteSpentInput = {
  /** The project's budget; null without one (no "Còn lại để chi", so no owner sheet). */
  budget: number | null;
  /** The hero's own "Đã chi". */
  spent: number;
  /** The hero's own "Còn lại để chi" (budget − spent, as the hero holds it). */
  left: number;
  /** The figure beside the (i), exactly as the hero prints it. */
  figureText: string;
  purses: SitePurses | null;
  /** `company_cash_advanced_total` of the same answer; 0 or null: no cash line. */
  cashAdvanced: number | null;
  /** The "Quỹ công ty" purse card's own "Đã chi" (Chi phí tab); null: no cash line. */
  companyTileSpent: number | null;
  /** "Lương chưa trả" when the caller sees it on the home today; null otherwise (gate 7c). */
  laborUnpaid: number | null;
};

export type SiteSpentExplainer = {
  equation: ExplainerEquation;
  reading: string;
  /** Owner sheet: "Đã chi … gồm" and its purse rows; null on the manager's sheet. */
  madeOf: {
    title: string;
    rows: { id: string; label: string; text: string }[];
  } | null;
  cashLine: string | null;
  wagesLine: string;
};

const NOT_READY = { ok: false } as const;
const toCents = (euros: number) => Math.round(euros * 100);

function pursesMatch(purses: SitePurses, spent: number): boolean {
  return (
    toCents(purses.company.total) +
      toCents(purses.personal.total) +
      toCents(purses.unassigned.total) ===
    toCents(spent)
  );
}

function sideLines(input: SiteSpentInput, t: TFunction) {
  const cashLine =
    input.cashAdvanced !== null &&
    input.cashAdvanced > 0 &&
    input.companyTileSpent !== null
      ? t("explainer.site.cashAdvance", {
          tileSpent: formatMoney(input.companyTileSpent),
          advance: formatMoney(input.cashAdvanced),
          spent: formatMoney(input.spent),
        })
      : null;
  // Gate 7c: the amount only for a caller who sees "Lương chưa trả" today; otherwise the
  // sentence stops after "khi đã trả."
  const wagesLine =
    input.laborUnpaid !== null && input.laborUnpaid > 0
      ? t("explainer.site.wages", { amount: formatMoney(input.laborUnpaid) })
      : t("explainer.site.wagesPaidOnly");
  return { cashLine, wagesLine };
}

/** Owner and admin, beside "Còn lại để chi": Ngân sách − Đã chi = Còn lại để chi. */
export function siteRemainingExplainer(
  input: SiteSpentInput,
  t: TFunction,
): SiteSpentExplainer {
  const { cashLine, wagesLine } = sideLines(input, t);
  const { purses } = input;
  if (input.budget === null || !purses || !pursesMatch(purses, input.spent))
    return {
      equation: NOT_READY,
      reading: "",
      madeOf: null,
      cashLine,
      wagesLine,
    };
  const parts: ExplainerPartInput[] = [
    { id: "budget", label: t("explainer.site.budget"), amount: input.budget },
    {
      id: "spent",
      op: "−",
      label: t("explainer.site.spent"),
      detail: t("explainer.site.spentDetail"),
      amount: input.spent,
    },
  ];
  const equation = explainerEquation(parts, {
    label:
      input.left < 0
        ? t("explainer.site.resultOver")
        : t("explainer.site.resultRemaining"),
    amount: input.left,
    text: input.figureText,
  });
  return {
    equation,
    reading: equation.ok
      ? t("explainer.site.reading", {
          budget: formatMoney(input.budget),
          spent: formatMoney(input.spent),
          result: input.figureText,
        })
      : "",
    madeOf: equation.ok
      ? {
          title: t("explainer.site.madeOf", {
            spent: formatMoney(input.spent),
          }),
          rows: [
            {
              id: "company",
              label: t("explainer.site.purseCompany", {
                count: purses.company.count,
              }),
              text: formatMoney(purses.company.total),
            },
            {
              id: "personal",
              label: t("explainer.site.pursePersonal", {
                count: purses.personal.count,
              }),
              text: formatMoney(purses.personal.total),
            },
            {
              id: "none",
              label: t("explainer.site.purseNone", {
                count: purses.unassigned.count,
              }),
              text: formatMoney(purses.unassigned.total),
            },
          ],
        }
      : null,
    cashLine,
    wagesLine,
  };
}

/** Site manager (no budget), beside "Đã chi": the three purses added, = Đã chi (gate 7c). */
export function siteSpentExplainer(
  input: SiteSpentInput,
  t: TFunction,
): SiteSpentExplainer {
  // PO W5-6 (b): no cash sentence here. It squares the sheet with the "Quỹ công ty" card, which
  // a caller without `project:view_budget` does not have (Chi phí draws the purse cards only
  // with that right), so it would name a box he cannot open (sprint-3 po.md §17.2 rule 7).
  const { wagesLine } = sideLines(input, t);
  const cashLine = null;
  const { purses } = input;
  if (!purses)
    return {
      equation: NOT_READY,
      reading: "",
      madeOf: null,
      cashLine,
      wagesLine,
    };
  const purse = (
    id: string,
    name: string,
    spend: PurseSpend,
  ): ExplainerPartInput => ({
    id,
    label: t(name),
    detail: t("explainer.site.purseCount", { count: spend.count }),
    amount: spend.total,
  });
  const equation = explainerEquation(
    [
      purse("company", "explainer.site.purseCompanyName", purses.company),
      purse("personal", "explainer.site.pursePersonalName", purses.personal),
      purse("none", "explainer.site.purseNoneName", purses.unassigned),
    ],
    {
      label: t("explainer.site.spent"),
      amount: input.spent,
      text: input.figureText,
    },
  );
  return {
    equation,
    reading: equation.ok
      ? t("explainer.site.readingPurses", {
          company: formatMoney(purses.company.total),
          personal: formatMoney(purses.personal.total),
          unassigned: formatMoney(purses.unassigned.total),
          result: input.figureText,
        })
      : "",
    madeOf: null,
    cashLine,
    wagesLine,
  };
}
