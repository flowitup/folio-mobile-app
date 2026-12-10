/**
 * Mac round 5, Android (`and__s4r5-16b.png`; PO W8-6 finding 1): at 150 % text on a 360 dp
 * phone, Chi phí's month header read "Tháng 11 năm 202621 862,54" and its "€" was off the
 * screen. An amount is never cut: from the large text size on, the total goes under the month's
 * title (as the rows of S4-H-2 do); below that size the row stays, the title wraps at a space
 * and the total keeps its width. Same words, same text sizes, same right edge (33 from it).
 */

import { render, screen } from "@testing-library/react-native";

import "@/i18n";
import { MonthSectionHeader } from "@/features/invoices/expense-cards";

// The phone's text size: 1 by default, 1.5 for Android's "Font size" 150 %.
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

function classes(testID: string): string[] {
  return String(screen.getByTestId(testID).props.className).split(/\s+/);
}

async function renderNovember(): Promise<void> {
  await render(
    <MonthSectionHeader label="tháng 11 năm 2026" total={21862.54} />,
  );
}

afterEach(() => {
  mockFontScale = 1;
});

describe("Chi phí month header at large text (Mac round 5, Android 150 % at 360 dp)", () => {
  it("at 150 % puts the total under the title, whole with its €", async () => {
    mockFontScale = 1.5;
    await renderNovember();

    expect(classes("expenses-month-header")).not.toContain("flex-row");
    expect(classes("expenses-month-header-total")).toContain("mt-0.5");
    expect(
      screen.getByTestId("expenses-month-header-title").props.children,
    ).toBe("Tháng 11 năm 2026");
    expect(
      screen.getByTestId("expenses-month-header-total").props.children,
    ).toMatch(/^21\s862,54\s€$/);
    // Never a smaller text, and the header keeps the amounts' right edge.
    expect(classes("expenses-month-header-title")).toContain("text-[15px]");
    expect(classes("expenses-month-header-total")).toContain("text-[14px]");
    expect(classes("expenses-month-header")).toContain("pr-[17px]");
  });

  it("at 100 % keeps title and total on one row; the title may wrap, the total never shrinks", async () => {
    await renderNovember();

    expect(classes("expenses-month-header")).toEqual(
      expect.arrayContaining(["flex-row", "justify-between", "gap-2"]),
    );
    expect(classes("expenses-month-header-title")).toEqual(
      expect.arrayContaining(["min-w-0", "shrink"]),
    );
    expect(classes("expenses-month-header-total")).toContain("shrink-0");
    expect(classes("expenses-month-header-total")).not.toContain("mt-0.5");
    expect(
      screen.getByTestId("expenses-month-header-total").props.children,
    ).toMatch(/^21\s862,54\s€$/);
  });

  it("at iOS xxLarge (1.235, under the large text size) keeps the row the same way", async () => {
    mockFontScale = 1.235;
    await renderNovember();

    expect(classes("expenses-month-header")).toContain("flex-row");
    expect(classes("expenses-month-header-title")).toContain("shrink");
    expect(classes("expenses-month-header-total")).toContain("shrink-0");
  });
});
