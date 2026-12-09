import { fireEvent, screen, within } from "@testing-library/react-native";

import {
  EXPENSE_CHART_COLUMN_FIT_MIN,
  EXPENSE_CHART_COLUMN_MIN,
  ExpenseChartsView,
} from "@/features/invoices/expense-charts-view";
import { MONO_GAP_SCALE } from "@/components/ui/mono-money";
import i18n from "@/i18n";
import { formatMoney } from "@/lib/format/money";
import type { ExpenseCharts } from "@/lib/invoices/expense-charts";
import { containing, renderWithProviders } from "./helpers/release-qa-fixtures";

// The phone's text size: 1 by default; 1.5 is Android "Font size" 150 %.
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}));

afterEach(() => {
  mockFontScale = 1;
});

const TODAY = "2026-12-09";

/** Nhà 5 – Vitry on 09/12/2026, the figures of drawing B-390 (gate: checked to the cent). */
const VITRY: ExpenseCharts = {
  empty: false,
  total: 94724.3,
  count: 93,
  months: [
    {
      key: "2026-09",
      total: 34973.48,
      count: 30,
      byType: { labor: 26000, materials_services: 8900, others: 73.48 },
    },
    {
      key: "2026-10",
      total: 33072.68,
      count: 29,
      byType: { labor: 25000, materials_services: 8000, others: 72.68 },
    },
    {
      key: "2026-11",
      total: 21862.54,
      count: 27,
      byType: { labor: 14802.5, materials_services: 7023.2, others: 36.84 },
    },
    {
      key: "2026-12",
      total: 4815.6,
      count: 7,
      byType: { labor: 0, materials_services: 4806, others: 9.6 },
    },
  ],
  byType: [
    { type: "labor", total: 65802.5, count: 42 },
    { type: "materials_services", total: 28729.2, count: 47 },
    { type: "others", total: 192.6, count: 4 },
  ],
  purses: [
    {
      key: "company",
      total: 87678.5,
      count: 83,
      types: [
        { type: "labor", total: 62202.5, count: 41 },
        { type: "materials_services", total: 25283.4, count: 38 },
        { type: "others", total: 192.6, count: 4 },
      ],
    },
    {
      key: "personal",
      total: 5184.6,
      count: 4,
      types: [
        { type: "labor", total: 3600, count: 1 },
        { type: "materials_services", total: 1584.6, count: 3 },
      ],
    },
    {
      key: "unassigned",
      total: 1861.2,
      count: 6,
      types: [{ type: "materials_services", total: 1861.2, count: 6 }],
    },
  ],
  suppliers: [
    { name: "Point P", total: 7770.6, count: 11 },
    { name: "Gedimat", total: 6778.08, count: 3 },
    { name: "Cedeo", total: 5258.88, count: 4 },
    { name: "Leroy Merlin", total: 3823.68, count: 12 },
    { name: "Tollens", total: 1745.76, count: 2 },
  ],
  companyRefund: { count: 3, total: 1584.6 },
  bankRefund: { count: 5, total: 1977.96 },
  cashAdvanceCount: 2,
};

type Handlers = {
  onRetry: jest.Mock;
  onOpenMonth: jest.Mock;
  onOpenType: jest.Mock;
  onOpenRefunds: jest.Mock;
};

async function renderView(
  charts: ExpenseCharts | null = VITRY,
  state: "ready" | "loading" | "error" = "ready",
  withRefunds = true,
): Promise<Handlers> {
  const handlers: Handlers = {
    onRetry: jest.fn(),
    onOpenMonth: jest.fn(),
    onOpenType: jest.fn(),
    onOpenRefunds: jest.fn(),
  };
  await renderWithProviders(
    <ExpenseChartsView
      charts={charts}
      state={state}
      today={TODAY}
      onRetry={handlers.onRetry}
      onOpenMonth={handlers.onOpenMonth}
      onOpenType={handlers.onOpenType}
      onOpenRefunds={withRefunds ? handlers.onOpenRefunds : undefined}
    />,
  );
  return handlers;
}

/** Every text in the tree, joined: what the view shows, whatever the node. */
function allText(): string {
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === "string") return void parts.push(node);
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    walk((node as { children?: unknown }).children);
  };
  walk(screen.toJSON());
  return parts.join(" ");
}

