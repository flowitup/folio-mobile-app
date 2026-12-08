import { fireEvent, render, screen } from "@testing-library/react-native";

import i18n from "@/i18n";
import { OverviewHero } from "@/features/dashboard/overview-hero";
import { computeBudgetMetrics } from "@/lib/dashboard/overview-metrics";

/**
 * The bank figure's breakdown on the home hero (po.md §14.8): "Không phải tiền NH: {amount} ·
 * {count} khoản" under "Khách đã trả", only when at least one manual "Giải ngân" is flagged, and
 * it opens the same list as "Khách đã trả" (Chi phí on "Giải ngân").
 */
function hero(
  notBankMoney: { total: number; count: number } | undefined,
  onOpen = jest.fn(),
) {
  return (
    <OverviewHero
      budget={computeBudgetMetrics(185000, 94724.3, 94561.68)}
      spentTotal={94724.3}
      spentByCredits={90000}
      spentPersonal={4724.3}
      bankRemaining={185000}
      clientPaid={93061.68}
      onOpenClientPayments={onOpen}
      notBankMoney={notBankMoney}
      canViewBudget
      onAddInvoice={() => {}}
      onAddRelease={() => {}}
      onPayLabor={() => {}}
    />
  );
}

describe("overview hero · Không phải tiền NH", () => {
  beforeEach(() => i18n.changeLanguage("vi"));

  it("reads the flagged rows under the bank figure and opens the Giải ngân list", async () => {
    const onOpen = jest.fn();
    await render(hero({ total: 1500, count: 1 }, onOpen));
    expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
      "Chưa giải ngân 185 000,00 €",
    );
    expect(
      screen.getByTestId("overview-figure-not-bank-money"),
    ).toHaveTextContent("Không phải tiền NH: 1 500,00 € · 1 khoản ›");
    await fireEvent.press(screen.getByTestId("overview-not-bank-money-link"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("has no such line while nothing is flagged, or for an older server", async () => {
    await render(hero({ total: 0, count: 0 }));
    expect(screen.queryByTestId("overview-figure-not-bank-money")).toBeNull();
    await render(hero(undefined));
    expect(screen.queryByTestId("overview-figure-not-bank-money")).toBeNull();
  });
});
