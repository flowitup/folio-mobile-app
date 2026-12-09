import i18n from "@/i18n";
import { formatMoney } from "@/lib/format/money";

import { bankRemainingSheet, buildBankExplainer } from "../bank-explainer";
import type { BankExplainerMeta, BankExplainerRow } from "../bank-explainer";

const t = i18n.t.bind(i18n);

/**
 * "Chưa giải ngân" on Nhà 5 – Vitry, as D2's `explainer-chua-giai-ngan-*` draws it: credit
 * 185 000,00 € − Giải ngân 1 500,00 € (1 lần · 22/09/2026) − Ngân hàng hoàn chi phí 0,00 € −
 * Khách trả đã đánh dấu 0,00 € (0 trên 2 khoản) = 183 500,00 €; not deducted: 93 061,68 € khách
 * đã trả (2 hóa đơn, 28/08/2026 và 30/10/2026).
 */
const VITRY: BankExplainerMeta = {
  funds_released_total: 1500,
  bank_credit_drawn_total: 1500,
  bank_credit_manual_drawn_total: 1500,
  bank_credit_manual_drawn_count: 1,
  bank_credit_bank_refund_total: 0,
  bank_credit_bank_refund_count: 0,
  bank_credit_client_payments_total: 93061.68,
  bank_credit_client_payments_count: 2,
  bank_credit_client_payments_refunded_total: 0,
  bank_credit_client_payments_refunded_count: 0,
  bank_credit_manual_not_bank_total: 0,
  bank_credit_manual_not_bank_count: 0,
};

const row = (
  issue_date: string,
  invoice_number: string,
  kind: BankExplainerRow["bank_credit_kind"],
  drawn: boolean,
  not_bank_money = false,
): BankExplainerRow => ({
  issue_date,
  invoice_number,
  bank_credit_kind: kind,
  bank_credit_drawn: drawn,
  not_bank_money,
});

const ROWS: BankExplainerRow[] = [
  row("2026-10-30", "GN-0003", "client_payment", false),
  row("2026-09-22", "GN-0001", "manual", true),
  row("2026-08-28", "GN-0002", "client_payment", false),
  // An expense row: no bank kind, never read.
  row("2026-11-02", "INV-0042", null, false),
];

describe("buildBankExplainer (Chưa giải ngân, S3-MOB-13)", () => {
  it("gives Vitry's four parts, the home's figure to the cent and the dates of each part", () => {
    const model = buildBankExplainer(185000, VITRY, ROWS);
    expect(model).toEqual({
      status: "ready",
      parts: {
        creditCents: 18500000,
        manualCents: 150000,
        manualCount: 1,
        manualDates: ["2026-09-22"],
        bankRefundCents: 0,
        bankRefundCount: 0,
        clientTickedCents: 0,
        clientTickedCount: 0,
        clientCount: 2,
        clientUntickedCents: 9306168,
        clientUntickedCount: 2,
        clientUntickedDates: ["2026-08-28", "2026-10-30"],
        notBank: null,
        resultCents: 18350000,
        overDrawn: false,
      },
    });
  });

  it("a marked client payment is deducted; the unmarked one stays in the note", () => {
    const meta = {
      ...VITRY,
      bank_credit_drawn_total: 1500 + 40000,
      bank_credit_client_payments_refunded_total: 40000,
      bank_credit_client_payments_refunded_count: 1,
    };
    const rows = ROWS.map((r) =>
      r.invoice_number === "GN-0002" ? { ...r, bank_credit_drawn: true } : r,
    );
    const model = buildBankExplainer(185000, meta, rows);
    if (model.status !== "ready") throw new Error(model.reason);
    expect(model.parts.clientTickedCents).toBe(4000000);
    expect(model.parts.clientUntickedCents).toBe(9306168 - 4000000);
    expect(model.parts.clientUntickedCount).toBe(1);
    expect(model.parts.clientUntickedDates).toEqual(["2026-10-30"]);
    expect(model.parts.resultCents).toBe(18500000 - 150000 - 4000000);
  });

  it("a release flagged “Không phải tiền NH” is apart (G11), never deducted", () => {
    const meta = {
      ...VITRY,
      funds_released_total: 1500 + 250,
      bank_credit_manual_not_bank_total: 250,
      bank_credit_manual_not_bank_count: 1,
    };
    const rows = [...ROWS, row("2026-11-20", "GN-0004", "manual", false, true)];
    const model = buildBankExplainer(185000, meta, rows);
    if (model.status !== "ready") throw new Error(model.reason);
    expect(model.parts.notBank).toEqual({ cents: 25000, count: 1 });
    expect(model.parts.manualDates).toEqual(["2026-09-22"]);
    expect(model.parts.resultCents).toBe(18350000);
  });

  it("drawn above the credit: the figure is below zero and says so", () => {
    const meta = {
      ...VITRY,
      bank_credit_drawn_total: 190000,
      bank_credit_manual_drawn_total: 190000,
    };
    const model = buildBankExplainer(185000, meta, ROWS);
    if (model.status !== "ready") throw new Error(model.reason);
    expect(model.parts.resultCents).toBe(-500000);
    expect(model.parts.overDrawn).toBe(true);
  });

  it("no date rather than a wrong one when the rows do not match the count", () => {
    const model = buildBankExplainer(
      185000,
      VITRY,
      ROWS.filter((r) => r.invoice_number !== "GN-0003"),
    );
    if (model.status !== "ready") throw new Error(model.reason);
    expect(model.parts.clientUntickedDates).toBeNull();
    expect(model.parts.manualDates).toEqual(["2026-09-22"]);
  });

  it("error state when a part is missing: an older server, no credit, no answer", () => {
    const { bank_credit_bank_refund_total: _drop, ...older } = VITRY;
    expect(buildBankExplainer(185000, older, ROWS)).toEqual({
      status: "error",
      reason: "missing",
    });
    expect(buildBankExplainer(0, VITRY, ROWS)).toEqual({
      status: "error",
      reason: "missing",
    });
    expect(buildBankExplainer(null, VITRY, ROWS)).toEqual({
      status: "error",
      reason: "missing",
    });
    expect(buildBankExplainer(185000, undefined, ROWS)).toEqual({
      status: "error",
      reason: "missing",
    });
  });

  it("error state when the parts do not give the home's figure to the cent", () => {
    const meta = { ...VITRY, bank_credit_drawn_total: 1500.01 };
    expect(buildBankExplainer(185000, meta, ROWS)).toEqual({
      status: "error",
      reason: "mismatch",
    });
  });
});