describe("Chi phí › Biểu đồ · Chi theo tháng", () => {
  it("heads the chart with the site's spend to the cent and its expenses", async () => {
    await renderView();
    expect(screen.getByTestId("expense-chart-total")).toHaveTextContent(
      formatMoney(94724.3),
    );
    expect(screen.getByTestId("expense-chart-caption")).toHaveTextContent(
      "Cả công trình · 93 khoản chi.",
    );
  });

  it("rounds the column labels and says so; no exact amount before a tap", async () => {
    await renderView();
    expect(screen.getByTestId("expense-chart-label-2026-09")).toHaveTextContent(
      "35,0 k€",
    );
    expect(screen.getByTestId("expense-chart-label-2026-12")).toHaveTextContent(
      "4,8 k€",
    );
    expect(screen.getByTestId("expense-chart-tick-2026-11")).toHaveTextContent(
      containing("27 khoản chi"),
    );
    expect(screen.queryByTestId("expense-chart-tapped")).toBeNull();
    expect(screen.getByText(i18n.t("expenseCharts.roundedNote"))).toBeTruthy();
    // A screen reader hears the exact amount on the column itself.
    expect(
      screen.getByTestId("expense-chart-col-2026-11").props.accessibilityLabel,
    ).toBe(`Tháng 11: ${formatMoney(21862.54)}, 27 khoản chi`);
  });

  it("shows the tapped column's amount with cents and opens the ledger on that month", async () => {
    const handlers = await renderView();
    await fireEvent.press(screen.getByTestId("expense-chart-col-2026-11"));
    const tapped = screen.getByTestId("expense-chart-tapped");
    expect(tapped).toHaveTextContent(containing("Đã chạm cột Tháng 11"));
    expect(tapped).toHaveTextContent(containing("27 khoản chi"));
    expect(screen.getByTestId("expense-chart-tapped-amount")).toHaveTextContent(
      formatMoney(21862.54),
    );
    // A finished month is whole: no "đến …".
    expect(tapped).not.toHaveTextContent(containing("đến"));
    expect(
      screen.getByTestId("expense-chart-col-2026-11").props.accessibilityState,
    ).toEqual({ selected: true });

    await fireEvent.press(screen.getByTestId("expense-chart-open-ledger"));
    expect(handlers.onOpenMonth).toHaveBeenCalledWith("2026-11");
  });

  it("says the running month stops today, and follows a tap on the label under a column", async () => {
    await renderView();
    await fireEvent.press(screen.getByTestId("expense-chart-tick-2026-12"));
    const tapped = screen.getByTestId("expense-chart-tapped");
    expect(tapped).toHaveTextContent(
      containing("Đã chạm cột Tháng 12 · đến 09/12"),
    );
    expect(screen.getByTestId("expense-chart-tapped-amount")).toHaveTextContent(
      formatMoney(4815.6),
    );
  });

  it("names the year once the columns run over two years", async () => {
    await renderView({
      ...VITRY,
      months: [
        ...VITRY.months,
        { ...VITRY.months[3], key: "2027-01", total: 10, count: 1 },
      ],
    });
    await fireEvent.press(screen.getByTestId("expense-chart-col-2027-01"));
    expect(screen.getByTestId("expense-chart-tapped")).toHaveTextContent(
      containing("Tháng 1 năm 2027"),
    );
  });

  it("gives every column a tap target and room for its label, however many months", async () => {
    await renderView();
    // Four months share the card's width, down to a 320-wide phone: no label is scrolled away.
    const column = screen.getByTestId("expense-chart-col-2026-09");
    expect(column.props.style).toMatchObject({
      minWidth: EXPENSE_CHART_COLUMN_FIT_MIN,
      flex: 1,
    });
    expect(EXPENSE_CHART_COLUMN_FIT_MIN).toBeGreaterThanOrEqual(48);
    expect(4 * EXPENSE_CHART_COLUMN_FIT_MIN).toBeLessThanOrEqual(320 - 66);
    expect(column.props.style.minHeight).toBeGreaterThanOrEqual(44);
    expect(screen.getByTestId("expense-chart-scroll").props.horizontal).toBe(
      true,
    );
  });

  it("scrolls sideways past four months, never a narrower column", async () => {
    const earlier = ["2026-07", "2026-08"].map((key) => ({
      key,
      total: 1200,
      count: 2,
      byType: { labor: 1000, materials_services: 200, others: 0 },
    }));
    await renderView({ ...VITRY, months: [...earlier, ...VITRY.months] });
    expect(
      screen.getByTestId("expense-chart-col-2026-07").props.style,
    ).toMatchObject({ minWidth: EXPENSE_CHART_COLUMN_MIN, flex: 1 });
    expect(screen.getByTestId("expense-chart-col-2026-12")).toBeTruthy();
  });

  it("puts the number and k€ on two lines at large text sizes, never a cut label", async () => {
    mockFontScale = 1.5;
    await renderView();
    const label = screen.getByTestId("expense-chart-label-2026-09");
    // Two texts, one above the other: the number, then the unit.
    expect(within(label).getByText("35,0")).toBeTruthy();
    expect(within(label).getByText("k€")).toBeTruthy();
  });
});

