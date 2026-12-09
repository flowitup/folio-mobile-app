import type { Invoice } from "@/features/invoices/invoice-types";
import { computeSpentTotal } from "@/lib/dashboard/overview-metrics";
import {
  barShare,
  buildExpenseCharts,
  columnSegments,
  pursesByTypeFromAnswer,
  shareOfTotal,
  topSuppliers,
} from "@/lib/invoices/expense-charts";
import { groupInvoicesByMonth } from "@/lib/invoices/group-invoices-by-month";

const inv = (
  partial: Partial<Invoice> &
    Pick<Invoice, "id" | "type" | "total_amount" | "issue_date">,
) =>
  ({
    invoice_number: partial.id,
    recipient_name: "",
    service_month: null,
    ...partial,
  }) as Invoice;

const REF = new Date(2026, 11, 9); // 9 Dec 2026, the drawing's day

const rows: Invoice[] = [
  // Wages of September paid in October: the month of work.
  inv({
    id: "wage",
    type: "labor",
    total_amount: 1000,
    issue_date: "2026-10-02",
    service_month: "2026-09-01",
    paid_by_company: true,
  }),
  inv({
    id: "mat",
    type: "materials_services",
    total_amount: 200.1,
    issue_date: "2026-11-15",
    recipient_name: "Point P",
    paid_by_company: true,
  }),
  // A return lowers its own month and the type it refunds; it is not an expense.
  inv({
    id: "ret",
    type: "return",
    total_amount: -50.05,
    issue_date: "2026-11-20",
    refunds_invoice_id: "mat",
  }),
  // Money in from the bank is never spend; a cash advance is listed under "Khác" in the ledger.
  inv({
    id: "rel",
    type: "released_funds",
    total_amount: 5000,
    issue_date: "2026-10-01",
  }),
  inv({
    id: "cash",
    type: "released_funds",
    total_amount: 300,
    issue_date: "2026-11-03",
    is_cash_advance: true,
  }),
  // Paid by a person: waits for the company AND for the bank (both queues).
  inv({
    id: "own",
    type: "materials_services",
    total_amount: 120.4,
    issue_date: "2026-12-03",
    recipient_name: "Cedeo",
    paid_by_personal: true,
    refundable_status: "refundable",
  }),
  // The company has paid it back; the bank has not: the bank queue only.
  inv({
    id: "back",
    type: "materials_services",
    total_amount: 80,
    issue_date: "2026-12-04",
    recipient_name: "Point P",
    paid_by_personal: true,
    refundable_status: "refunded",
    refunded_by: "company",
  }),
  // 0,1 + 0,2 is 0,30000000000000004 in floats: the charts show cents.
  inv({
    id: "o1",
    type: "others",
    total_amount: 0.1,
    issue_date: "2026-12-03",
  }),
  inv({
    id: "o2",
    type: "others",
    total_amount: 0.2,
    issue_date: "2026-12-05",
  }),
];

