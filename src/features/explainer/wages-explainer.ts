import type { TFunction } from "i18next";

import { formatDate } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";

import { explainerEquation } from "./explainer-equation";
import type {
  ExplainerEquation,
  ExplainerPartInput,
} from "./explainer-equation";

/** One row of `by_month` of `GET /projects/<id>/labor-owed-workers` (S3-BE-11, oldest first). */
export type WagesMonthRow = {
  /** "YYYY-MM" */
  month: string;
  earned: string;
  paid: string;
  /** The workers' months still due, never netted with another month. */
  owed: string;
  /** Paid beyond what the month earned; it settles no other month. */
  overpaid: string;
};

/** The part of the same answer the Lương list draws its total line "Còn phải trả" from. */
export type WagesAnswer = {
  /** "YYYY-MM-DD", the server's day. */
  as_of: string;
  total_owed: string;
  by_month?: WagesMonthRow[];
};

export type WagesExplainer = {
  equation: ExplainerEquation;
  /** The sentence after "Đọc là:" (gate row 7b, word for word). */
  reading: string;
  /** "Không có trong phép cộng:" sentence, or null when every month with pay is in the sum. */
  notInSum: string | null;
};

/** An amount string of the answer → euros; null when absent or unreadable (no default 0). */
const amountOf = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const cents = (value: string | null | undefined) =>
  Math.round((amountOf(value) ?? 0) * 100);

/** "2026-11" → "11/2026", the month form of sprint-3 po.md §17.2 rule 4. */
const monthText = (month: string) =>
  `${month.slice(5, 7)}/${month.slice(0, 4)}`;

/**
 * The (i) sheet of "Lương chưa trả" (S3-MOB-13; sprint-3 po.md §17.8; sprint-4 po.md §11.4 row 7,
 * gate rows 4b and 7b). One part per month that still owes, oldest first, each the month's own
 * `owed` from the answer; the result is the total line's own string, never formatted again. The
 * running month (the month of `as_of`) carries "đến {ngày}". Months paid in full and overpaid
 * months are not parts: they are named under "Không có trong phép cộng:" (W3-3). Nothing is added
 * or rounded here: `explainerEquation` only checks that the parts give the total to the cent.
 */
export function wagesExplainer(
  answer: WagesAnswer,
  /** The total line's own amount string, as drawn beside the (i). */
  resultText: string,
  t: TFunction,
): WagesExplainer {
  const rows = [...(answer.by_month ?? [])].sort((a, b) =>
    a.month.localeCompare(b.month),
  );
  const running = answer.as_of.slice(0, 7);
  const owing = rows.filter((row) => cents(row.owed) > 0);
  const parts: ExplainerPartInput[] = owing.map((row) => ({
    id: `month-${row.month}`,
    label: t("explainer.wages.monthOwed", { month: monthText(row.month) }),
    detail:
      row.month === running
        ? t("explainer.wages.until", { date: formatDate(answer.as_of) })
        : undefined,
    amount: amountOf(row.owed),
  }));
  const equation = explainerEquation(parts, {
    label: t("explainer.wages.figure"),
    amount: amountOf(answer.total_owed),
    text: resultText,
  });
  const reading = equation.ok
    ? t("explainer.wages.reading", {
        parts: owing
          .map((row) =>
            t("explainer.wages.readingPart", {
              month: monthText(row.month),
              amount: formatMoney(amountOf(row.owed) ?? 0),
            }),
          )
          .join(` ${t("explainer.wages.readingJoin")} `),
        result: resultText,
      })
    : "";
  const notes: string[] = [];
  for (const row of rows) {
    const paidSomething = cents(row.earned) !== 0 || cents(row.paid) !== 0;
    if (cents(row.overpaid) > 0)
      notes.push(
        t("explainer.wages.overpaid", {
          month: monthText(row.month),
          amount: formatMoney(amountOf(row.overpaid) ?? 0),
        }),
      );
    else if (cents(row.owed) === 0 && paidSomething)
      notes.push(
        t("explainer.wages.paidInFull", { month: monthText(row.month) }),
      );
  }
  return {
    equation,
    reading,
    notInSum: notes.length ? notes.join(" ") : null,
  };
}
