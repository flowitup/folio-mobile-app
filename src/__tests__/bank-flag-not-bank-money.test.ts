import type {
  BankCreditKind,
  Invoice,
} from "@/features/invoices/invoice-types";
import type { BankCreditMeta } from "@/features/invoices/invoices-api";
import {
  bankCreditDrawnTotal,
  buildDrawSeries,
  canCarryNotBankMoney,
  computeBankReleaseMetrics,
  computeClientPayments,
  computeNotBankMoney,
  isNotBankMoney,
} from "@/lib/dashboard/bank-release-metrics";
import { formatMoney } from "@/lib/format/money";

/**
 * "Không phải tiền NH" (owner card 13:57Z, po.md §14.8; S3-BE-10 contract `dev/bank-flag-contract.md`).
 * Fixtures are shaped like the server's answers: a flagged manual row answers
 * `bank_credit_drawn: false`, and the list meta splits the manual rows into
 * `bank_credit_manual_drawn_*` and `bank_credit_manual_not_bank_*` (the contract's invariants).
 * The phone reads the figure from the meta and never rebuilds it from rows.
 */
const FLAGGED_AT = "2026-12-08T14:50:05+00:00";
let seq = 0;
type Kind = BankCreditKind | "cash_advance" | "orphan";
const release = (
  kind: Kind,
  amount: number,
  date: string,
  opts: { flagged?: boolean; ticked?: boolean } = {},
): Invoice => {
  seq += 1;
  const isClient = kind === "client_payment";
  const manual = kind === "manual" || kind === "orphan";
  const flagged = kind === "manual" && Boolean(opts.flagged);
  return {
    id: `${kind}-${seq}`,
    invoice_number: `${kind}-${seq}`,
    type: "released_funds",
    total_amount: amount,
    issue_date: date,
    is_cash_advance: kind === "cash_advance",
    is_auto_generated: kind !== "manual" && kind !== "cash_advance",
    source_billing_document_id: isClient ? `bd-${seq}` : null,
    refunds_invoice_id: kind === "bank_refund" ? `exp-${seq}` : null,
    bank_credit_kind:
      kind === "cash_advance"
        ? null
        : manual
          ? "manual"
          : (kind as BankCreditKind),
    bank_credit_drawn:
      (manual && !flagged) ||
      kind === "bank_refund" ||
      (isClient && Boolean(opts.ticked)),
    bank_refunded_client_at: isClient && opts.ticked ? FLAGGED_AT : null,
    not_bank_money: flagged,
    not_bank_money_at: flagged ? FLAGGED_AT : null,
    not_bank_money_by: flagged ? "u-owner" : null,
    not_bank_money_by_name: flagged ? "Chủ" : null,
  } as Invoice;
};

/** The list meta of these rows, by the contract's invariants (§7). */
const serverMeta = (rows: Invoice[]) => {
  const sum = (pick: (row: Invoice) => boolean) =>
    Math.round(
      rows.filter(pick).reduce((total, row) => total + row.total_amount, 0) *
        100,
    ) / 100;
  const count = (pick: (row: Invoice) => boolean) => rows.filter(pick).length;
  const manual = (row: Invoice) => row.bank_credit_kind === "manual";
  const notBank = (row: Invoice) => manual(row) && row.not_bank_money === true;
  const client = (row: Invoice) => row.bank_credit_kind === "client_payment";
  const ticked = (row: Invoice) =>
    client(row) && Boolean(row.bank_refunded_client_at);
  const meta = {
    funds_released_total: sum(
      (row) => row.type === "released_funds" && !row.is_cash_advance,
    ),
    bank_credit_drawn_total: sum((row) => row.bank_credit_drawn === true),
    bank_credit_drawn_count: count((row) => row.bank_credit_drawn === true),
    bank_credit_manual_total: sum(manual),
    bank_credit_manual_count: count(manual),
    bank_credit_manual_drawn_total: sum((row) => manual(row) && !notBank(row)),
    bank_credit_manual_drawn_count: count(
      (row) => manual(row) && !notBank(row),
    ),
    bank_credit_manual_not_bank_total: sum(notBank),
    bank_credit_manual_not_bank_count: count(notBank),
    bank_credit_client_payments_total: sum(client),
    bank_credit_client_payments_count: count(client),
    bank_credit_client_payments_refunded_total: sum(ticked),
    bank_credit_client_payments_refunded_count: count(ticked),
  } satisfies BankCreditMeta & { funds_released_total: number };
  // The contract's invariant: manual = manual_drawn + manual_not_bank.
  expect(
    Math.round(
      (meta.bank_credit_manual_drawn_total +
        meta.bank_credit_manual_not_bank_total) *
        100,
    ) / 100,
  ).toBe(meta.bank_credit_manual_total);
  return meta;
};

