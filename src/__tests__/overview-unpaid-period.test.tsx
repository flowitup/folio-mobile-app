import { fireEvent, render, screen } from "@testing-library/react-native";

import i18n from "@/i18n";
import { NeedsActionCard } from "@/features/dashboard/needs-action-card";
import { formatMoney } from "@/lib/format/money";

/**
 * The home "Cần xử lý" rows (L35, L36, L0-17).
 *
 * - "Lương chưa trả" says what it counts and over which period ("Tất cả các tháng"), instead of
 *   "Chưa trả" / "Nhân công", which read as this month. The number does not change.
 * - "Chờ công ty hoàn" and "Chờ ngân hàng hoàn" (the owner's two names, 09:47Z) are two rows with
 *   two amounts and two counts. One expense can wait on both sides (B-126), so nothing on the
 *   card adds them, and the line "không cộng hai số này" is gone (owner, Part C row 5).
 */
const onPayLabor = jest.fn();
const onOpenCompanyRefunds = jest.fn();
const onOpenBankRefunds = jest.fn();

async function renderCard(
  overrides: Partial<Parameters<typeof NeedsActionCard>[0]> = {},
) {
  await render(
    <NeedsActionCard
      laborUnpaid={7887.5}
      companyRefund={{ count: 3, total: 1584.6 }}
      bankRefund={{ count: 5, total: 1977.96 }}
      onPayLabor={onPayLabor}
      onOpenCompanyRefunds={onOpenCompanyRefunds}
      onOpenBankRefunds={onOpenBankRefunds}
      {...overrides}
    />,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

afterAll(async () => {
  await i18n.changeLanguage("en");
});

describe("home unpaid row (L0-17, L35)", () => {
  it("names the wages and their period in Vietnamese", async () => {
    await i18n.changeLanguage("vi");
    await renderCard();
    expect(screen.getByText("Lương chưa trả")).toBeTruthy();
    expect(
      screen.getByTestId("overview-labor-unpaid-period"),
    ).toHaveTextContent("Tất cả các tháng");
    expect(screen.queryByText("Nhân công")).toBeNull();
    // Same figure as before.
    expect(
      screen.getByTestId("overview-labor-unpaid-amount"),
    ).toHaveTextContent(formatMoney(7887.5));
  });

  it.each([
    ["fr", "Salaires à payer", "Tous les mois"],
    ["en", "Unpaid wages", "All months"],
  ])("says the same in %s", async (language, label, period) => {
    await i18n.changeLanguage(language);
    await renderCard();
    expect(screen.getByText(label)).toBeTruthy();
    expect(
      screen.getByTestId("overview-labor-unpaid-period"),
    ).toHaveTextContent(period);
  });

  it("opens the pay list from the row, which replaces the 'Trả ngay' button", async () => {
    await i18n.changeLanguage("vi");
    await renderCard();
    await fireEvent.press(screen.getByTestId("overview-labor-unpaid"));
    expect(onPayLabor).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Trả ngay")).toBeNull();
  });
});

describe("the two 'chờ hoàn' rows (L36)", () => {
  it("shows the owner's two names, each with its own amount and count, in Vietnamese", async () => {
    await i18n.changeLanguage("vi");
    await renderCard();
    expect(screen.getByText("Chờ công ty hoàn")).toBeTruthy();
    expect(screen.getByText("Chờ ngân hàng hoàn")).toBeTruthy();
    expect(screen.getByTestId("overview-figure-pending")).toHaveTextContent(
      formatMoney(1584.6),
    );
    expect(
      screen.getByTestId("overview-figure-bank-pending"),
    ).toHaveTextContent(formatMoney(1977.96));
    expect(screen.getByText("3 khoản · công ty")).toBeTruthy();
    expect(screen.getByText("5 khoản")).toBeTruthy();
  });

  it("never adds the two figures, and the 'không cộng' line is gone", async () => {
    await i18n.changeLanguage("vi");
    await renderCard();
    // 1 584,60 + 1 977,96 = 3 562,56 €: no total anywhere on the card.
    expect(screen.queryByText(new RegExp(formatMoney(3562.56)))).toBeNull();
    expect(screen.queryByText(/không cộng/i)).toBeNull();
    expect(screen.queryByText(/8 khoản/)).toBeNull();
  });

  it.each([
    ["fr", "Remboursable · entreprise", "Remboursable · banque", "5 dépenses"],
    ["en", "Refundable · company", "Refundable · bank", "5 items"],
  ])(
    "keeps today's %s labels of the two figures (French and English wait for their reader)",
    async (language, company, bank, bankCount) => {
      await i18n.changeLanguage(language);
      await renderCard();
      expect(screen.getByText(company)).toBeTruthy();
      expect(screen.getByText(bank)).toBeTruthy();
      expect(screen.getByText(bankCount)).toBeTruthy();
    },
  );

  it("opens each row's own list", async () => {
    await renderCard();
    await fireEvent.press(screen.getByTestId("overview-pending-refunds"));
    expect(onOpenCompanyRefunds).toHaveBeenCalledTimes(1);
    expect(onOpenBankRefunds).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("overview-bank-refunds"));
    expect(onOpenBankRefunds).toHaveBeenCalledTimes(1);
  });

  it("keeps both rows at 0,00 €, as plain lines with nothing to open", async () => {
    await i18n.changeLanguage("vi");
    await renderCard({
      laborUnpaid: 0,
      companyRefund: { count: 0, total: 0 },
      bankRefund: { count: 0, total: 0 },
    });
    expect(screen.getByTestId("overview-figure-pending")).toHaveTextContent(
      formatMoney(0),
    );
    expect(
      screen.getByTestId("overview-figure-bank-pending"),
    ).toHaveTextContent(formatMoney(0));
    expect(screen.queryByTestId("overview-labor-unpaid")).toBeNull();
    expect(screen.queryByTestId("overview-pending-refunds")).toBeNull();
    expect(screen.queryByTestId("overview-bank-refunds")).toBeNull();
  });

  it("drops the bank row for a caller who does not get the bank figure", async () => {
    await renderCard({ bankRefund: null });
    expect(screen.getByTestId("overview-company-refund-row")).toBeTruthy();
    expect(screen.queryByTestId("overview-bank-refund-row")).toBeNull();
    expect(screen.queryByTestId("overview-figure-bank-pending")).toBeNull();
  });
});
