import { fireEvent, screen, within } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

import i18n from "@/i18n";
import { OverviewHero } from "@/features/dashboard/overview-hero";
import type { HeroSpentExplainerData } from "@/features/explainer/hero-spent-explainer";
import { computeBudgetMetrics } from "@/lib/dashboard/overview-metrics";
import { formatMoney } from "@/lib/format/money";
import { renderWithProviders } from "./helpers/release-qa-fixtures";

/**
 * S3-MOB-13 (po.md §11.4 row 7, gate 7b and 7c; sprint-3 po.md §17.2 rules 7 and 8): the (i) of
 * the home hero's spend figure, mounted beside the hero's label. Owner and admin beside "Còn lại
 * để chi", the site manager beside "Đã chi"; none without a budget, none for a caller who sees
 * no money. Vitry's figures; the list answer is the home's own (handed down, no second request).
 */
const ANSWER = {
  invoices: [],
  total: 0,
  company_spent_total: 87678.5,
  company_cash_advanced_total: 900,
  spent_by_purse_and_type: {
    company: { total: "87678.50", count: 83 },
    personal: { total: "5184.60", count: 4 },
    unassigned: { total: "1861.20", count: 6 },
  },
};
const SPENT = 94724.3;
const onOpenExpenses = jest.fn();
const onRetry = jest.fn();

function data(
  overrides: Partial<HeroSpentExplainerData> = {},
): HeroSpentExplainerData {
  return {
    answer: ANSWER,
    siteName: "Nhà 5 – Vitry",
    laborUnpaid: 13750,
    onRetry,
    onOpenExpenses,
    ...overrides,
  };
}

async function renderHero({
  budget = 185000,
  released = 0,
  canViewBudget = true,
  showMoney = true,
  explainer = data(),
}: {
  budget?: number | null;
  released?: number;
  canViewBudget?: boolean;
  showMoney?: boolean;
  explainer?: HeroSpentExplainerData;
} = {}) {
  await renderWithProviders(
    <OverviewHero
      budget={computeBudgetMetrics(budget, SPENT, released)}
      spentTotal={SPENT}
      spentByCredits={87678.5}
      spentPersonal={5184.6}
      bankRemaining={null}
      canViewBudget={canViewBudget}
      showMoney={showMoney}
      spendExplainer={explainer}
      onAddInvoice={() => {}}
      onAddRelease={() => {}}
      onPayLabor={() => {}}
    />,
  );
}

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});
beforeEach(() => {
  onOpenExpenses.mockReset();
  onRetry.mockReset();
});

