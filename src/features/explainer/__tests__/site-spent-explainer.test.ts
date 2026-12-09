import i18n from "@/i18n";
import {
  pursesFromAnswer,
  siteRemainingExplainer,
  siteSpentExplainer,
} from "@/features/explainer/site-spent-explainer";
import type { SiteSpentInput } from "@/features/explainer/site-spent-explainer";
import { formatMoney } from "@/lib/format/money";

/**
 * S3-MOB-13, the (i) of the home hero's spend figures (po.md §11.4 row 7; gate rows 7b, 7c; D2
 * `explainer-con-lai-*`, `explainer-manager-da-chi-*`). Nhà 5 – Vitry on 08/12/2026: budget
 * 185 000,00 €, Đã chi 94 724,30 € = Quỹ công ty 83 khoản 87 678,50 € + Quỹ cá nhân 4 khoản
 * 5 184,60 € + Không thuộc quỹ nào 6 khoản 1 861,20 €, Còn lại để chi 90 275,70 €; 900,00 € of
 * cash advanced, so the company purse card says Đã chi 88 578,50 €; Lương chưa trả 13 750,00 €.
 */
const t = i18n.t.bind(i18n);

// The list answer's field, as the server sends it (strings with two decimals).
const SPENT_BY_PURSE = {
  company: { total: "87678.50", count: 83 },
  personal: { total: "5184.60", count: 4 },
  unassigned: { total: "1861.20", count: 6 },
};

const OWNER: SiteSpentInput = {
  budget: 185000,
  spent: 94724.3,
  left: 90275.7,
  figureText: formatMoney(90275.7),
  purses: pursesFromAnswer(SPENT_BY_PURSE),
  cashAdvanced: 900,
  companyTileSpent: 88578.5,
  laborUnpaid: 13750,
};
const MANAGER: SiteSpentInput = {
  ...OWNER,
  budget: null,
  figureText: formatMoney(94724.3),
};

describe("pursesFromAnswer", () => {
  it("reads the three purses as stored, or nothing when one is missing or unreadable", () => {
    expect(pursesFromAnswer(SPENT_BY_PURSE)).toEqual({
      company: { total: 87678.5, count: 83 },
      personal: { total: 5184.6, count: 4 },
      unassigned: { total: 1861.2, count: 6 },
    });
    expect(pursesFromAnswer(undefined)).toBeNull();
    const { unassigned: _drop, ...two } = SPENT_BY_PURSE;
    expect(pursesFromAnswer(two)).toBeNull();
    expect(
      pursesFromAnswer({
        ...SPENT_BY_PURSE,
        personal: { total: "5184.6x", count: 4 },
      }),
    ).toBeNull();
    expect(
      pursesFromAnswer({
        ...SPENT_BY_PURSE,
        personal: { total: "5184.60", count: 1.5 },
      }),
    ).toBeNull();
  });
});

