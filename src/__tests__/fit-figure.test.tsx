import { fireEvent, render, screen } from "@testing-library/react-native";

import { FitFigure } from "@/features/dashboard/fit-figure";
import { KpiRow } from "@/features/labor/kpi-row";
import {
  fitFontSize,
  kpiCardWidth,
  kpiColumns,
  monoTextWidth,
} from "@/lib/dashboard/fit-figure";
import { Text } from "react-native";

// The phone's text size: 1 by default; F1 sets 1.5 (Android 150 %) and 2.643 (iOS
// accessibility-extra-large, J2-040's size).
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

/** P-11: an amount shrinks to its box, then wraps — never "415,00…". */
describe("fitFontSize", () => {
  it("keeps the size when the figure fits or the box is not laid out yet", () => {
    expect(fitFontSize("415,00 €", 200, 18)).toEqual({
      fontSize: 18,
      wrap: false,
    });
    expect(fitFontSize("415,00 €", 0, 18)).toEqual({
      fontSize: 18,
      wrap: false,
    });
  });

  it("shrinks down to the minimum scale", () => {
    const width = monoTextWidth("415,00 €", 18) * 0.8;
    const fit = fitFontSize("415,00 €", width, 18);
    expect(fit.wrap).toBe(false);
    expect(fit.fontSize).toBeLessThan(18);
    expect(fit.fontSize).toBeGreaterThanOrEqual(18 * 0.7);
    expect(monoTextWidth("415,00 €", fit.fontSize)).toBeLessThanOrEqual(width);
  });

  it("wraps instead of shrinking past the minimum scale", () => {
    expect(fitFontSize("123.456,00 €", 40, 18)).toEqual({
      fontSize: 18 * 0.7,
      wrap: true,
    });
  });
});

describe("kpiColumns", () => {
  it("keeps three cards on a row while each fits its widest figure", () => {
    expect(kpiColumns(3, 600, 8, 120)).toBe(3);
  });

  it("goes to two columns on a 360 px phone with a wide amount", () => {
    const minWidth = kpiCardWidth(["40", "0", "8.715,00 €"], 18);
    // 360 px screen − 2 × 16 px gutter.
    expect(kpiColumns(3, 328, 8, minWidth)).toBe(2);
  });

  it("never splits one card, and keeps two side by side while both fit", () => {
    expect(kpiColumns(1, 100, 8, 400)).toBe(1);
    expect(kpiColumns(2, 328, 8, 150)).toBe(2);
  });

  it("F1: gives each card the whole row when two no longer fit their figures", () => {
    expect(kpiColumns(2, 100, 8, 400)).toBe(1);
    // Nhân công › Tổng hợp on a 360 px phone: "498,5", "0", "582,50 €" at 18.
    const minWidth = kpiCardWidth(["498,5", "0", "582,50 €"], 18);
    expect(kpiColumns(3, 328, 8, minWidth)).toBe(3);
    expect(kpiColumns(3, 328, 8, minWidth * 1.5)).toBe(2);
    expect(kpiColumns(3, 328, 8, minWidth * 2.643)).toBe(1);
  });
});

describe("FitFigure", () => {
  it("shows the whole amount on one line, smaller once laid out in a narrow box", async () => {
    await render(<FitFigure testID="fig" text="415,00 €" size={18} />);
    const figure = screen.getByTestId("fig");
    expect(figure).toHaveTextContent("415,00 €");
    expect(figure.props.numberOfLines).toBe(1);
    await fireEvent(screen.getByTestId("fig-box"), "layout", {
      nativeEvent: { layout: { width: 60, height: 20, x: 0, y: 0 } },
    });
    const after = screen.getByTestId("fig");
    expect(after.props.numberOfLines).toBe(2);
    expect(after.props.style).toMatchObject({ fontSize: 18 * 0.7 });
  });
});

describe("FitFigure at large text (F1)", () => {
  const layout = (width: number) => ({
    nativeEvent: { layout: { width, height: 20, x: 0, y: 0 } },
  });

  it("fits the figure to the box as the phone draws it, times the text size", async () => {
    // "415,00 €" at 18 needs about 89 pt: one line in 120 pt at 100 % and at 1.2.
    mockFontScale = 1.2;
    await render(<FitFigure testID="fig" text="415,00 €" size={18} />);
    await fireEvent(screen.getByTestId("fig-box"), "layout", layout(120));
    expect(screen.getByTestId("fig").props.numberOfLines).toBe(1);
    expect(screen.getByTestId("fig").props.style).toMatchObject({
      fontSize: 18,
    });
  });

  it("wraps rather than letting the phone cut it with an ellipsis", async () => {
    // At 2.0 the same 120 pt box holds 60 pt of 100 % text: below the 0.7 floor, so it wraps.
    mockFontScale = 2;
    await render(<FitFigure testID="fig" text="415,00 €" size={18} />);
    await fireEvent(screen.getByTestId("fig-box"), "layout", layout(120));
    const figure = screen.getByTestId("fig");
    expect(figure).toHaveTextContent("415,00 €");
    expect(figure.props.numberOfLines).toBe(2);
    expect(figure.props.adjustsFontSizeToFit).toBe(false);
  });
});

describe("KpiRow", () => {
  it("wraps the third card onto its own row when narrow", async () => {
    await render(
      <KpiRow testID="row" minCardWidth={130}>
        <Text>a</Text>
        <Text>b</Text>
        <Text>c</Text>
      </KpiRow>,
    );
    const row = screen.getByTestId("row");
    await fireEvent(row, "layout", {
      nativeEvent: { layout: { width: 328, height: 80, x: 0, y: 0 } },
    });
    const cells = screen.getByTestId("row").children as unknown as {
      props: { style: Record<string, number> };
    }[];
    expect(cells[0].props.style).toMatchObject({ flexBasis: 160, flexGrow: 1 });
  });
});

describe("KpiRow at large text (F1)", () => {
  it("gives each card the whole row at accessibility-extra-large", async () => {
    mockFontScale = 2.643;
    await render(
      <KpiRow testID="row" minCardWidth={100}>
        <Text>a</Text>
        <Text>b</Text>
        <Text>c</Text>
      </KpiRow>,
    );
    await fireEvent(screen.getByTestId("row"), "layout", {
      nativeEvent: { layout: { width: 328, height: 80, x: 0, y: 0 } },
    });
    const cells = screen.getByTestId("row").children as unknown as {
      props: { style: Record<string, number> };
    }[];
    for (const cell of cells)
      expect(cell.props.style).toMatchObject({ flexBasis: 328, flexGrow: 1 });
  });

  it("keeps three on a row at 100 % with the same figures", async () => {
    await render(
      <KpiRow testID="row" minCardWidth={100}>
        <Text>a</Text>
        <Text>b</Text>
        <Text>c</Text>
      </KpiRow>,
    );
    await fireEvent(screen.getByTestId("row"), "layout", {
      nativeEvent: { layout: { width: 328, height: 80, x: 0, y: 0 } },
    });
    const cells = screen.getByTestId("row").children as unknown as {
      props: { style: Record<string, number> };
    }[];
    for (const cell of cells)
      expect(cell.props.style).toMatchObject({ flex: 1 });
  });
});
