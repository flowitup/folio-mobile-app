import type {
  BankCreditKind,
  Invoice,
} from "@/features/invoices/invoice-types";
import type { BankCreditMeta } from "@/features/invoices/invoices-api";
import type { Task } from "@/features/tasks/tasks-api";
import {
  bankCreditDrawnTotal,
  buildDrawSeries,
  computeBankReleaseMetrics,
  computeClientPaid,
  computeClientPayments,
} from "@/lib/dashboard/bank-release-metrics";
import { formatMoney } from "@/lib/format/money";
import { groupAgendaTasks } from "@/lib/dashboard/overview-agenda";
import {
  buildMonthlySpendSeries,
  buildTypeMonthlyBuckets,
  computeBudgetMetrics,
  computeMonthToDateDelta,
  computePendingRefunds,
  computeSpentTotal,
} from "@/lib/dashboard/overview-metrics";

const inv = (
  partial: Partial<Invoice> &
    Pick<Invoice, "id" | "type" | "total_amount" | "issue_date">,
) => ({ invoice_number: partial.id, ...partial }) as Invoice;

const REF = new Date(2026, 8, 4); // 4 Sep 2026

const invoices: Invoice[] = [
  inv({
    id: "a",
    type: "materials_services",
    total_amount: 100,
    issue_date: "2026-09-01",
  }),
  inv({
    id: "b",
    type: "labor",
    total_amount: 50,
    issue_date: "2026-07-20",
    service_month: "2026-08-01",
  }),
  inv({
    id: "c",
    type: "return",
    total_amount: -30,
    issue_date: "2026-09-02",
    refunds_invoice_id: "a",
  }),
  inv({
    id: "d",
    type: "released_funds",
    total_amount: 500,
    issue_date: "2026-06-10",
  }),
  inv({
    id: "e",
    type: "materials_services",
    total_amount: 40,
    issue_date: "2026-08-15",
    paid_by_personal: true,
    refundable_status: "refundable",
  }),
];

describe("overview metrics", () => {
  it("nets returns into their own month and type", () => {
    expect(computeSpentTotal(invoices)).toBe(160);
    const series = buildMonthlySpendSeries(invoices, 6, REF);
    expect(series).toHaveLength(6);
    const sep = series[5];
    expect(sep).toMatchObject({
      key: "2026-09",
      total: 70,
      count: 1,
      credited: -30,
      creditCount: 1,
    });
    expect(series[4]).toMatchObject({ key: "2026-08", total: 90, count: 2 });
    const buckets = buildTypeMonthlyBuckets(invoices, 6, REF);
    expect(buckets.find((b) => b.type === "materials_services")?.total).toBe(
      110,
    );
    expect(buckets.find((b) => b.type === "labor")?.monthly[4].total).toBe(50);
  });

  it("computes budget and pending refunds", () => {
    expect(computeBudgetMetrics(1000, 160, 500)).toMatchObject({
      left: 840,
      pct: 16,
      usesBudget: true,
    });
    expect(computeBudgetMetrics(null, 160, 500)).toMatchObject({
      denominator: 500,
      pct: 32,
    });
    expect(computePendingRefunds(invoices)).toEqual({ count: 1, total: 40 });
  });

  it("measures a budget against every expense, personal included", () => {
    expect(computeBudgetMetrics(1000, 160, 500)).toMatchObject({
      left: 840,
      pct: 16,
    });
  });

  it("compares the running month with the same days of the previous one", () => {
    const rows = [
      inv({
        id: "s1",
        type: "labor",
        total_amount: 100,
        issue_date: "2026-09-05",
      }),
      inv({
        id: "s2",
        type: "labor",
        total_amount: 300,
        issue_date: "2026-09-25",
      }),
      inv({
        id: "o1",
        type: "labor",
        total_amount: 50,
        issue_date: "2026-10-10",
      }),
    ];
    // 16 Oct: 1–16 Oct (50) against 1–16 Sep (100), not all of September (400).
    expect(computeMonthToDateDelta(rows, new Date(2026, 9, 16))).toEqual({
      deltaPct: -50,
      toDay: 16,
    });
    // On the last day the whole months are compared.
    expect(computeMonthToDateDelta(rows, new Date(2026, 9, 31)).deltaPct).toBe(
      -87,
    );
    const buckets = buildTypeMonthlyBuckets(rows, 6, new Date(2026, 9, 16));
    expect(buckets.find((b) => b.type === "labor")?.deltaPct).toBe(-50);
  });

  it("builds the draw ledger", () => {
    expect(computeBankReleaseMetrics(1000, 500)).toMatchObject({
      remaining: 500,
      pct: 50,
    });
    expect(buildDrawSeries(invoices).last?.id).toBe("d");
  });
});

