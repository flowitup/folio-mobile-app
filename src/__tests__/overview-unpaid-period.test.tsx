import { render, screen } from "@testing-library/react-native";

import i18n from "@/i18n";
import { OverviewDueTiles } from "@/features/dashboard/overview-due-tiles";
import { formatMoney } from "@/lib/format/money";

/**
 * L0-17 (home part): the unpaid tile says what it counts and over which period, "Lương chưa
 * trả" with the caption "Tất cả các tháng", instead of "Chưa trả" / "Nhân công", which read as
 * this month. The number does not change.
 */
async function renderTiles() {
  await render(
    <OverviewDueTiles
      laborUnpaid={7887.5}
      pendingRefundCount={2}
      pendingRefundTotal={120}
      onPayLabor={jest.fn()}
      onOpenRefunds={jest.fn()}
    />,
  );
}

afterAll(async () => {
  await i18n.changeLanguage("en");
});

describe("home unpaid tile (L0-17)", () => {
  it("names the wages and their period in Vietnamese", async () => {
    await i18n.changeLanguage("vi");
    await renderTiles();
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
    await renderTiles();
    expect(screen.getByText(label)).toBeTruthy();
    expect(
      screen.getByTestId("overview-labor-unpaid-period"),
    ).toHaveTextContent(period);
  });
});
