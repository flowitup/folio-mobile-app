import type { Invoice } from "@/features/invoices/invoice-types";
import type { MonthlySummaryRow } from "@/features/labor/labor-types";
import {
  UNASSIGNED_MONTH,
  buildWorkerSalaryMonths,
  salaryTotals,
} from "@/lib/labor/worker-salary-months";

const rows: MonthlySummaryRow[] = [
  {
    year: 2026,
    month: 9,
    total_days: 3,
    total_cost: 450,
    workers: [
      {
        worker_id: "w1",
        worker_name: "Karin",
        days_worked: 2,
        total_cost: 300,
      },
      { worker_id: "w2", worker_name: "Ali", days_worked: 1, total_cost: 150 },
    ],
  },
  {
    year: 2026,
    month: 8,
    total_days: 4,
    total_cost: 600,
    workers: [
      {
        worker_id: "w1",
        worker_name: "Karin",
        days_worked: 4,
        total_cost: 600,
      },
    ],
  },
];
const inv = (id: string, amount: number, month: string, worker = "w1") =>
  ({
    id,
    type: "labor",
    total_amount: amount,
    service_month: `${month}-01`,
    worker_id: worker,
    issue_date: `${month}-15`,
  }) as Invoice;

describe("buildWorkerSalaryMonths", () => {
  it("joins earned and paid per month with a derived status", () => {
    const months = buildWorkerSalaryMonths(
      rows,
      [
        inv("a", 600, "2026-08"),
        inv("b", 100, "2026-09"),
        inv("c", 150, "2026-09", "w2"),
        inv("d", 50, "2026-07"),
      ],
      "w1",
    );
    expect(
      months.map((m) => [m.month, m.days, m.earned, m.paid, m.status]),
    ).toEqual([
      ["2026-09", 2, 300, 100, "partial"],
      ["2026-08", 4, 600, 600, "paid"],
      ["2026-07", 0, 0, 50, "overpaid"],
    ]);
    expect(months[0].invoices.map((i) => i.id)).toEqual(["b"]);
    // Each month stands alone: September still owes 200 and July's 50 is overpaid. The two
    // are never netted into 150.
    expect(salaryTotals(months)).toEqual({
      earned: 900,
      paid: 750,
      remaining: 200,
      overpaid: 50,
    });
  });
  it("owes and overpays nothing once every month is settled", () => {
    const months = buildWorkerSalaryMonths(
      rows,
      [inv("a", 600, "2026-08"), inv("b", 300, "2026-09")],
      "w1",
    );
    expect(months.map((m) => m.status)).toEqual(["paid", "paid"]);
    expect(salaryTotals(months)).toEqual({
      earned: 900,
      paid: 900,
      remaining: 0,
      overpaid: 0,
    });
  });
  it("flags months with work but no payment as unpaid", () => {
    expect(buildWorkerSalaryMonths(rows, [], "w2")[0].status).toBe("unpaid");
  });

  it("keeps payments without a service month in their own bucket, last, and in the total paid", () => {
    const noMonth = {
      id: "e",
      type: "labor",
      total_amount: 200,
      service_month: null,
      worker_id: "w1",
      issue_date: "2026-09-18",
    } as unknown as Invoice;
    const months = buildWorkerSalaryMonths(
      rows,
      [inv("a", 600, "2026-08"), noMonth],
      "w1",
    );

    expect(months.map((m) => m.month)).toEqual([
      "2026-09",
      "2026-08",
      UNASSIGNED_MONTH,
    ]);
    const unassigned = months[months.length - 1];
    expect(unassigned.paid).toBe(200);
    expect(unassigned.earned).toBe(0);
    expect(unassigned.invoices.map((i) => i.id)).toEqual(["e"]);
    // The screen's "Total paid" now matches the labor tab, which counts every labor invoice.
    expect(salaryTotals(months).paid).toBe(800);
  });

  it("lets a payment without a service month settle no month", () => {
    const noMonth = {
      id: "e",
      type: "labor",
      total_amount: 300,
      service_month: null,
      worker_id: "w1",
      issue_date: "2026-09-18",
    } as unknown as Invoice;
    const months = buildWorkerSalaryMonths(
      rows,
      [inv("a", 600, "2026-08"), noMonth],
      "w1",
    );
    // September's 300 is still owed although 300 more were paid with no month; that payment
    // is no overpaid month either. It only counts in the total paid.
    expect(salaryTotals(months)).toEqual({
      earned: 900,
      paid: 900,
      remaining: 300,
      overpaid: 0,
    });
  });
});

describe("each month stands alone", () => {
  // W2 earned 99,99 in September, was paid 250 that month, then earned 149,99 in October.
  const monthly: MonthlySummaryRow[] = [
    {
      year: 2026,
      month: 10,
      total_days: 1.5,
      total_cost: 149.99,
      workers: [
        { worker_id: "w2", worker_name: "W2", days_worked: 1.5, total_cost: 149.99 },
      ],
    },
    {
      year: 2026,
      month: 9,
      total_days: 1,
      total_cost: 99.99,
      workers: [
        { worker_id: "w2", worker_name: "W2", days_worked: 1, total_cost: 99.99 },
      ],
    },
  ];

  it("does not deduct September's overpayment from October", () => {
    const [oct, sep] = buildWorkerSalaryMonths(
      monthly,
      [inv("p", 250, "2026-09", "w2")],
      "w2",
    );
    expect(sep).toMatchObject({ month: "2026-09", status: "overpaid" });
    expect(oct).toMatchObject({
      month: "2026-10",
      status: "unpaid",
      remaining: 149.99,
    });
  });

  it("keeps October owed in the totals instead of a 0,02 € overpayment", () => {
    const totals = salaryTotals(
      buildWorkerSalaryMonths(monthly, [inv("p", 250, "2026-09", "w2")], "w2"),
    );
    // Netted, 249,98 earned − 250 paid read "overpaid 0,02 €" while October is unpaid.
    expect(totals).toEqual({
      earned: 249.98,
      paid: 250,
      remaining: 149.99,
      overpaid: 150.01,
    });
  });
});