describe("agenda grouping", () => {
  const task = (id: string, due: string | null, status = "todo") =>
    ({ id, due_date: due, status, position: 0 }) as unknown as Task;
  it("groups overdue / today / this week within the caps", () => {
    const groups = groupAgendaTasks(
      [
        task("1", "2026-09-01"),
        task("2", "2026-09-04"),
        task("3", "2026-09-06"),
        task("4", "2026-09-20"),
        task("5", "2026-09-03", "done"),
        task("6", null),
      ],
      new Date(2026, 8, 4),
    );
    expect(groups.map((g) => [g.key, g.tasks.map((t) => t.id)])).toEqual([
      ["overdue", ["1"]],
      ["today", ["2"]],
      ["thisWeek", ["3"]],
    ]);
  });
});

describe("computeClientPaid", () => {
  it("adds up only the releases generated from a facture", () => {
    const rows = [
      inv({
        id: "r-client",
        type: "released_funds",
        total_amount: 8169,
        issue_date: "2026-10-07",
        source_billing_document_id: "bd-1",
      }),
      inv({
        id: "r-bank",
        type: "released_funds",
        total_amount: 5000,
        issue_date: "2026-10-01",
      }),
      inv({
        id: "m-1",
        type: "materials_services",
        total_amount: 300,
        issue_date: "2026-10-02",
        source_billing_document_id: "bd-2",
      }),
    ];
    expect(computeClientPaid(rows)).toBe(8169);
  });

  it("rounds what is left to the cent, as web does", () => {
    // 1 000 − 999,99 is 0,00999999999999 in floating point.
    expect(computeBankReleaseMetrics(1000, 999.99).remaining).toBe(0.01);
    expect(computeBankReleaseMetrics(1000, 1000.01).remaining).toBe(-0.01);
  });
});

/**
 * Bank credit, rule A (owner, 2026-12-08; po.md §14.6 golden cases G1 to G8). The server
 * applies the rule (S3-BE-6): it answers `bank_credit_drawn_total` in the list meta and
 * `bank_credit_kind` / `bank_credit_drawn` on each row. These fixtures are shaped like its
 * answers (contract in sprint-3/dev/backend.md, "Bank tick contract"); `serverMeta` adds them
 * up the way the contract's invariants say, so each case also checks that the bar's segments
 * (buildDrawSeries) add up to the figure.
 */
