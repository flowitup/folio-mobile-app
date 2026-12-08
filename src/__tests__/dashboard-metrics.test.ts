import type { Invoice } from "@/features/invoices/invoice-types";
import type { Task } from "@/features/tasks/tasks-api";
import {
  buildDrawSeries,
  computeBankReleaseMetrics,
  computeClientPaid,
} from "@/lib/dashboard/bank-release-metrics";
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

  // Owner's call, 2026-11-24: bank credit left = credit − ALL released funds, the
  // automatic "client paid" releases included (web and the API count them the same way).
  it("counts the client's facture payment against the bank credit like any release", () => {
    const releasedByClientOnly = 8169;
    const bank = computeBankReleaseMetrics(25000, releasedByClientOnly);
    expect(bank.remaining).toBe(16831);
  });

  it("gives the web and API figure for Nhà 5 – Vitry, on the cent", () => {
    // funds_released_total: 46 724,55 + 46 337,13 paid by the client on factures
    // + 1 500 drawn from the bank (the API leaves cash advances out of it).
    const bank = computeBankReleaseMetrics(185000, 94561.68);
    expect(bank.remaining).toBe(90438.32);
    expect(bank.pct).toBe(51);
  });

  it("rounds what is left to the cent, as web does", () => {
    // 1 000 − 999,99 is 0,00999999999999 in floating point.
    expect(computeBankReleaseMetrics(1000, 999.99).remaining).toBe(0.01);
    expect(computeBankReleaseMetrics(1000, 1000.01).remaining).toBe(-0.01);
  });
});
