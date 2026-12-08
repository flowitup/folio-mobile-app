import { formatMoney } from "@/lib/format/money";

/** Operator in front of a part after the first: minus is U+2212, as on the web dialog. */
export type ExplainerOp = "+" | "−";

export type ExplainerPartInput = {
  /** Stable id: React key and test id. */
  id: string;
  /** Operator in front of this part; the first part has none. */
  op?: ExplainerOp;
  label: string;
  /** Optional muted line under the label ("1 lần · 22/09/2026", "0 trên 2 khoản"). */
  detail?: string;
  /** The amount as the card's own API answer gives it; null or undefined when it is absent. */
  amount: number | null | undefined;
};

export type ExplainerPart = {
  id: string;
  op?: ExplainerOp;
  label: string;
  detail?: string;
  /** `formatMoney` of the amount: the app's one money format (C6). */
  text: string;
};

export type ExplainerResultInput = {
  label: string;
  /** The signed figure from the same answer, for the check only. */
  amount: number | null | undefined;
  /** The card's own string beside the (i): shown as it is, never formatted again. */
  text: string;
};

export type ExplainerEquation =
  | {
      ok: true;
      parts: ExplainerPart[];
      result: { label: string; text: string };
    }
  | { ok: false };

const isAmount = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const toCents = (euros: number) => Math.round(euros * 100);

/**
 * The equation of an (i) sheet (S3-MOB-13, sprint-3 po.md §17.8): the parts come from the card's
 * own API answer and the result is the card's own string ("không tính lại"). If a part is
 * missing, or the parts do not give the result to the cent, there is no equation: the sheet
 * shows its error state, never an equation with a gap. The sum is a check only and is never
 * printed (no figure is made on the phone, sprint-3 plan §13.1).
 */
export function explainerEquation(
  parts: readonly ExplainerPartInput[],
  result: ExplainerResultInput,
): ExplainerEquation {
  if (parts.length === 0 || !isAmount(result.amount) || !result.text) {
    return { ok: false };
  }
  let cents = 0;
  const shown: ExplainerPart[] = [];
  for (const [index, part] of parts.entries()) {
    if (!isAmount(part.amount)) return { ok: false };
    const op = index === 0 ? undefined : (part.op ?? "+");
    cents += (op === "−" ? -1 : 1) * toCents(part.amount);
    shown.push({
      id: part.id,
      op,
      label: part.label,
      detail: part.detail,
      text: formatMoney(part.amount),
    });
  }
  if (cents !== toCents(result.amount)) return { ok: false };
  return {
    ok: true,
    parts: shown,
    result: { label: result.label, text: result.text },
  };
}
