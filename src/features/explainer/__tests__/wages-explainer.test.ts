import i18n from "@/i18n";
import { wagesExplainer } from "@/features/explainer/wages-explainer";
import type { WagesAnswer } from "@/features/explainer/wages-explainer";
import { formatMoney } from "@/lib/format/money";

/**
 * S3-MOB-13, the (i) of "Lương chưa trả" on the Lương list (po.md §11.4 row 7; gate rows 4b,
 * 7b; W3-3). Nhà 5 – Vitry on 08/12/2026: 11/2026 8 717,50 € + 12/2026 5 032,50 € =
 * 13 750,00 €; 09/2026 paid in full, 10/2026 overpaid 500,00 €.
 */
const t = i18n.t.bind(i18n);
const CARD = formatMoney(13750); // the total line's own string beside the (i)

const VITRY: WagesAnswer = {
  as_of: "2026-12-08",
  total_owed: "13750.00",
  // Newest first on purpose: the sheet lists the months oldest first.
  by_month: [
    {
      month: "2026-12",
      earned: "5032.50",
      paid: "0.00",
      owed: "5032.50",
      overpaid: "0.00",
    },
    {
      month: "2026-11",
      earned: "22662.50",
      paid: "13945.00",
      owed: "8717.50",
      overpaid: "0.00",
    },
    {
      month: "2026-10",
      earned: "26145.00",
      paid: "26645.00",
      owed: "0.00",
      overpaid: "500.00",
    },
    {
      month: "2026-09",
      earned: "25212.50",
      paid: "25212.50",
      owed: "0.00",
      overpaid: "0.00",
    },
  ],
};

beforeAll(() => i18n.changeLanguage("vi"));

describe("wagesExplainer (Lương chưa trả)", () => {
  it("gives one part per month that still owes, oldest first, from the answer's own `owed`", () => {
    const sheet = wagesExplainer(VITRY, CARD, t);
    expect(sheet.equation.ok).toBe(true);
    if (!sheet.equation.ok) return;
    expect(sheet.equation.parts).toEqual([
      {
        id: "month-2026-11",
        op: undefined,
        label: "Tháng 11/2026 · còn nợ",
        detail: undefined,
        text: formatMoney(8717.5),
      },
      {
        id: "month-2026-12",
        op: "+",
        label: "Tháng 12/2026 · còn nợ",
        detail: "đến 08/12/2026",
        text: formatMoney(5032.5),
      },
    ]);
    // The result is the line's own string and the figure's name, never formatted again.
    expect(sheet.equation.result).toEqual({
      label: "Lương chưa trả",
      text: CARD,
    });
  });

  it("reads the gate's sentence word for word (row 7b)", () => {
    expect(wagesExplainer(VITRY, CARD, t).reading).toBe(
      `còn nợ tháng 11/2026 ${formatMoney(8717.5)} cộng còn nợ tháng 12/2026 ${formatMoney(5032.5)}, bằng ${formatMoney(13750)}. Mỗi thợ, mỗi tháng tính riêng.`,
    );
  });

  it("names the months outside the sum under “Không có trong phép cộng:” (W3-3)", () => {
    expect(wagesExplainer(VITRY, CARD, t).notInSum).toBe(
      `09/2026 đã trả đủ. 10/2026 trả dư ${formatMoney(500)}: tiền trả dư của một tháng không trừ vào nợ của tháng khác, nên không làm số này nhỏ đi.`,
    );
    expect(t("explainer.notInSum")).toBe("Không có trong phép cộng:");
    // §17.2 rule 6: no new Vietnamese text says "không cộng".
    expect(
      JSON.stringify(i18n.getResource("vi", "translation", "explainer")),
    ).not.toMatch(/không cộng/i);
  });

  it("has no note when every month with pay still owes", () => {
    const sheet = wagesExplainer(
      { ...VITRY, total_owed: "8717.50", by_month: [VITRY.by_month![1]] },
      formatMoney(8717.5),
      t,
    );
    expect(sheet.equation.ok).toBe(true);
    expect(sheet.notInSum).toBeNull();
  });

  it("gives no equation when the parts do not give the line's figure to the cent", () => {
    const sheet = wagesExplainer({ ...VITRY, total_owed: "13750.01" }, CARD, t);
    expect(sheet.equation.ok).toBe(false);
    expect(sheet.reading).toBe("");
  });

  it("gives no equation on an answer without `by_month` (error state, never a figure)", () => {
    const sheet = wagesExplainer(
      { as_of: "2026-12-08", total_owed: "13750.00" },
      CARD,
      t,
    );
    expect(sheet.equation.ok).toBe(false);
  });
});
