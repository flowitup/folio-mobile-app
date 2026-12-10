import { fireEvent, screen, within } from "@testing-library/react-native";

import i18n from "@/i18n";
import { FourMonthSpendCard } from "@/features/dashboard/four-month-spend-card";
import {
  fourMonthCardState,
  type FourMonthCardState,
  type FourMonthSpend,
} from "@/lib/dashboard/four-month-spend";
import {
  formatMoney,
  formatMoneyKilo,
  formatMoneyKiloParts,
} from "@/lib/format/money";
import { containing, renderWithProviders } from "./helpers/release-qa-fixtures";

// The phone's text size: 1 by default; 1.5 is Android "Font size" 150 % (W3-4).
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 360,
    height: 780,
    scale: 3,
    fontScale: mockFontScale,
  }),
}));

afterEach(() => {
  mockFontScale = 1;
});

const REF = new Date(2026, 11, 8); // 8 Dec 2026, the drawing's day

/** Vitry on 08/12/2026 (gate C19): four months to the cent, legend = Đã chi 94 724,30 €. */
const VITRY: FourMonthSpend = {
  columns: [
    {
      key: "2026-09",
      total: 34973.48,
      byType: { labor: 26000, materials_services: 8900, others: 73.48 },
    },
    {
      key: "2026-10",
      total: 33072.68,
      byType: { labor: 25000, materials_services: 8000, others: 72.68 },
    },
    {
      key: "2026-11",
      total: 21862.54,
      byType: { labor: 14802.5, materials_services: 7013.6, others: 46.44 },
    },
    {
      key: "2026-12",
      total: 4815.6,
      byType: { labor: 0, materials_services: 4815.6, others: 0 },
    },
  ],
  byType: [
    { type: "labor", total: 65802.5 },
    { type: "materials_services", total: 28729.2 },
    { type: "others", total: 192.6 },
  ],
  total: 94724.3,
  spent: 94724.3,
  equalsSpent: true,
  empty: false,
  throughDay: 8,
};

const READY: FourMonthCardState = { kind: "ready" };

async function renderCard(
  state: FourMonthCardState,
  spend: FourMonthSpend | null = VITRY,
  onRetry = jest.fn(),
) {
  await renderWithProviders(
    <FourMonthSpendCard
      state={state}
      spend={spend}
      referenceDate={REF}
      onRetry={onRetry}
    />,
  );
  return onRetry;
}

/** Every text in the tree, joined: what a screen shows, whatever the node. */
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

describe("formatMoneyKilo (S3-MOB-14 column labels)", () => {
  it("writes every label in k€ with one decimal, 0,0 k€ for a month with no expense", () => {
    expect(formatMoneyKilo(34973.48)).toBe("35,0 k€");
    expect(formatMoneyKilo(4815.6)).toBe("4,8 k€");
    expect(formatMoneyKilo(0)).toBe("0,0 k€");
    // Under a thousand it stays in k€, never "850 €", so the four labels read alike.
    expect(formatMoneyKilo(850)).toBe("0,9 k€");
    expect(formatMoneyKiloParts(33072.68)).toEqual({
      number: "33,1",
      unit: "k€",
    });
    expect(formatMoneyKilo(null)).toBe("—");
  });
});

describe("fourMonthCardState (po.md §11.4 row 8, TL C18)", () => {
  const base = {
    hasData: true,
    loadedAt: 1,
    loadedDay: "2026-12-08",
    today: "2026-12-08",
    failed: false,
    networkFailure: false,
    slow: false,
  };

  it("shows today's figures once loaded, a skeleton before", () => {
    expect(fourMonthCardState(base)).toEqual({ kind: "ready" });
    expect(fourMonthCardState({ ...base, hasData: false })).toEqual({
      kind: "loading",
    });
  });

  it("nothing loaded and no answer: offline; an answer that is an error: the error piece", () => {
    const none = { ...base, hasData: false, failed: true };
    expect(fourMonthCardState({ ...none, networkFailure: true })).toEqual({
      kind: "offline",
    });
    expect(fourMonthCardState(none)).toEqual({ kind: "error" });
  });

  it("keeps the same day's figures under the weak-network line when a refresh fails or runs long", () => {
    expect(fourMonthCardState({ ...base, failed: true })).toEqual({
      kind: "weak",
      loadedAt: 1,
    });
    expect(fourMonthCardState({ ...base, slow: true })).toEqual({
      kind: "weak",
      loadedAt: 1,
    });
  });

  it("never shows another day's figures: offline or error piece, or a skeleton while today's load", () => {
    const yesterday = { ...base, loadedDay: "2026-12-07" };
    expect(
      fourMonthCardState({ ...yesterday, failed: true, networkFailure: true }),
    ).toEqual({ kind: "offline" });
    expect(fourMonthCardState({ ...yesterday, failed: true })).toEqual({
      kind: "error",
    });
    expect(fourMonthCardState({ ...yesterday, slow: true })).toEqual({
      kind: "offline",
    });
    expect(fourMonthCardState(yesterday)).toEqual({ kind: "loading" });
  });
});

