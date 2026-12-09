import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import i18n from "@/i18n";
import { OverviewHero } from "@/features/dashboard/overview-hero";
import { computeBudgetMetrics } from "@/lib/dashboard/overview-metrics";
import { renderWithProviders } from "./helpers/release-qa-fixtures";

/**
 * Mac round 5, check 1 (iOS): the home hero's label read "CÒN LẠI ĐÊ CHI", the hook of "Ể" cut
 * at the top of the label's box (iOS draws a Text only inside its box; in Inter the "Ể" reaches
 * 0.136 em above the font's ascent). The label gets room above its line, with the text size, and
 * gives it back with a negative margin: the hook is drawn and nothing moves.
 */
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

const SPENT = 94724.3;
const LABEL_SIZE = 11;
/** How far the top of Inter's "Ể" (1.105 em) rises above the font's ascent (0.969 em). */
const HOOK_OVER_ASCENT_EM = 0.136;

async function renderHero(canViewBudget: boolean) {
  await renderWithProviders(
    <OverviewHero
      budget={computeBudgetMetrics(canViewBudget ? 185000 : null, SPENT, 0)}
      spentTotal={SPENT}
      spentByCredits={87678.5}
      spentPersonal={5184.6}
      bankRemaining={null}
      canViewBudget={canViewBudget}
      onAddInvoice={() => {}}
      onAddRelease={() => {}}
      onPayLabor={() => {}}
    />,
  );
}

function labelRoom() {
  const label = screen.getByTestId("overview-hero-label");
  const style = StyleSheet.flatten(label.props.style) as {
    paddingTop?: number;
    marginTop?: number;
  };
  return { text: label.props.children as string, ...style };
}

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});
afterEach(() => {
  mockFontScale = 1;
});

describe("home hero label: room for the marks above a capital (Mac round 5, check 1)", () => {
  it("gives the owner's and the site manager's label room above the line and takes it back, so nothing moves", async () => {
    await renderHero(true);
    expect(labelRoom()).toEqual({
      text: "Còn lại để chi",
      paddingTop: 3,
      marginTop: -3,
    });

    await renderHero(false);
    expect(labelRoom()).toEqual({
      text: "Đã chi",
      paddingTop: 3,
      marginTop: -3,
    });
  });

  it.each([
    [1, 3],
    [1.3, 3],
    [2.643, 6],
    [3.12, 7],
  ])(
    "at text size × %p the room is %p pt, above the hook's height at that size",
    async (fontScale, room) => {
      mockFontScale = fontScale;
      await renderHero(true);
      const { paddingTop, marginTop } = labelRoom();
      expect(paddingTop).toBe(room);
      expect(marginTop).toBe(-room);
      expect(paddingTop).toBeGreaterThan(
        HOOK_OVER_ASCENT_EM * LABEL_SIZE * fontScale,
      );
    },
  );
});