describe("(i) of the home hero's spend figure (S3-MOB-13)", () => {
  it("owner: beside “Còn lại để chi”, its own named target; budget minus spent, the hero's string, the purses and both lines", async () => {
    await renderHero();
    const trigger = screen.getByTestId("hero-remaining-explainer");
    expect(trigger.props.accessibilityLabel).toBe(
      "Số này tính thế nào: Còn lại để chi",
    );
    const style = StyleSheet.flatten(trigger.props.style);
    expect(style.width).toBe(Platform.OS === "ios" ? 44 : 48);
    expect(style.height).toBe(Platform.OS === "ios" ? 44 : 48);
    expect(screen.queryByTestId("hero-spent-explainer")).toBeNull();

    await fireEvent.press(trigger);
    const sheet = screen.getByTestId("explainer-sheet");
    expect(within(sheet).getByTestId("explainer-subline")).toHaveTextContent(
      /^Còn lại để chi · Nhà 5 – Vitry · \d\d\/\d\d\/\d{4}$/,
    );
    expect(
      within(sheet).getByTestId("explainer-result-amount"),
    ).toHaveTextContent(formatMoney(90275.7));
    expect(
      within(sheet).getByTestId("explainer-equation").props.accessibilityLabel,
    ).toBe(
      `Đọc là: ngân sách ${formatMoney(185000)} trừ đã chi ${formatMoney(SPENT)}, bằng ${formatMoney(90275.7)}.`,
    );
    expect(
      within(sheet).getByTestId("explainer-site-purse-company"),
    ).toHaveTextContent(`Quỹ công ty · 83 khoản${formatMoney(87678.5)}`);
    expect(within(sheet).getByTestId("explainer-site-cash")).toHaveTextContent(
      `Ô “Quỹ công ty” ghi Đã chi ${formatMoney(88578.5)} vì có thêm ${formatMoney(900)} tiền mặt ứng trước. Tiền mặt ứng trước chưa thành khoản chi nên không nằm trong ${formatMoney(SPENT)}.`,
    );
    // In the note box after its label (D2 FIXED 7.c, PO W5-1): under a subtraction, "Không trừ:".
    expect(within(sheet).getByTestId("explainer-site-wages")).toHaveTextContent(
      `Không trừ: Lương chỉ tính vào “Đã chi” khi đã trả. Lương chưa trả ${formatMoney(13750)} chưa nằm trong số này.`,
    );
    expect(
      within(sheet).getByTestId("explainer-site-wages").props.accessibilityLabel,
    ).toBe(
      `Không trừ: Lương chỉ tính vào “Đã chi” khi đã trả. Lương chưa trả ${formatMoney(13750)} chưa nằm trong số này.`,
    );
    await fireEvent.press(
      within(sheet).getByTestId("explainer-site-see-expenses"),
    );
    expect(onOpenExpenses).toHaveBeenCalledTimes(1);
  });

  it("site manager: beside “Đã chi”, the three purses added up, no budget, no purse legend", async () => {
    await renderHero({ budget: null, canViewBudget: false });
    expect(screen.queryByTestId("hero-remaining-explainer")).toBeNull();
    const trigger = screen.getByTestId("hero-spent-explainer");
    expect(trigger.props.accessibilityLabel).toBe(
      "Số này tính thế nào: Đã chi",
    );
    await fireEvent.press(trigger);
    const sheet = screen.getByTestId("explainer-sheet");
    expect(
      within(sheet).getByTestId("explainer-equation").props.accessibilityLabel,
    ).toBe(
      `Đọc là: quỹ công ty ${formatMoney(87678.5)} cộng quỹ cá nhân ${formatMoney(5184.6)} cộng không thuộc quỹ nào ${formatMoney(1861.2)}, bằng ${formatMoney(SPENT)}.`,
    );
    expect(
      within(sheet).getByTestId("explainer-result-amount"),
    ).toHaveTextContent(formatMoney(SPENT));
    expect(within(sheet).queryByTestId("explainer-site-purses")).toBeNull();
    expect(within(sheet).queryByText(/Ngân sách/)).toBeNull();
    // PO W5-6 (b): no cash sentence for a caller without the "Quỹ công ty" card; the owner's
    // sheet above keeps it word for word.
    expect(within(sheet).queryByTestId("explainer-site-cash")).toBeNull();
    expect(within(sheet).queryByText(/Quỹ công ty”/)).toBeNull();
    // He sees "Lương chưa trả" on his home today: the sentence carries its amount (gate 7c),
    // after "Không có trong phép cộng:" since his figure is a sum.
    expect(within(sheet).getByTestId("explainer-site-wages")).toHaveTextContent(
      `Không có trong phép cộng: Lương chỉ tính vào “Đã chi” khi đã trả. Lương chưa trả ${formatMoney(13750)} chưa nằm trong số này.`,
    );
  });

  it("site manager who does not see “Lương chưa trả”: the line stops after “khi đã trả.”", async () => {
    await renderHero({
      budget: null,
      canViewBudget: false,
      explainer: data({ laborUnpaid: undefined }),
    });
    await fireEvent.press(screen.getByTestId("hero-spent-explainer"));
    expect(screen.getByTestId("explainer-site-wages")).toHaveTextContent(
      "Không có trong phép cộng: Lương chỉ tính vào “Đã chi” khi đã trả.",
    );
  });

  it("shows the error state with “Thử lại”, never a figure, when the answer has no purse breakdown", async () => {
    const { spent_by_purse_and_type: _drop, ...older } = ANSWER;
    await renderHero({ explainer: data({ answer: older }) });
    await fireEvent.press(screen.getByTestId("hero-remaining-explainer"));
    const sheet = screen.getByTestId("explainer-sheet");
    expect(within(sheet).queryByTestId("explainer-equation")).toBeNull();
    expect(within(sheet).queryByTestId("explainer-site-cash")).toBeNull();
    expect(within(sheet).queryByText(containingMoney(90275.7))).toBeNull();
    await fireEvent.press(within(sheet).getByText("Thử lại"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("draws the label row above the figure, so the lower part of the (i)'s 48 box, over the figure's empty top, takes the taps (wave 7 rig: 35 of 49 points before)", async () => {
    await renderHero();
    const row = screen.getByTestId("overview-hero-label-row");
    expect(StyleSheet.flatten(row.props.style).zIndex).toBe(1);
    expect(within(row).getByTestId("hero-remaining-explainer")).toBeTruthy();
    // The figure is the row's later sibling, not inside it: without the zIndex it would be first
    // in the hit test over the 11 px where the two overlap.
    expect(within(row).queryByTestId("overview-remaining")).toBeNull();
    expect(screen.getByTestId("overview-remaining")).toBeTruthy();

    await renderHero({ budget: null, canViewBudget: false });
    const managerRow = screen.getByTestId("overview-hero-label-row");
    expect(StyleSheet.flatten(managerRow.props.style).zIndex).toBe(1);
    expect(within(managerRow).getByTestId("hero-spent-explainer")).toBeTruthy();
  });

  it("draws no (i) without a budget (rule 8), for a caller who sees no money, or without the home's data", async () => {
    // Measured against the released funds, not a budget: "Còn lại để chi" has no budget part.
    await renderHero({ budget: null, released: 120000 });
    expect(screen.queryByTestId("hero-remaining-explainer")).toBeNull();
    expect(screen.queryByTestId("hero-spent-explainer")).toBeNull();
    // Neither a budget nor any release: "Đã chi" with "no budget", and no (i).
    await renderHero({ budget: null, released: 0 });
    expect(screen.queryByTestId("hero-remaining-explainer")).toBeNull();
    expect(screen.queryByTestId("hero-spent-explainer")).toBeNull();
    // A member who sees no money.
    await renderHero({ canViewBudget: false, showMoney: false });
    expect(screen.queryByTestId("hero-spent-explainer")).toBeNull();
    // The hero alone, without the home's answer handed down.
    await renderWithProviders(
      <OverviewHero
        budget={computeBudgetMetrics(185000, SPENT, 0)}
        spentTotal={SPENT}
        spentByCredits={87678.5}
        spentPersonal={5184.6}
        bankRemaining={null}
        onAddInvoice={() => {}}
        onAddRelease={() => {}}
        onPayLabor={() => {}}
      />,
    );
    expect(screen.queryByTestId("hero-remaining-explainer")).toBeNull();
  });
});

function containingMoney(amount: number): RegExp {
  return new RegExp(formatMoney(amount).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}
