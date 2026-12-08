/**
 * T-07 (D3-003, D2-008, D1-033, J3-025): at 360-390 px the Chi phí purse cards cut the purse
 * name to "X…", the amount, and the word "vượt mức" — which was the only sign that a purse is
 * overspent, since the figure printed the absolute value. Now an overspent purse prints a real
 * minus sign (U+2212) with the status word on its own line, the name may take two lines, and
 * under 375 px the two cards stack in one column instead of sharing the row.
 */

import { screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import i18n from "@/i18n";
import {
  PURSE_CARDS_STACK_BELOW,
  PurseCard,
  PurseCardRow,
} from "@/features/invoices/expense-cards";
import { formatMoney } from "@/lib/format/money";

import { renderWithProviders } from "./helpers/release-qa-fixtures";

const DEFAULT_WINDOW = Dimensions.get("window");

function setWindowWidth(width: number) {
  Dimensions.set({
    window: { ...DEFAULT_WINDOW, width, height: 780 },
    screen: { ...DEFAULT_WINDOW, width, height: 780 },
  });
}

/** The Vitry hero as seeded: company purse in credit, personal purse spent past its release. */
function renderPurses() {
  return renderWithProviders(
    <PurseCardRow>
      <PurseCard
        testID="company"
        label="Xây Dựng Minh An"
        released={93061.68}
        spent={88078.5}
        tone="company"
      />
      <PurseCard
        testID="personal"
        label={i18n.t("invoices.summary.personalPurse")}
        released={1500}
        spent={5184.6}
        tone="personal"
      />
    </PurseCardRow>,
  );
}

/** flex-direction as the test renderer sees it: NativeWind style, or the class it came from. */
function isRow(testID: string): boolean {
  const node = screen.getByTestId(testID);
  const style = StyleSheet.flatten(node.props.style) ?? {};
  const className = String(node.props.className ?? "");
  return style.flexDirection === "row" || /\bflex-row\b/.test(className);
}

function grows(testID: string): boolean {
  const node = screen.getByTestId(testID);
  const style = StyleSheet.flatten(node.props.style) ?? {};
  const className = String(node.props.className ?? "");
  return style.flex === 1 || /\bflex-1\b/.test(className);
}

describe("PurseCard at 360 px (Android 360 dp)", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("vi");
  });
  afterEach(() => {
    setWindowWidth(DEFAULT_WINDOW.width);
  });

  it("prints an overspent purse with a real minus sign and the status on its own line", async () => {
    setWindowWidth(360);
    await renderPurses();

    const figure = screen.getByTestId("personal-figure");
    expect(figure).toHaveTextContent(`−${formatMoney(3684.6)}`);
    // The status word is no longer a child of the one-line figure that got cut.
    expect(screen.getByTestId("personal-status")).toHaveTextContent(
      i18n.t("invoices.summary.overLower"),
    );
    expect(figure.props.numberOfLines).toBe(1);
    expect(screen.getByTestId("personal-status").props.numberOfLines).toBe(
      undefined,
    );
  });

  it("keeps a purse in credit unsigned, with 'còn lại' under it", async () => {
    setWindowWidth(360);
    await renderPurses();

    expect(screen.getByTestId("company-figure")).toHaveTextContent(
      formatMoney(4983.18),
    );
    expect(screen.getByTestId("company-status")).toHaveTextContent(
      i18n.t("invoices.summary.left"),
    );
  });

  it("lets the purse name use two lines", async () => {
    setWindowWidth(360);
    await renderPurses();

    expect(screen.getByTestId("company-label").props.numberOfLines).toBe(2);
  });

  it("stacks the two cards in one column, each card full width", async () => {
    setWindowWidth(360);
    await renderPurses();

    expect(isRow("expenses-purses")).toBe(false);
    // flex: 1 in a column inside the scroll view would squash the cards to zero height.
    expect(grows("company")).toBe(false);
    expect(grows("personal")).toBe(false);
  });
});

describe("PurseCardRow from 375 px", () => {
  afterEach(() => {
    setWindowWidth(DEFAULT_WINDOW.width);
  });

  it.each([PURSE_CARDS_STACK_BELOW, 390])(
    "keeps the two cards side by side at %i px",
    async (width) => {
      setWindowWidth(width);
      await renderPurses();

      expect(isRow("expenses-purses")).toBe(true);
      expect(grows("company")).toBe(true);
      expect(grows("personal")).toBe(true);
    },
  );
});
