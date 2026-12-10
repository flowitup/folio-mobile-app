import type { Invoice } from "@/features/invoices/invoice-types";
import { buildFourMonthSpend } from "@/lib/dashboard/four-month-spend";
import {
  buildTypeMonthlyBuckets,
  computeSpentTotal,
} from "@/lib/dashboard/overview-metrics";

const inv = (
  partial: Partial<Invoice> &
    Pick<Invoice, "id" | "type" | "total_amount" | "issue_date">,
) => ({ invoice_number: partial.id, ...partial }) as Invoice;

const REF = new Date(2026, 11, 8); // 8 Dec 2026, the drawing's day

const rows: Invoice[] = [
  // Wages of September paid in October: they belong to September (month of work).
  inv({
    id: "wage",
    type: "labor",
    total_amount: 1000,
    issue_date: "2026-10-02",
    service_month: "2026-09-01",
  }),
  inv({
    id: "mat",
    type: "materials_services",
    total_amount: 200.1,
    issue_date: "2026-11-15",
  }),
  // A return is credited to its own month and to the type it refunds.
  inv({
    id: "ret",
    type: "return",
    total_amount: -50.05,
    issue_date: "2026-11-20",
    refunds_invoice_id: "mat",
  }),
  // Money in from the bank is never spend.
  inv({
    id: "rel",
    type: "released_funds",
    total_amount: 5000,
    issue_date: "2026-10-01",
  }),
  // 0,1 + 0,2 is 0,30000000000000004 in floats: the card shows cents.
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

describe("buildFourMonthSpend (S3-MOB-14, C19)", () => {
  it("gives the four months, oldest first, to the cent; a month without expense is 0", () => {
    const card = buildFourMonthSpend(rows, REF, computeSpentTotal(rows));
    expect(card.columns.map((c) => c.key)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(card.columns.map((c) => c.total)).toEqual([1000, 0, 150.05, 0.3]);
    expect(card.columns[2].byType).toEqual({
      labor: 0,
      materials_services: 150.05,
      others: 0,
    });
    expect(card.throughDay).toBe(8);
    expect(card.empty).toBe(false);
  });

  it("puts wages in the month of work, and in the issue month when no month of work is set", () => {
    const withWage = [
      ...rows,
      inv({
        id: "wage2",
        type: "labor",
        total_amount: 300,
        issue_date: "2026-10-30",
      }),
    ];
    const card = buildFourMonthSpend(
      withWage,
      REF,
      computeSpentTotal(withWage),
    );
    expect(card.columns[0].byType.labor).toBe(1000);
    expect(card.columns[1].byType.labor).toBe(300);
  });

  it("reads the one month builder: the same figures as buildTypeMonthlyBuckets over four months", () => {
    const card = buildFourMonthSpend(rows, REF, computeSpentTotal(rows));
    const buckets = buildTypeMonthlyBuckets(rows, 4, REF);
    for (const b of buckets) {
      b.monthly.forEach((point, i) =>
        expect(card.columns[i].byType[b.type]).toBeCloseTo(point.total, 9),
      );
    }
  });

  it("gives the legend by type and says Cộng 4 tháng = Đã chi only when both agree to the cent", () => {
    const card = buildFourMonthSpend(rows, REF, computeSpentTotal(rows));
    expect(card.byType).toEqual([
      { type: "labor", total: 1000 },
      { type: "materials_services", total: 150.05 },
      { type: "others", total: 0.3 },
    ]);
    expect(card.total).toBe(1150.35);
    expect(card.spent).toBe(1150.35);
    expect(card.equalsSpent).toBe(true);

    const withAugust = [
      ...rows,
      inv({
        id: "aug",
        type: "materials_services",
        total_amount: 10,
        issue_date: "2026-08-31",
      }),
    ];
    const older = buildFourMonthSpend(
      withAugust,
      REF,
      computeSpentTotal(withAugust),
    );
    expect(older.total).toBe(1150.35);
    expect(older.spent).toBe(1160.35);
    expect(older.equalsSpent).toBe(false);
  });

  it("on a Vitry-shaped site gives the gate's four columns, and its total is the hero's Đã chi to the cent", () => {
    // Vitry's figures by month and type (C19, 8/12/2026); wages issued the month after the work.
    const vitry: Invoice[] = [
      inv({
        id: "l9",
        type: "labor",
        total_amount: 25212.5,
        issue_date: "2026-10-05",
        service_month: "2026-09-01",
      }),
      inv({
        id: "l10",
        type: "labor",
        total_amount: 26645,
        issue_date: "2026-11-05",
        service_month: "2026-10-01",
      }),
      inv({
        id: "l11",
        type: "labor",
        total_amount: 13945,
        issue_date: "2026-12-02",
        service_month: "2026-11-01",
      }),
      inv({
        id: "m9",
        type: "materials_services",
        total_amount: 9678.48,
        issue_date: "2026-09-12",
      }),
      inv({
        id: "m10",
        type: "materials_services",
        total_amount: 6409.68,
        issue_date: "2026-10-12",
      }),
      inv({
        id: "m11",
        type: "materials_services",
        total_amount: 7900,
        issue_date: "2026-11-12",
      }),
      inv({
        id: "r11",
        type: "return",
        total_amount: -64.96,
        issue_date: "2026-11-20",
        refunds_invoice_id: "m11",
      }),
      inv({
        id: "m12",
        type: "materials_services",
        total_amount: 4806,
        issue_date: "2026-12-04",
      }),
      inv({
        id: "o9",
        type: "others",
        total_amount: 82.5,
        issue_date: "2026-09-20",
      }),
      inv({
        id: "o10",
        type: "others",
        total_amount: 18,
        issue_date: "2026-10-20",
      }),
      inv({
        id: "o11",
        type: "others",
        total_amount: 82.5,
        issue_date: "2026-11-20",
      }),
      inv({
        id: "o12",
        type: "others",
        total_amount: 9.6,
        issue_date: "2026-12-06",
      }),
      inv({
        id: "rel",
        type: "released_funds",
        total_amount: 50000,
        issue_date: "2026-09-01",
      }),
    ];
    // What app/(app)/(tabs)/index.tsx gives OverviewHero as `spentTotal` ("Đã chi").
    const heroSpent = computeSpentTotal(vitry);
    const card = buildFourMonthSpend(vitry, REF, heroSpent);
    expect(card.columns.map((c) => c.total)).toEqual([
      34973.48, 33072.68, 21862.54, 4815.6,
    ]);
    expect(card.byType.map((b) => b.total)).toEqual([65802.5, 28729.2, 192.6]);
    expect(heroSpent).toBe(94724.3);
    expect(card.total).toBe(heroSpent);
    expect(card.spent).toBe(heroSpent);
    expect(card.equalsSpent).toBe(true);
  });

  it("is empty when the four months hold no expense and no return", () => {
    const quiet = [
      inv({
        id: "rel",
        type: "released_funds",
        total_amount: 5000,
        issue_date: "2026-10-01",
      }),
      inv({
        id: "old",
        type: "labor",
        total_amount: 80,
        issue_date: "2026-05-02",
      }),
    ];
    const card = buildFourMonthSpend(quiet, REF, computeSpentTotal(quiet));
    expect(card.empty).toBe(true);
    expect(card.columns.map((c) => c.total)).toEqual([0, 0, 0, 0]);
    expect(card.equalsSpent).toBe(false);
  });
});