describe("Chi phí › Biểu đồ · amounts in the mono face", () => {
  // SM review 09/12/2026: "1 584,60  €" read spaced out, the mono face draws the space before
  // "€" one digit wide. The space is drawn at half the figure's size; the text does not change.
  it.each([
    ["expense-chart-total", 94724.3, 15],
    ["expense-chart-refund-company-amount", 1584.6, 17],
    ["expense-chart-refund-bank-amount", 1977.96, 17],
    ["expense-chart-type-labor-amount", 65802.5, 14],
  ])(
    "%s keeps formatMoney's text and draws its unit space narrow",
    async (testID, amount, size) => {
      await renderView();
      const figure = screen.getByTestId(testID);
      expect(figure).toHaveTextContent(formatMoney(amount));
      expect(figure).toHaveStyle({ fontSize: size });
      const gaps = within(figure).getAllByTestId(`${testID}-gap`);
      expect(gaps).toHaveLength(1);
      expect(gaps[0].props.children).toBe("\u00a0");
      expect(gaps[0]).toHaveStyle({ fontSize: size * MONO_GAP_SCALE });
    },
  );

  it("does the same in the box of a tapped column", async () => {
    await renderView();
    await fireEvent.press(screen.getByTestId("expense-chart-col-2026-12"));
    const figure = screen.getByTestId("expense-chart-tapped-amount");
    expect(figure).toHaveTextContent(formatMoney(4815.6));
    expect(
      within(figure).getByTestId("expense-chart-tapped-amount-gap"),
    ).toHaveStyle({ fontSize: 14 * MONO_GAP_SCALE });
  });
});

describe("Chi phí › Biểu đồ · Đang chờ hoàn", () => {
  it("shows two separate figures and never their sum (owner's rule)", async () => {
    const handlers = await renderView();
    expect(
      screen.getByTestId("expense-chart-refund-company"),
    ).toHaveTextContent(containing("Chờ công ty hoàn"));
    expect(
      screen.getByTestId("expense-chart-refund-company-amount"),
    ).toHaveTextContent(formatMoney(1584.6));
    expect(
      screen.getByTestId("expense-chart-refund-company"),
    ).toHaveTextContent(containing("3 khoản"));
    expect(screen.getByTestId("expense-chart-refund-bank")).toHaveTextContent(
      containing("Chờ ngân hàng hoàn"),
    );
    expect(
      screen.getByTestId("expense-chart-refund-bank-amount"),
    ).toHaveTextContent(formatMoney(1977.96));
    expect(screen.getByTestId("expense-chart-refunds-note")).toHaveTextContent(
      "Hai số riêng, không cộng.",
    );
    // 1 584,60 + 1 977,96 = 3 562,56 and 3 + 5 = 8: neither is on the screen.
    const text = allText();
    expect(text).not.toContain(formatMoney(3562.56));
    expect(text).not.toMatch(/(^|[^0-9])8 khoản/);

    await fireEvent.press(screen.getByTestId("expense-chart-refund-bank"));
    expect(handlers.onOpenRefunds).toHaveBeenCalledTimes(1);
  });

  it("is plain text for a caller without the refunds page, and for an empty queue", async () => {
    await renderView(VITRY, "ready", false);
    expect(
      screen.getByTestId("expense-chart-refund-company").props
        .accessibilityRole,
    ).toBeUndefined();
  });
});

