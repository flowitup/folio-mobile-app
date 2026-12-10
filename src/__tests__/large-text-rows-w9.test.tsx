import { render, screen, within } from "@testing-library/react-native";

import { NeedsActionCard } from "@/features/dashboard/needs-action-card";
import { OwedRow } from "@/features/labor/owed-workers";
import { LARGE_TEXT_SCALE } from "@/lib/hooks/use-large-text";
import i18n from "@/i18n";

/**
 * Wave 9 (Android round 4 at 360 dp / 150 %, FR home "Rembou / rsable · entreprise"; iOS round
 * 4 at Larger Text, Lương "Luca / s D…"): a title or a name beside its amount had too little
 * width for a whole word. From the phone's text size LARGE_TEXT_SCALE on, the amount goes under
 * the title (or the name and months) and the text has the row's width. Below it, nothing moves.
 */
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

const ROW_ID = "owed-row-w1";

async function renderOwed() {
  await render(
    <OwedRow
      name="Lucas Dubois"
      amount="700,00 €"
      caption="Tháng 11"
      first
      onPress={() => {}}
      testID={ROW_ID}
    />,
  );
}

async function renderHome() {
  await render(
    <NeedsActionCard
      laborUnpaid={16537.5}
      companyRefund={{ count: 1, total: 117.6 }}
      bankRefund={{ count: 1, total: 40 }}
      onPayLabor={() => {}}
      onOpenCompanyRefunds={() => {}}
      onOpenBankRefunds={() => {}}
    />,
  );
}

describe("rows of title and amount at large text sizes (wave 9)", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("fr");
  });
  afterAll(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => {
    mockFontScale = 1;
  });

  it("starts at 1.3: Android 150 % and iOS from xxxLarge (1.353) on, not xxLarge (1.235)", () => {
    expect(LARGE_TEXT_SCALE).toBe(1.3);
    expect(LARGE_TEXT_SCALE).toBeGreaterThan(1.235);
    expect(LARGE_TEXT_SCALE).toBeLessThanOrEqual(1.353);
  });

  it("Lương: keeps name | amount | chevron side by side at 100 %", async () => {
    await renderOwed();
    expect(
      within(screen.getByTestId(`main-${ROW_ID}`)).queryByText("700,00 €"),
    ).toBeNull();
    expect(screen.getByTestId(`amount-${ROW_ID}`)).toHaveTextContent(
      "700,00 €",
    );
  });

  it("Lương: puts the amount under the name and months at 150 %", async () => {
    mockFontScale = 1.5;
    await renderOwed();
    const main = within(screen.getByTestId(`main-${ROW_ID}`));
    expect(main.getByText("Lucas Dubois")).toBeTruthy();
    expect(main.getByText("Tháng 11")).toBeTruthy();
    expect(main.getByText("700,00 €")).toBeTruthy();
    // Still one sentence for the screen reader, name first.
    expect(screen.getByTestId(ROW_ID).props.accessibilityLabel).toBe(
      "Lucas Dubois, 700,00 €, Tháng 11",
    );
  });

  it("home 'Cần xử lý': keeps title | amount side by side at 100 %", async () => {
    await renderHome();
    expect(
      within(screen.getByTestId("main-overview-pending-refunds")).queryByTestId(
        "overview-figure-pending",
      ),
    ).toBeNull();
  });

  it("home 'Cần xử lý': puts each amount under its title and caption at 150 %", async () => {
    mockFontScale = 1.5;
    await renderHome();
    for (const [main, amount] of [
      ["main-overview-pending-refunds", "overview-figure-pending"],
      ["main-overview-bank-refunds", "overview-figure-bank-pending"],
      ["main-overview-labor-unpaid", "overview-labor-unpaid-amount"],
    ]) {
      const figure = within(screen.getByTestId(main)).getByTestId(amount);
      expect(figure.props.className).toMatch(/\bmt-0\.5\b/);
      expect(figure.props.className).not.toMatch(/\bshrink-0\b/);
    }
  });
});