describe("buildExpenseCharts (Chi phí › Biểu đồ, Sprint 5)", () => {
  const charts = buildExpenseCharts(rows, REF);

  it("draws every month from the first expense to today, wages in the month of work", () => {
    expect(charts.months.map((m) => m.key)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(charts.months.map((m) => m.total)).toEqual([1000, 0, 150.05, 200.7]);
    // A return lowers November's sum and adds nothing to its count.
    expect(charts.months.map((m) => m.count)).toEqual([1, 0, 1, 4]);
    expect(charts.months[3].byType).toEqual({
      labor: 0,
      materials_services: 200.4,
      others: 0.3,
    });
  });

  it("adds up to the site's spend to the cent, and to its expenses", () => {
    expect(charts.total).toBe(computeSpentTotal(rows));
    expect(charts.total).toBe(1350.75);
    expect(charts.count).toBe(6);
    const cents = (n: number) => Math.round(n * 100);
    expect(charts.months.reduce((s, m) => s + cents(m.total), 0)).toBe(
      cents(charts.total),
    );
    expect(charts.months.reduce((n, m) => n + m.count, 0)).toBe(charts.count);
    expect(charts.byType.reduce((s, r) => s + cents(r.total), 0)).toBe(
      cents(charts.total),
    );
    expect(charts.byType).toEqual([
      { type: "labor", total: 1000, count: 1 },
      { type: "materials_services", total: 350.45, count: 3 },
      { type: "others", total: 0.3, count: 2 },
    ]);
  });

  it("shows for a month what the ledger heads that month with (owner's rule)", () => {
    const ledger = groupInvoicesByMonth(rows);
    for (const month of charts.months) {
      const group = ledger.find((g) => g.monthKey === month.key);
      expect(Math.round(month.total * 100)).toBe(
        Math.round((group?.expenseSubtotal ?? 0) * 100),
      );
      // The ledger's caption counts "khoản chi" the same way: its rows less the returns.
      expect(month.count).toBe(
        (group?.expenseCount ?? 0) - (group?.returnCount ?? 0),
      );
    }
  });

  it("keeps the two refund queues apart: an expense can wait in both", () => {
    expect(charts.companyRefund).toEqual({ count: 1, total: 120.4 });
    expect(charts.bankRefund).toEqual({ count: 2, total: 200.4 });
    // Nothing in the answer is their sum.
    expect(JSON.stringify(charts)).not.toContain("320.8");
  });

  it("counts the cash advances the ledger lists under Khác, without spending them", () => {
    expect(charts.cashAdvanceCount).toBe(1);
  });

  it("extends to a month of work that is after today", () => {
    const ahead = buildExpenseCharts(
      [
        ...rows,
        inv({
          id: "jan",
          type: "labor",
          total_amount: 10,
          issue_date: "2026-12-09",
          service_month: "2027-01-01",
        }),
      ],
      REF,
    );
    expect(ahead.months.map((m) => m.key).slice(-2)).toEqual([
      "2026-12",
      "2027-01",
    ]);
  });

  it("is empty with no expense and no return: no axes to draw", () => {
    const none = buildExpenseCharts([rows[3]], REF);
    expect(none.empty).toBe(true);
    expect(none.total).toBe(0);
    expect(none.months.map((m) => m.key)).toEqual(["2026-12"]);
    expect(charts.empty).toBe(false);
  });
});

describe("buildExpenseCharts · one year (owner, 09/12/2026)", () => {
  // The same site with a first expense in 2025 and a return of January 2026 that refunds it.
  const twoYears: Invoice[] = [
    inv({
      id: "old",
      type: "others",
      total_amount: 400,
      issue_date: "2025-11-10",
      paid_by_company: true,
    }),
    inv({
      id: "old-mat",
      type: "materials_services",
      total_amount: 90,
      issue_date: "2025-12-01",
      recipient_name: "Point P",
      paid_by_company: true,
    }),
    inv({
      id: "old-ret",
      type: "return",
      total_amount: -100,
      issue_date: "2026-01-08",
      refunds_invoice_id: "old",
    }),
    inv({
      id: "old-cash",
      type: "released_funds",
      total_amount: 50,
      issue_date: "2025-11-12",
      is_cash_advance: true,
    }),
    ...rows,
  ];
  const all = buildExpenseCharts(twoYears, REF);
  const y2026 = buildExpenseCharts(twoYears, REF, undefined, "2026");
  const y2025 = buildExpenseCharts(twoYears, REF, undefined, "2025");

  it("is every month since the first expense by default, and lists the years that hold rows", () => {
    expect(all.period).toBe("all");
    expect(all.years).toEqual(["2026", "2025"]);
    expect(all.months[0].key).toBe("2025-11");
    expect(all.months).toHaveLength(14);
    expect(all.lastMonthKey).toBe("2026-12");
  });

  it("shows a year as its twelve months, January to December, the empty ones at 0", () => {
    expect(y2026.period).toBe("2026");
    expect(y2026.months.map((m) => m.key)).toEqual(
      Array.from(
        { length: 12 },
        (_, i) => `2026-${String(i + 1).padStart(2, "0")}`,
      ),
    );
    expect(y2026.months.map((m) => m.total)).toEqual([
      -100, 0, 0, 0, 0, 0, 0, 0, 1000, 0, 150.05, 200.7,
    ]);
    expect(y2026.months.map((m) => m.count)).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 4,
    ]);
    expect(y2025.months.map((m) => m.total)).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 400, 90,
    ]);
  });

  it("splits the site's spend between its years to the cent: nothing lost, nothing twice", () => {
    expect(y2026.total).toBe(1250.75);
    expect(y2025.total).toBe(490);
    expect(Math.round((y2026.total + y2025.total) * 100) / 100).toBe(all.total);
    expect(y2026.count + y2025.count).toBe(all.count);
  });

  it("makes the type, purse and seller cards follow the year", () => {
    // The return of January 2026 lowers "Khác", the type it refunds, though that row is of 2025.
    expect(y2026.byType).toEqual([
      { type: "labor", total: 1000, count: 1 },
      { type: "materials_services", total: 350.45, count: 3 },
      { type: "others", total: -99.7, count: 2 },
    ]);
    const purseTotal = (charts: typeof y2026) =>
      Math.round(charts.purses.reduce((sum, p) => sum + p.total, 0) * 100) /
      100;
    expect(purseTotal(y2026)).toBe(y2026.total);
    expect(purseTotal(y2025)).toBe(y2025.total);
    expect(
      y2026.purses.reduce((n, p) => n + p.count, 0) +
        y2025.purses.reduce((n, p) => n + p.count, 0),
    ).toBe(all.count);
    // "Point P" of 2025 (90,00) is not in 2026's list.
    expect(y2026.suppliers.find((s) => s.name === "Point P")?.total).toBe(
      280.1,
    );
    expect(y2025.suppliers).toEqual([{ name: "Point P", total: 90, count: 1 }]);
    expect(y2026.cashAdvanceCount).toBe(1);
    expect(y2025.cashAdvanceCount).toBe(1);
  });

  it("keeps what waits today whatever the year: the two refund figures are not of a period", () => {
    expect(y2025.companyRefund).toEqual(all.companyRefund);
    expect(y2025.bankRefund).toEqual(all.bankRefund);
  });

  it("a site inside one year shows the same figures by year and since the first expense", () => {
    const whole = buildExpenseCharts(rows, REF);
    const year = buildExpenseCharts(rows, REF, undefined, "2026");
    expect(year.total).toBe(whole.total);
    expect(year.count).toBe(whole.count);
    expect(year.byType).toEqual(whole.byType);
    expect(year.purses).toEqual(whole.purses);
    expect(year.suppliers).toEqual(whole.suppliers);
    expect(year.months.slice(8)).toEqual(whole.months);
  });

  it("falls back to every month for a year the site does not hold", () => {
    expect(buildExpenseCharts(rows, REF, undefined, "2031").period).toBe("all");
    expect(buildExpenseCharts(rows, REF, undefined, "2031").months).toEqual(
      buildExpenseCharts(rows, REF).months,
    );
  });
});