describe("bank credit, rule A (po.md §14.6)", () => {
  const TICKED_AT = "2026-12-08T12:30:05+00:00";
  let seq = 0;
  type ReleaseKind = BankCreditKind | "cash_advance";
  const release = (
    kind: ReleaseKind,
    amount: number,
    date: string,
    ticked = false,
  ): Invoice => {
    seq += 1;
    const isClient = kind === "client_payment";
    return inv({
      id: `${kind}-${seq}`,
      type: "released_funds",
      total_amount: amount,
      issue_date: date,
      is_cash_advance: kind === "cash_advance",
      source_billing_document_id: isClient ? `bd-${seq}` : null,
      refunds_invoice_id: kind === "bank_refund" ? `exp-${seq}` : null,
      bank_credit_kind: kind === "cash_advance" ? null : kind,
      bank_credit_drawn:
        kind === "manual" || kind === "bank_refund" || (isClient && ticked),
      bank_refunded_client_at: isClient && ticked ? TICKED_AT : null,
      bank_refunded_client_by: isClient && ticked ? "u-owner" : null,
      bank_refunded_client_by_name: isClient && ticked ? "Chủ" : null,
    });
  };
  /** The list meta the server answers for these rows (the contract's invariants). */
  const serverMeta = (rows: Invoice[]) => {
    const sum = (pick: (row: Invoice) => boolean) =>
      Math.round(
        rows.filter(pick).reduce((total, row) => total + row.total_amount, 0) *
          100,
      ) / 100;
    const client = (row: Invoice) => row.bank_credit_kind === "client_payment";
    return {
      funds_released_total: sum(
        (row) => row.type === "released_funds" && !row.is_cash_advance,
      ),
      bank_credit_drawn_total: sum((row) => row.bank_credit_drawn === true),
      bank_credit_client_payments_total: sum(client),
      bank_credit_client_payments_count: rows.filter(client).length,
      bank_credit_client_payments_refunded_total: sum(
        (row) => client(row) && Boolean(row.bank_refunded_client_at),
      ),
      bank_credit_client_payments_refunded_count: rows.filter(
        (row) => client(row) && Boolean(row.bank_refunded_client_at),
      ).length,
    } satisfies BankCreditMeta & { funds_released_total: number };
  };
  /** "Chưa giải ngân" as the phone draws it, from the list meta only. */
  const notYetReleased = (credit: number, rows: Invoice[]) => {
    const meta = serverMeta(rows);
    const bank = computeBankReleaseMetrics(credit, bankCreditDrawnTotal(meta));
    // The bar draws exactly what the figure counts.
    expect(buildDrawSeries(rows).totalDrawn).toBe(meta.bank_credit_drawn_total);
    return bank;
  };

  // Vitry as seeded (lane BE measured it on the scratch copy, 12:15Z): credit 185 000,00; one
  // manual "Giải ngân" of 1 500,00 (22/09); client payments 46 724,55 (28/08) and 46 337,13
  // (30/10), none ticked; two cash advances of 900,00 in all, which are not releases.
  const vitry = (tick: { first?: boolean; second?: boolean } = {}) => [
    release("manual", 1500, "2026-09-22"),
    release("client_payment", 46724.55, "2026-08-28", tick.first),
    release("client_payment", 46337.13, "2026-10-30", tick.second),
    release("cash_advance", 400, "2026-09-02"),
    release("cash_advance", 500, "2026-10-02"),
  ];

  it("G1: Vitry reads 183 500,00 €, no longer the T-01 figure 90 438,32 €", () => {
    const rows = vitry();
    const bank = notYetReleased(185000, rows);
    expect(bank.remaining).toBe(183500);
    expect(formatMoney(bank.remaining)).toBe("183\u202f500,00\u00a0€");
    expect(bank.pct).toBe(1);
    expect(bank.overDrawn).toBe(false);
    // The purse figure "Đã giải ngân" is unchanged: every release but the cash advances.
    expect(serverMeta(rows).funds_released_total).toBe(94561.68);
    // Fed the purse total, the old rule (T-01, 24/11) would still give 90 438,32 €.
    expect(computeBankReleaseMetrics(185000, 94561.68).remaining).toBe(
      90438.32,
    );
    // One segment: the manual release. Unticked client payments are not segments.
    const series = buildDrawSeries(rows);
    expect(series.draws.map((draw) => [draw.kind, draw.amount])).toEqual([
      ["manual", 1500],
    ]);
    expect(series.largest?.amount).toBe(1500);
    expect(series.last?.date).toBe("2026-09-22");
    // "Khách đã trả" keeps every client payment, ticked or not.
    expect(computeClientPayments(serverMeta(rows), rows)).toEqual({
      total: 93061.68,
      count: 2,
      refundedTotal: 0,
      refundedCount: 0,
    });
  });

  it("G2: ticking one client payment takes exactly that payment off; untick gives it back", () => {
    const ticked = notYetReleased(185000, vitry({ second: true }));
    expect(ticked.remaining).toBe(183500 - 46337.13);
    expect(formatMoney(ticked.remaining)).toBe("137\u202f162,87\u00a0€");
    const series = buildDrawSeries(vitry({ second: true }));
    // A ticked client payment sits at its own date, the payment date.
    expect(series.draws.map((draw) => [draw.kind, draw.date])).toEqual([
      ["manual", "2026-09-22"],
      ["client_payment", "2026-10-30"],
    ]);
    expect(series.largest?.kind).toBe("client_payment");
    expect(notYetReleased(185000, vitry()).remaining).toBe(183500);
  });

  it("G3: every client payment ticked gives the old figure back (the two rules meet)", () => {
    const rows = vitry({ first: true, second: true });
    expect(notYetReleased(185000, rows).remaining).toBe(90438.32);
    expect(computeClientPayments(serverMeta(rows), rows)).toMatchObject({
      total: 93061.68,
      refundedTotal: 93061.68,
      refundedCount: 2,
    });
  });

  const g4 = () => [
    release("manual", 10000, "2026-11-02"),
    release("cash_advance", 500, "2026-11-03"),
  ];
  const g5 = () => [...g4(), release("bank_refund", 1000, "2026-11-10")];

  it("G4: a cash advance is not a release", () => {
    expect(notYetReleased(100000, g4()).remaining).toBe(90000);
  });

  it("G5: an expense the bank refunded is drawn", () => {
    expect(notYetReleased(100000, g5()).remaining).toBe(89000);
    expect(buildDrawSeries(g5()).draws.map((draw) => draw.kind)).toEqual([
      "manual",
      "bank_refund",
    ]);
  });

  it("G6: a client payment counts only once ticked", () => {
    const unticked = [...g5(), release("client_payment", 20000, "2026-11-20")];
    const ticked = [
      ...g5(),
      release("client_payment", 20000, "2026-11-20", true),
    ];
    expect(notYetReleased(100000, unticked).remaining).toBe(89000);
    expect(notYetReleased(100000, ticked).remaining).toBe(69000);
  });

  it("G7: the invoice back to unpaid drops the row and its tick; paid again, the new row is unticked", () => {
    // Back to unpaid: the server deletes the client-payment row.
    expect(notYetReleased(100000, g5()).remaining).toBe(89000);
    // Paid again: a new row, not ticked.
    const repaid = [...g5(), release("client_payment", 20000, "2026-12-01")];
    expect(notYetReleased(100000, repaid).remaining).toBe(89000);
  });

  it('G8: drawn above the credit reads "Vượt quá" with the amount over', () => {
    const bank = notYetReleased(10000, [
      release("manual", 12000, "2026-11-02"),
    ]);
    expect(bank.remaining).toBe(-2000);
    expect(bank.overDrawn).toBe(true);
    expect(formatMoney(Math.abs(bank.remaining))).toBe("2\u202f000,00\u00a0€");
  });

  it("reads funds_released_total only from a backend older than S3-BE-6", () => {
    expect(
      bankCreditDrawnTotal({
        funds_released_total: 94561.68,
        bank_credit_drawn_total: 1500,
      }),
    ).toBe(1500);
    // An answer of 0 is a figure, not a missing field.
    expect(
      bankCreditDrawnTotal({
        funds_released_total: 94561.68,
        bank_credit_drawn_total: 0,
      }),
    ).toBe(0);
    expect(bankCreditDrawnTotal({ funds_released_total: 94561.68 })).toBe(
      94561.68,
    );
    expect(bankCreditDrawnTotal(undefined)).toBe(0);
  });

  it("sums the client payments over the rows when the meta is missing", () => {
    const rows = vitry({ first: true });
    expect(computeClientPayments({}, rows)).toEqual({
      total: 93061.68,
      count: 2,
      refundedTotal: 46724.55,
      refundedCount: 1,
    });
    expect(computeClientPaid(rows)).toBe(93061.68);
  });
});