describe("bankRemainingSheet (the words of D2's `explainer-chua-giai-ngan-*`)", () => {
  it("prints Vitry's sheet word for word, the result being the home's own string", () => {
    const figure = formatMoney(183500);
    const sheet = bankRemainingSheet(
      buildBankExplainer(185000, VITRY, ROWS),
      figure,
      t,
    );
    if (!sheet.equation.ok) throw new Error("no equation");
    expect(
      sheet.equation.parts.map((p) => [p.op ?? "", p.label, p.detail, p.text]),
    ).toEqual([
      ["", "Tín dụng ngân hàng", undefined, formatMoney(185000)],
      ["−", "Giải ngân", "1 lần · 22/09/2026", formatMoney(1500)],
      ["−", "Ngân hàng hoàn chi phí", "chưa có lần nào", formatMoney(0)],
      [
        "−",
        "Khách trả, đã đánh dấu “Ngân hàng đã hoàn cho khách”",
        "0 trên 2 khoản",
        formatMoney(0),
      ],
    ]);
    expect(sheet.equation.result).toEqual({
      label: "Chưa giải ngân",
      text: figure,
    });
    expect(sheet.reading).toBe(
      `tín dụng ${formatMoney(185000)} trừ giải ngân ${formatMoney(1500)}, trừ ngân hàng hoàn chi phí ${formatMoney(0)}, trừ khách trả đã đánh dấu ${formatMoney(0)}, bằng ${figure}.`,
    );
    expect(sheet.cashLine).toBe(
      "Tiền mặt ứng trước không phải giải ngân nên không bị trừ.",
    );
    expect(sheet.notDeducted).toBe(
      `${formatMoney(93061.68)} khách đã trả (2 hóa đơn, 28/08/2026 và 30/10/2026), vì chưa khoản nào được đánh dấu “Ngân hàng đã hoàn cho khách”. Đánh dấu một khoản thì số này giảm đúng bằng khoản đó; bỏ đánh dấu thì số trở lại.`,
    );
    expect(sheet.notBankLine).toBeNull();
    expect(sheet.seeReleases).toBe("Xem 1 lần giải ngân");
    expect(sheet.seeClientPayments).toBe("Xem 2 khoản khách trả");
  });

  it("G11: a flagged release adds its line to the note; dates go when the rows do not match", () => {
    const meta = {
      ...VITRY,
      funds_released_total: 1750,
      bank_credit_manual_not_bank_total: 250,
      bank_credit_manual_not_bank_count: 1,
    };
    const sheet = bankRemainingSheet(
      buildBankExplainer(
        185000,
        meta,
        ROWS.filter((r) => r.invoice_number !== "GN-0003"),
      ),
      formatMoney(183500),
      t,
    );
    expect(sheet.notBankLine).toBe(
      `Không phải tiền NH: ${formatMoney(250)} · 1 khoản`,
    );
    expect(sheet.notDeducted).toMatch(/^.+ khách đã trả \(2 hóa đơn\), vì /);
  });

  it("the error state gives no words and no equation", () => {
    const sheet = bankRemainingSheet(
      buildBankExplainer(
        185000,
        { ...VITRY, bank_credit_drawn_total: 1500.01 },
        ROWS,
      ),
      formatMoney(183499.99),
      t,
    );
    expect(sheet.equation.ok).toBe(false);
    expect(sheet.reading).toBe("");
    expect(sheet.notDeducted).toBeNull();
    expect(sheet.seeReleases).toBeNull();
  });
});