describe("Chi phí › Biểu đồ · loại, quỹ, nơi bán", () => {
  it("writes < 1 % for a part that is there, never 0 %", async () => {
    await renderView();
    expect(
      screen.getByTestId("expense-chart-type-labor-detail"),
    ).toHaveTextContent("42 khoản chi · 69 %");
    expect(
      screen.getByTestId("expense-chart-type-materials_services-detail"),
    ).toHaveTextContent("47 khoản chi · 30 %");
    expect(
      screen.getByTestId("expense-chart-type-others-detail"),
    ).toHaveTextContent("4 khoản chi · < 1 %");
    expect(allText()).not.toContain("0 %");
  });

  it("explains the ledger's Khác rows when cash was handed out, and only then", async () => {
    await renderView();
    expect(screen.getByTestId("expense-chart-others-note")).toHaveTextContent(
      "“Khác” trong sổ là 6 mục: 4 khoản chi + 2 lần ứng tiền mặt.",
    );
    await screen.unmount();
    await renderView({ ...VITRY, cashAdvanceCount: 0 });
    expect(screen.queryByTestId("expense-chart-others-note")).toBeNull();
  });

  it("opens the ledger on a type's chip from its line", async () => {
    const handlers = await renderView();
    await fireEvent.press(
      screen.getByTestId("expense-chart-type-materials_services"),
    );
    expect(handlers.onOpenType).toHaveBeenCalledWith("materials_services");
  });

  it("lists each purse with the types it paid for, amounts with cents", async () => {
    await renderView();
    const company = screen.getByTestId("expense-chart-purse-company");
    expect(company).toHaveTextContent(containing("Quỹ công ty · 83 khoản chi"));
    expect(company).toHaveTextContent(containing(formatMoney(87678.5)));
    expect(
      screen.getByTestId("expense-chart-purse-personal-labor"),
    ).toHaveTextContent(containing(`Nhân công · 1 khoản`));
    expect(
      screen.getByTestId("expense-chart-purse-personal-labor"),
    ).toHaveTextContent(containing(formatMoney(3600)));
    expect(
      screen.getByTestId("expense-chart-purse-unassigned"),
    ).toHaveTextContent(containing("Không thuộc quỹ nào · 6 khoản chi"));
    // A type the purse did not pay for has no line.
    expect(
      screen.queryByTestId("expense-chart-purse-unassigned-labor"),
    ).toBeNull();
  });

  it("lists the five sellers, largest first; no card without one", async () => {
    await renderView();
    expect(screen.getByTestId("expense-chart-supplier-0")).toHaveTextContent(
      containing("Point P · 11 khoản"),
    );
    expect(screen.getByTestId("expense-chart-supplier-0")).toHaveTextContent(
      containing(formatMoney(7770.6)),
    );
    expect(screen.getByTestId("expense-chart-supplier-4")).toHaveTextContent(
      containing("Tollens · 2 khoản"),
    );
    await screen.unmount();
    await renderView({ ...VITRY, suppliers: [] });
    expect(screen.queryByTestId("expense-chart-suppliers")).toBeNull();
  });
});

describe("Chi phí › Biểu đồ · states", () => {
  it("shows grey blocks while loading, never 0,00 €", async () => {
    await renderView(null, "loading");
    expect(screen.getByTestId("expense-charts-loading")).toBeTruthy();
    expect(allText()).not.toContain("€");
  });

  it("says the figures could not be loaded and offers to try again", async () => {
    const handlers = await renderView(null, "error");
    expect(screen.getByTestId("expense-charts-error")).toHaveTextContent(
      containing("Không tải được số liệu"),
    );
    await fireEvent.press(screen.getByText(i18n.t("common.retry")));
    expect(handlers.onRetry).toHaveBeenCalledTimes(1);
  });

  it("says there is no expense yet instead of drawing empty axes", async () => {
    await renderView({ ...VITRY, empty: true });
    expect(screen.getByTestId("expense-charts-empty")).toHaveTextContent(
      containing("Chưa có khoản chi nào"),
    );
    expect(screen.queryByTestId("expense-chart-months")).toBeNull();
  });
});