describe("purses of Biểu đồ", () => {
  const cell = (total: number | string, count: number) => ({ total, count });
  const FIELD = {
    company: {
      total: 87678.5,
      count: 83,
      by_type: {
        labor: cell(62202.5, 41),
        materials_services: cell(25283.4, 38),
        others: cell(192.6, 4),
      },
    },
    personal: {
      total: 5184.6,
      count: 4,
      by_type: {
        labor: cell(3600, 1),
        materials_services: cell("1584.60", 3),
        others: cell(0, 0),
      },
    },
    unassigned: {
      total: 1861.2,
      count: 6,
      by_type: {
        labor: cell(0, 0),
        materials_services: cell(1861.2, 6),
        others: cell(0, 0),
      },
    },
  };

  it("reads the server's table as received and leaves out a type the purse did not pay", () => {
    const purses = pursesByTypeFromAnswer(FIELD);
    expect(purses?.map((p) => [p.key, p.total, p.count])).toEqual([
      ["company", 87678.5, 83],
      ["personal", 5184.6, 4],
      ["unassigned", 1861.2, 6],
    ]);
    expect(purses?.[1].types).toEqual([
      { type: "labor", total: 3600, count: 1 },
      { type: "materials_services", total: 1584.6, count: 3 },
    ]);
    expect(purses?.[2].types.map((t) => t.type)).toEqual([
      "materials_services",
    ]);
    expect(buildExpenseCharts(rows, REF, FIELD).purses).toEqual(purses);
  });

  it("falls back to the ledger's own purse loop, never a table partly guessed", () => {
    expect(pursesByTypeFromAnswer(undefined)).toBeNull();
    expect(
      pursesByTypeFromAnswer({ ...FIELD, personal: { total: 1, count: 1 } }),
    ).toBeNull();
    expect(
      pursesByTypeFromAnswer({
        ...FIELD,
        company: { ...FIELD.company, total: "n/a" },
      }),
    ).toBeNull();
    const fromRows = buildExpenseCharts(rows, REF, { company: {} }).purses;
    expect(fromRows.map((p) => [p.key, p.total, p.count])).toEqual([
      // wage 1000 + Point P 200,10 + the expense the company paid back 80
      ["company", 1280.1, 3],
      ["personal", 120.4, 1],
      // two "Khác" of 0,10 and 0,20, less the return of 50,05 (paid from no purse)
      ["unassigned", -49.75, 2],
    ]);
  });
});

describe("topSuppliers", () => {
  it("adds up materials and services by the seller's name as typed, largest first", () => {
    expect(topSuppliers(rows)).toEqual([
      { name: "Point P", total: 280.1, count: 2 },
      { name: "Cedeo", total: 120.4, count: 1 },
    ]);
    expect(topSuppliers(rows, 1)).toHaveLength(1);
  });
});

describe("chart arithmetic", () => {
  it("never writes a false 0 % for a part that is there", () => {
    expect(shareOfTotal(65802.5, 94724.3)).toBe(69);
    expect(shareOfTotal(28729.2, 94724.3)).toBe(30);
    expect(shareOfTotal(192.6, 94724.3)).toBe("below-one");
    expect(shareOfTotal(0, 94724.3)).toBe(0);
    expect(shareOfTotal(10, 0)).toBeNull();
  });

  it("keeps a small part visible in a column and leaves out an absent one", () => {
    const month = {
      key: "2026-12",
      total: 4815.6,
      count: 7,
      byType: { labor: 0, materials_services: 4806, others: 9.6 },
    };
    expect(columnSegments(month, 34973.48, 100)).toEqual([
      { type: "materials_services", height: 14 },
      { type: "others", height: 2 },
    ]);
    expect(columnSegments(month, 0, 100)).toEqual([]);
    expect(barShare(50, 200)).toBe(25);
    expect(barShare(0, 200)).toBe(0);
    expect(barShare(5, 0)).toBe(0);
  });
});