describe("FourMonthSpendCard (S3-MOB-14, po.md §17.9)", () => {
  it("draws Vitry's four columns in k€, the period line, the legend in full and Cộng 4 tháng = Đã chi", async () => {
    await renderCard(READY);

    const header = within(screen.getByTestId("home-four-months-header"));
    expect(header.getByText("Chi 4 tháng")).toBeTruthy();
    expect(header.getByText("Xem bảng")).toBeTruthy();
    expect(screen.getByTestId("home-four-months-period")).toHaveTextContent(
      "09/2026 – 08/12/2026 · lương tính vào tháng của công",
    );
    for (const [key, label] of [
      ["2026-09", "35,0 k€"],
      ["2026-10", "33,1 k€"],
      ["2026-11", "21,9 k€"],
      ["2026-12", "4,8 k€"],
    ])
      expect(
        screen.getByTestId(`home-four-months-label-${key}`),
      ).toHaveTextContent(label);
    expect(
      screen.getByTestId("home-four-months-tick-2026-09"),
    ).toHaveTextContent("T9");
    expect(
      screen.getByTestId("home-four-months-tick-2026-12"),
    ).toHaveTextContent("T12 · 1–8/12");
    // A screen reader hears each month with its full amount, never only "35,0 k€".
    expect(
      screen.getByTestId("home-four-months-col-2026-09").props
        .accessibilityLabel,
    ).toBe(`09/2026: ${formatMoney(34973.48)}`);
    expect(
      screen.getByTestId("home-four-months-legend-labor"),
    ).toHaveTextContent(`Nhân công${formatMoney(65802.5)}`);
    expect(
      screen.getByTestId("home-four-months-legend-materials_services"),
    ).toHaveTextContent(`Vật tư & dịch vụ${formatMoney(28729.2)}`);
    expect(
      screen.getByTestId("home-four-months-legend-others"),
    ).toHaveTextContent(`Khác${formatMoney(192.6)}`);
    expect(screen.getByTestId("home-four-months-total")).toHaveTextContent(
      `Cộng 4 tháng = Đã chi${formatMoney(94724.3)}`,
    );
    // The diagrams' entry waits for S3-MOB-15 in the same build (§17.9, §17.14 B4).
    expect(allText()).not.toContain("Xem bằng sơ đồ");
    // Legend rows are plain text, not buttons (J2.md:24 (3)).
    expect(
      screen.getByTestId("home-four-months-legend-labor").props
        .accessibilityRole,
    ).toBeUndefined();
  });

  it('says "Cộng 4 tháng {tổng}" without "= Đã chi" when the months do not hold every expense', async () => {
    await renderCard(READY, {
      ...VITRY,
      spent: 95000,
      equalsSpent: false,
    });
    expect(screen.getByTestId("home-four-months-total")).toHaveTextContent(
      `Cộng 4 tháng${formatMoney(94724.3)}`,
    );
    expect(allText()).not.toContain("= Đã chi");
    expect(allText()).not.toContain(formatMoney(95000));
  });

  it('labels a month with no expense "0,0 k€"', async () => {
    const columns = VITRY.columns.map((c) =>
      c.key === "2026-12"
        ? {
            ...c,
            total: 0,
            byType: { labor: 0, materials_services: 0, others: 0 },
          }
        : c,
    );
    await renderCard(READY, { ...VITRY, columns, equalsSpent: false });
    expect(
      screen.getByTestId("home-four-months-label-2026-12"),
    ).toHaveTextContent("0,0 k€");
  });

  it("at 150 % puts the number on one line and k€ on the next, never cut or capped (W3-4)", async () => {
    mockFontScale = 1.5;
    await renderCard(READY);
    const label = screen.getByTestId("home-four-months-label-2026-09");
    expect(label).toHaveTextContent("35,0k€");
    expect(screen.getAllByText("k€")).toHaveLength(4);
    expect(screen.getByText("35,0")).toBeTruthy();
    expect(screen.queryByText("35,0 k€")).toBeNull();
    // No text size cap anywhere on the card.
    const capped: unknown[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object") return;
      const el = node as {
        props?: Record<string, unknown>;
        children?: unknown;
      };
      if (el.props?.maxFontSizeMultiplier != null) capped.push(el);
      walk(el.children);
    };
    walk(screen.toJSON());
    expect(capped).toHaveLength(0);
  });

  it("keeps one line per label at the default size", async () => {
    await renderCard(READY);
    expect(screen.queryAllByText("k€")).toHaveLength(0);
    expect(screen.getByText("35,0 k€")).toBeTruthy();
  });

  it("loads in grey blocks: no figure, no 0,0 k€, no Xem bảng", async () => {
    await renderCard({ kind: "loading" }, null);
    expect(screen.getByTestId("home-four-months-loading")).toBeTruthy();
    expect(screen.getByText("Chi 4 tháng")).toBeTruthy();
    expect(allText()).not.toMatch(/€/);
    expect(screen.queryByText("Xem bảng")).toBeNull();
  });

  it('offline: "Không tải được vì mất mạng" and "Thử lại", no figure and no second sentence', async () => {
    const onRetry = await renderCard({ kind: "offline" }, null);
    expect(screen.getByText("Không tải được vì mất mạng")).toBeTruthy();
    expect(allText()).not.toContain("Không có số nào được hiện");
    expect(allText()).not.toMatch(/€/);
    expect(screen.queryByText("Xem bảng")).toBeNull();
    await fireEvent.press(screen.getByText("Thử lại"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("another failure says Không tải được with Thử lại", async () => {
    await renderCard({ kind: "error" }, VITRY);
    expect(screen.getByText("Không tải được")).toBeTruthy();
    expect(allText()).not.toMatch(/€/);
  });

  it("weak network: the same day's figures stay under 'Mạng yếu: đây là số lúc 07:42…' with Thử lại", async () => {
    const loadedAt = new Date(2026, 11, 8, 7, 42).getTime();
    const onRetry = await renderCard({ kind: "weak", loadedAt });
    const line = "Mạng yếu: đây là số lúc 07:42, chưa cập nhật được.";
    expect(
      screen.getByTestId("home-four-months-weak-message"),
    ).toHaveTextContent(line);
    expect(
      screen.getByTestId("home-four-months-label-2026-09"),
    ).toHaveTextContent("35,0 k€");
    await fireEvent.press(screen.getByTestId("home-four-months-weak-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    // The same time on "Xem bảng".
    expect(screen.getByTestId("home-four-months-table-weak")).toHaveTextContent(
      line,
    );
  });

  it('a site with no expense in the window says "Chưa có chi phí trong 4 tháng"', async () => {
    const columns = VITRY.columns.map((c) => ({
      ...c,
      total: 0,
      byType: { labor: 0, materials_services: 0, others: 0 },
    }));
    await renderCard(READY, {
      ...VITRY,
      columns,
      byType: VITRY.byType.map((b) => ({ ...b, total: 0 })),
      total: 0,
      spent: 0,
      empty: true,
    });
    expect(screen.getByTestId("home-four-months-empty")).toHaveTextContent(
      "Chưa có chi phí trong 4 tháng",
    );
    expect(allText()).not.toContain("k€");
    expect(screen.queryByText("Xem bảng")).toBeNull();
  });

  it('"Xem bảng" (the whole header row, 48 high) gives every month and type to the cent', async () => {
    await renderCard(READY);
    const header = screen.getByTestId("home-four-months-header");
    expect(header.props.accessibilityRole).toBe("button");
    expect(header.props.style).toEqual(
      expect.objectContaining({ minHeight: 48 }),
    );
    await fireEvent.press(header);
    // The sheet itself gives no inset: the table keeps 16 from both edges, as every sheet.
    expect(screen.getByTestId("home-four-months-table").props.style).toEqual(
      expect.objectContaining({ padding: 16 }),
    );
    const sept = screen.getByTestId("home-four-months-table-2026-09");
    expect(sept).toHaveTextContent(
      `09/2026${formatMoney(34973.48)}Nhân công${formatMoney(26000)}Vật tư & dịch vụ${formatMoney(8900)}Khác${formatMoney(73.48)}`,
    );
    expect(
      screen.getByTestId("home-four-months-table-2026-12"),
    ).toHaveTextContent(containing(`12/2026 · 1–8/12${formatMoney(4815.6)}`));
  });

  it("speaks French through its own keys", async () => {
    await i18n.changeLanguage("fr");
    try {
      await renderCard(READY);
      expect(
        within(screen.getByTestId("home-four-months-header")).getByText(
          "Dépenses sur 4 mois",
        ),
      ).toBeTruthy();
      expect(screen.getByTestId("home-four-months-total")).toHaveTextContent(
        `Total sur 4 mois = Dépensé${formatMoney(94724.3)}`,
      );
    } finally {
      await i18n.changeLanguage("vi");
    }
  });
});
