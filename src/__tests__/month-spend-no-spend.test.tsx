import { render, screen } from "@testing-library/react-native";

import i18n from "@/i18n";
import {
  MonthSpendCard,
  monthInSentence,
} from "@/features/dashboard/overview-cards";
import type {
  ExpenseType,
  TypeMonthlyBucket,
} from "@/lib/dashboard/overview-metrics";

/**
 * L0-18: no "−100 %" on an empty month. PO rule: only when the current value is 0, or when
 * the comparison base is empty. A month with nothing spent yet says so in words, a type with
 * nothing spent yet says "chưa có khoản chi", an empty base keeps "—" but gives it words for
 * a screen reader. Every other case keeps its percentage; the calculation is untouched.
 */
const KEYS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];

type Spec = { now: number; count: number; deltaPct: number | null };

function buckets(specs: Record<ExpenseType, Spec>): TypeMonthlyBucket[] {
  return (Object.keys(specs) as ExpenseType[]).map((type) => {
    const { now, count, deltaPct } = specs[type];
    return {
      type,
      monthly: KEYS.map((key, i) => {
        const last = i === KEYS.length - 1;
        return {
          key,
          total: last ? now : 500,
          count: last ? count : 1,
          credited: 0,
          creditCount: 0,
        };
      }),
      total: 2500 + now,
      count: 5 + count,
      deltaPct,
    };
  });
}

const NOTHING_YET: Record<ExpenseType, Spec> = {
  labor: { now: 0, count: 0, deltaPct: -100 },
  materials_services: { now: 0, count: 0, deltaPct: -100 },
  others: { now: 0, count: 0, deltaPct: null },
};

function renderCard(
  specs: Record<ExpenseType, Spec>,
  totalCurrent: number,
  totalDeltaPct: number | null,
) {
  return render(
    <MonthSpendCard
      buckets={buckets(specs)}
      currentMonthKey="2026-12"
      totalCurrent={totalCurrent}
      totalDeltaPct={totalDeltaPct}
      onOpenExpenses={jest.fn()}
    />,
  );
}

describe("month spend card · nothing spent yet (L0-18)", () => {
  afterAll(() => i18n.changeLanguage("en"));

  it.each([
    ["vi", "Chưa có khoản chi tháng 12", "chưa có khoản chi"],
    ["fr", "Aucune dépense en décembre", "aucune dépense"],
    ["en", "No expense in December yet", "no expense yet"],
  ])(
    "%s: says the month has no expense yet instead of −100 %%",
    async (lng, month, short) => {
      await i18n.changeLanguage(lng);
      await renderCard(NOTHING_YET, 0, -100);

      const total = screen.getByTestId("overview-spend-total");
      expect(total).toHaveTextContent(month, { exact: false });
      expect(total).not.toHaveTextContent(/%|—/);
      for (const type of ["labor", "materials_services", "others"]) {
        // Never a bare "—" either, even where the base was empty too.
        expect(
          screen.getByTestId(`overview-type-delta-${type}`),
        ).toHaveTextContent(short);
        expect(screen.getByTestId(`overview-type-open-${type}`)).toHaveProp(
          "accessibilityLabel",
          expect.stringContaining(short),
        );
      }
    },
  );

  it("names the month in a sentence in each language", async () => {
    await i18n.changeLanguage("vi");
    expect(monthInSentence("2026-04")).toEqual({
      month: expect.any(String),
      monthNumber: 4,
    });
    await i18n.changeLanguage("fr");
    expect(monthInSentence("2026-08").month).toBe("août");
    await i18n.changeLanguage("en");
    expect(monthInSentence("2026-12").month).toBe("December");
  });
});

describe("month spend card · one type without spend (L0-18)", () => {
  beforeEach(() => i18n.changeLanguage("vi"));
  afterAll(() => i18n.changeLanguage("en"));

  it("words the empty type and keeps the other percentages", async () => {
    await renderCard(
      {
        labor: { now: 0, count: 0, deltaPct: -100 },
        materials_services: { now: 4806, count: 3, deltaPct: 752 },
        others: { now: 9.6, count: 1, deltaPct: null },
      },
      4815.6,
      -56,
    );

    expect(screen.getByTestId("overview-spend-total")).toHaveTextContent(
      "−56 %",
      { exact: false },
    );
    expect(screen.getByTestId("overview-type-delta-labor")).toHaveTextContent(
      "chưa có khoản chi",
    );
    expect(
      screen.getByTestId("overview-type-delta-materials_services"),
    ).toHaveTextContent("+752 %");
    expect(
      screen.getByTestId("overview-type-open-materials_services"),
    ).toHaveProp("accessibilityLabel", expect.stringMatching(/\+752\u00a0%/));
  });

  it("keeps the dash of an empty base on screen and words it for a screen reader", async () => {
    await renderCard(
      {
        labor: { now: 120, count: 1, deltaPct: 20 },
        materials_services: { now: 0, count: 0, deltaPct: null },
        others: { now: 9.6, count: 1, deltaPct: null },
      },
      129.6,
      null,
    );

    expect(screen.getByTestId("overview-type-delta-others")).toHaveTextContent(
      "—",
    );
    expect(screen.getByTestId("overview-type-open-others")).toHaveProp(
      "accessibilityLabel",
      expect.stringContaining("không có số để so sánh"),
    );
    const total = screen.getByTestId("overview-spend-total");
    expect(total).toHaveTextContent("—", { exact: false });
    expect(total).toHaveProp(
      "accessibilityLabel",
      expect.stringContaining("không có số để so sánh"),
    );
    // The type with no spend yet is worded, not dashed.
    expect(
      screen.getByTestId("overview-type-delta-materials_services"),
    ).toHaveTextContent("chưa có khoản chi");
  });

  it("keeps a real −100 % when the month's spend was returned in full", async () => {
    // Spend booked this month, then returned: the net is 0, but there was spend.
    await renderCard(
      {
        labor: { now: 0, count: 2, deltaPct: -100 },
        materials_services: { now: 300, count: 1, deltaPct: 50 },
        others: { now: 0, count: 0, deltaPct: null },
      },
      300,
      -40,
    );

    expect(screen.getByTestId("overview-type-delta-labor")).toHaveTextContent(
      "−100 %",
    );
  });
});