describe("(i) Còn lại để chi, owner and admin (S3-MOB-13)", () => {
  it("is budget minus spent, ends on the hero's string and reads as the gate's sentence", () => {
    const sheet = siteRemainingExplainer(OWNER, t);
    expect(sheet.equation).toEqual({
      ok: true,
      parts: [
        {
          id: "budget",
          op: undefined,
          label: "Ngân sách",
          detail: undefined,
          text: formatMoney(185000),
        },
        {
          id: "spent",
          op: "−",
          label: "Đã chi",
          detail: "mọi khoản, cả tiền cá nhân",
          text: formatMoney(94724.3),
        },
      ],
      result: { label: "Còn lại để chi", text: OWNER.figureText },
    });
    // Gate 7b, after the label "Đọc là:" the sheet draws itself.
    expect(sheet.reading).toBe(
      `ngân sách ${formatMoney(185000)} trừ đã chi ${formatMoney(94724.3)}, bằng ${formatMoney(90275.7)}.`,
    );
    expect(sheet.madeOf).toEqual({
      title: `Đã chi ${formatMoney(94724.3)} gồm`,
      rows: [
        {
          id: "company",
          label: "Quỹ công ty · 83 khoản",
          text: formatMoney(87678.5),
        },
        {
          id: "personal",
          label: "Quỹ cá nhân · 4 khoản",
          text: formatMoney(5184.6),
        },
        {
          id: "none",
          label: "Không thuộc quỹ nào · 6 khoản",
          text: formatMoney(1861.2),
        },
      ],
    });
    expect(sheet.cashLine).toBe(
      `Ô “Quỹ công ty” ghi Đã chi ${formatMoney(88578.5)} vì có thêm ${formatMoney(900)} tiền mặt ứng trước. Tiền mặt ứng trước chưa thành khoản chi nên không nằm trong ${formatMoney(94724.3)}.`,
    );
    expect(sheet.wagesLine).toBe(
      `Lương chỉ tính vào “Đã chi” khi đã trả. Lương chưa trả ${formatMoney(13750)} chưa nằm trong số này.`,
    );
  });

  it("over the budget: the result is named “Vượt ngân sách” and stays the hero's string", () => {
    const over = {
      ...OWNER,
      budget: 90000,
      left: -4724.3,
      figureText: formatMoney(-4724.3),
    };
    const sheet = siteRemainingExplainer(over, t);
    expect(sheet.equation.ok && sheet.equation.result).toEqual({
      label: "Vượt ngân sách",
      text: formatMoney(-4724.3),
    });
  });

  it("shows the error state when the purses miss “Đã chi” by a cent, are absent, or there is no budget", () => {
    const cent = pursesFromAnswer({
      ...SPENT_BY_PURSE,
      unassigned: { total: "1861.21", count: 6 },
    });
    for (const input of [
      { ...OWNER, purses: cent },
      { ...OWNER, purses: null },
      { ...OWNER, budget: null },
      { ...OWNER, left: 90275.71 },
    ]) {
      const sheet = siteRemainingExplainer(input, t);
      expect(sheet.equation).toEqual({ ok: false });
      expect(sheet.reading).toBe("");
      expect(sheet.madeOf).toBeNull();
    }
  });

  it("no cash line without a cash advance or the card's figure; the wages line stops after “khi đã trả.” without the figure", () => {
    const sheet = siteRemainingExplainer(
      { ...OWNER, cashAdvanced: 0, laborUnpaid: null },
      t,
    );
    expect(sheet.cashLine).toBeNull();
    expect(sheet.wagesLine).toBe("Lương chỉ tính vào “Đã chi” khi đã trả.");
    expect(
      siteRemainingExplainer({ ...OWNER, companyTileSpent: null }, t).cashLine,
    ).toBeNull();
  });
});

describe("(i) Đã chi, site manager (S3-MOB-13, gate 7c)", () => {
  it("adds the three purses, ends on the hero's string and reads as the gate's sentence", () => {
    const sheet = siteSpentExplainer(MANAGER, t);
    expect(sheet.equation).toEqual({
      ok: true,
      parts: [
        {
          id: "company",
          op: undefined,
          label: "Quỹ công ty",
          detail: "83 khoản",
          text: formatMoney(87678.5),
        },
        {
          id: "personal",
          op: "+",
          label: "Quỹ cá nhân",
          detail: "4 khoản",
          text: formatMoney(5184.6),
        },
        {
          id: "none",
          op: "+",
          label: "Không thuộc quỹ nào",
          detail: "6 khoản",
          text: formatMoney(1861.2),
        },
      ],
      result: { label: "Đã chi", text: formatMoney(94724.3) },
    });
    expect(sheet.reading).toBe(
      `quỹ công ty ${formatMoney(87678.5)} cộng quỹ cá nhân ${formatMoney(5184.6)} cộng không thuộc quỹ nào ${formatMoney(1861.2)}, bằng ${formatMoney(94724.3)}.`,
    );
    // No budget, no "Còn lại để chi", no purse legend repeating the boxes (gate 7c).
    expect(sheet.madeOf).toBeNull();
    expect(JSON.stringify(sheet)).not.toMatch(/Ngân sách|Còn lại để chi/);
    // PO W5-6 (b): he has no "Quỹ công ty" card, so no sentence about it.
    expect(sheet.cashLine).toBeNull();
  });

  it("draws a purse of 0,00 € as a part, never drops it", () => {
    const sheet = siteSpentExplainer(
      {
        ...MANAGER,
        spent: 89539.7,
        figureText: formatMoney(89539.7),
        purses: pursesFromAnswer({
          ...SPENT_BY_PURSE,
          personal: { total: "0.00", count: 0 },
        }),
      },
      t,
    );
    expect(sheet.equation.ok && sheet.equation.parts[1]).toEqual({
      id: "personal",
      op: "+",
      label: "Quỹ cá nhân",
      detail: "0 khoản",
      text: formatMoney(0),
    });
  });

  it("shows the error state when the purses do not give “Đã chi” to the cent", () => {
    const sheet = siteSpentExplainer({ ...MANAGER, spent: 94724.31 }, t);
    expect(sheet.equation).toEqual({ ok: false });
    expect(sheet.reading).toBe("");
  });

  it("keeps the words out of “không cộng” in every new Vietnamese text", () => {
    const site = (
      i18n.getResourceBundle("vi", "translation") as {
        explainer: { site: Record<string, string> };
      }
    ).explainer.site;
    for (const value of Object.values(site))
      expect(value.toLowerCase()).not.toContain("không cộng");
  });
});