/** "Chưa giải ngân" as the phone draws it, from the meta only; the bar must agree with it. */
const notYetReleased = (credit: number, rows: Invoice[]) => {
  const meta = serverMeta(rows);
  const bank = computeBankReleaseMetrics(credit, bankCreditDrawnTotal(meta));
  expect(buildDrawSeries(rows).totalDrawn).toBe(meta.bank_credit_drawn_total);
  return { bank, meta };
};

// Vitry as seeded: credit 185 000,00; manual 1 500,00 (VIT-2026-0093); client payments 46 724,55
// and 46 337,13; cash advances 400,00 and 500,00.
const vitry = (flagged = false, ticked = false) => [
  release("manual", 1500, "2026-09-22", { flagged }),
  release("client_payment", 46724.55, "2026-08-28", { ticked }),
  release("client_payment", 46337.13, "2026-10-30", { ticked }),
  release("cash_advance", 400, "2026-09-02"),
  release("cash_advance", 500, "2026-10-02"),
];

describe("Không phải tiền NH (po.md §14.8)", () => {
  it("G10: Vitry with nothing flagged still reads 183 500,00 € and has no breakdown line", () => {
    const { bank, meta } = notYetReleased(185000, vitry());
    expect(formatMoney(bank.remaining)).toBe("183 500,00 €");
    expect(computeNotBankMoney(meta, vitry())).toEqual({ total: 0, count: 0 });
    expect(meta.funds_released_total).toBe(94561.68);
  });

  it("G11: the 1 500,00 € row flagged reads 185 000,00 €; the purse is unchanged; unflagged it is back", () => {
    const rows = vitry(true);
    const { bank, meta } = notYetReleased(185000, rows);
    expect(formatMoney(bank.remaining)).toBe("185 000,00 €");
    expect(bank.pct).toBe(0);
    expect(computeNotBankMoney(meta, rows)).toEqual({ total: 1500, count: 1 });
    // Only the bank figure moves: the purse total counts the row as before.
    expect(meta.funds_released_total).toBe(94561.68);
    expect(meta.bank_credit_manual_total).toBe(1500);
    // No drawn row: no segment, no "largest", no "last" (the W4 headline "chưa giải ngân lần nào").
    const series = buildDrawSeries(rows);
    expect(series.draws).toEqual([]);
    expect(series.largest).toBeNull();
    expect(series.last).toBeNull();
    expect(notYetReleased(185000, vitry(false)).bank.remaining).toBe(183500);
  });

  it("G12: G4 with the manual row flagged reads 100 000,00", () => {
    const rows = [
      release("manual", 10000, "2026-11-02", { flagged: true }),
      release("cash_advance", 500, "2026-11-03"),
    ];
    expect(notYetReleased(100000, rows).bank.remaining).toBe(100000);
  });

  it("G13: the tick and the flag do not touch each other (79 000,00)", () => {
    const rows = [
      release("manual", 10000, "2026-11-02", { flagged: true }),
      release("cash_advance", 500, "2026-11-03"),
      release("bank_refund", 1000, "2026-11-10"),
      release("client_payment", 20000, "2026-11-20", { ticked: true }),
    ];
    const { bank, meta } = notYetReleased(100000, rows);
    expect(bank.remaining).toBe(79000);
    expect(computeClientPayments(meta, rows)).toMatchObject({
      refundedTotal: 20000,
      refundedCount: 1,
    });
  });

  it('G14: a flagged 12 000 above a 10 000 credit is not "Vượt quá"; unflagged it is', () => {
    const flagged = notYetReleased(10000, [
      release("manual", 12000, "2026-11-02", { flagged: true }),
    ]).bank;
    expect(flagged.remaining).toBe(10000);
    expect(flagged.overDrawn).toBe(false);
    const unflagged = notYetReleased(10000, [
      release("manual", 12000, "2026-11-02"),
    ]).bank;
    expect(unflagged.remaining).toBe(-2000);
    expect(unflagged.overDrawn).toBe(true);
  });

  it("G15: only a manual row typed by a user can carry the flag", () => {
    expect(canCarryNotBankMoney(release("manual", 1, "2026-11-01"))).toBe(true);
    for (const kind of [
      "cash_advance",
      "client_payment",
      "bank_refund",
      "orphan",
    ] as const)
      expect(canCarryNotBankMoney(release(kind, 1, "2026-11-01"))).toBe(false);
    for (const type of ["labor", "materials_services", "others"] as const)
      expect(
        canCarryNotBankMoney({
          ...release("manual", 1, "2026-11-01"),
          type,
        } as Invoice),
      ).toBe(false);
    // A flag the server should never send on another row is not read as a flag either.
    expect(
      isNotBankMoney({
        ...release("client_payment", 1, "2026-11-01"),
        not_bank_money: true,
      } as Invoice),
    ).toBe(false);
  });

  it("G19 (po.md): G11, then every client payment ticked, reads 91 938,32 €", () => {
    expect(notYetReleased(185000, vitry(true, true)).bank.remaining).toBe(
      91938.32,
    );
  });

  it("G20 (po.md): one flagged and one unflagged manual row: 95 000,00, one draw, the line reads 10 000,00 € · 1", () => {
    const rows = [
      release("manual", 10000, "2026-11-02", { flagged: true }),
      release("manual", 5000, "2026-11-05"),
      release("cash_advance", 500, "2026-11-03"),
    ];
    const { bank, meta } = notYetReleased(100000, rows);
    expect(bank.remaining).toBe(95000);
    expect(meta.bank_credit_drawn_count).toBe(1);
    expect(buildDrawSeries(rows).draws.map((draw) => draw.amount)).toEqual([
      5000,
    ]);
    expect(computeNotBankMoney(meta, rows)).toEqual({ total: 10000, count: 1 });
  });

  it("G21 (po.md): the flagged row deleted: 95 000,00 still, and no line", () => {
    const rows = [
      release("manual", 5000, "2026-11-05"),
      release("cash_advance", 500, "2026-11-03"),
    ];
    const { bank, meta } = notYetReleased(100000, rows);
    expect(bank.remaining).toBe(95000);
    expect(computeNotBankMoney(meta, rows).count).toBe(0);
  });

  it("TL M2 (G19 of the contract review): both kinds with cents: 47 999,90 €", () => {
    const rows = [
      release("manual", 1234.56, "2026-11-02", { flagged: true }),
      release("manual", 2000.1, "2026-11-05"),
    ];
    const { bank, meta } = notYetReleased(50000, rows);
    expect(formatMoney(bank.remaining)).toBe("47 999,90 €");
    expect(meta.bank_credit_manual_drawn_total).toBe(2000.1);
    expect(meta.bank_credit_manual_not_bank_total).toBe(1234.56);
  });

  it("sums the flagged rows when the meta has no such field (a backend older than S3-BE-10)", () => {
    const rows = vitry(true);
    expect(computeNotBankMoney({}, rows)).toEqual({ total: 1500, count: 1 });
    expect(computeNotBankMoney(undefined, vitry())).toEqual({
      total: 0,
      count: 0,
    });
    // A row without `bank_credit_drawn` (a server older than S3-BE-6, whose rule draws every
    // release but a cash advance): a flagged manual row is still no draw.
    const old = rows.map((row) => {
      const copy = { ...row };
      delete copy.bank_credit_drawn;
      return copy;
    });
    expect(buildDrawSeries(old).draws.map((draw) => draw.kind)).toEqual([
      "client_payment",
      "client_payment",
    ]);
  });
});
