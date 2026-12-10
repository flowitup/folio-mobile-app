import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import "@/i18n";
import { explainerEquation } from "@/features/explainer/explainer-equation";
import {
  ExplainerSheetBody,
  OPERATOR_COLUMN,
} from "@/features/explainer/explainer-sheet";
import { formatMoney } from "@/lib/format/money";
import { DARK, HERO } from "@/theme/tokens";

/**
 * S3-MOB-13, the piece of the (i) sheets (sprint-3 po.md §17.8; sprint-4 gate: TL C16, J2's
 * 150 % rule). Figures of Nhà 5 – Vitry on 08/12/2026: "Chưa giải ngân" 185 000,00 − 1 500,00 −
 * 0,00 − 0,00 = 183 500,00 €.
 */
let mockFontScale = 1;
let mockScheme: "light" | "dark" = "light";
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 360,
    height: 780,
    scale: 2,
    fontScale: mockFontScale,
  }),
}));
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
}));

const CARD_STRING = formatMoney(183500); // the hero's own string beside the (i)

const bankParts = (manual: number | null = 1500) => [
  { id: "credit", label: "Tín dụng ngân hàng", amount: 185000 },
  {
    id: "manual",
    op: "−" as const,
    label: "Giải ngân",
    detail: "1 lần · 22/09/2026",
    amount: manual,
  },
  {
    id: "bankRefund",
    op: "−" as const,
    label: "Ngân hàng hoàn chi phí",
    detail: "chưa có lần nào",
    amount: 0,
  },
  {
    id: "clientTicked",
    op: "−" as const,
    label: "Khách trả, đã đánh dấu “Ngân hàng đã hoàn cho khách”",
    detail: "0 trên 2 khoản",
    amount: 0,
  },
];
const RESULT = { label: "Chưa giải ngân", amount: 183500, text: CARD_STRING };
const READING =
  "tín dụng 185 000,00 € trừ giải ngân 1 500,00 €, trừ ngân hàng hoàn chi phí 0,00 €, trừ khách trả đã đánh dấu 0,00 €, bằng 183 500,00 €.";

async function renderBody(
  equation = explainerEquation(bankParts(), RESULT),
  onRetry = jest.fn(),
  reading = READING,
) {
  await render(
    <ExplainerSheetBody
      name="Chưa giải ngân"
      context="Nhà 5 – Vitry · đến 08/12/2026"
      equation={equation}
      reading={reading}
      onRetry={onRetry}
      onClose={jest.fn()}
    />,
  );
  return onRetry;
}

const style = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style);

beforeEach(() => {
  mockFontScale = 1;
  mockScheme = "light";
});

describe("explainerEquation: parts from the answer, the card's own result", () => {
  it("keeps the parts in order with their operators and the card's string as the result", () => {
    const eq = explainerEquation(bankParts(), RESULT);
    expect(eq.ok).toBe(true);
    if (!eq.ok) return;
    expect(eq.parts.map((p) => [p.op, p.text])).toEqual([
      [undefined, formatMoney(185000)],
      ["−", formatMoney(1500)],
      ["−", formatMoney(0)],
      ["−", formatMoney(0)],
    ]);
    expect(eq.result.text).toBe(CARD_STRING);
  });

  it.each([
    ["a part is missing", explainerEquation(bankParts(null), RESULT)],
    [
      "the parts do not give the figure to the cent",
      explainerEquation(bankParts(1500.01), RESULT),
    ],
    [
      "the figure is missing",
      explainerEquation(bankParts(), { ...RESULT, amount: undefined }),
    ],
    ["there is no part", explainerEquation([], RESULT)],
  ])("is no equation when %s", (_case, eq) => {
    expect(eq.ok).toBe(false);
  });
});

describe("ExplainerSheetBody", () => {
  it("draws the title, the sub-line, every part and the result, then the sentence", async () => {
    await renderBody();
    expect(screen.getByTestId("explainer-title")).toHaveTextContent(
      "Số này tính thế nào",
    );
    expect(screen.getByTestId("explainer-subline")).toHaveTextContent(
      "Chưa giải ngân · Nhà 5 – Vitry · đến 08/12/2026",
    );
    for (const id of ["credit", "manual", "bankRefund", "clientTicked"]) {
      expect(screen.getByTestId(`explainer-part-${id}`)).toBeTruthy();
    }
    expect(screen.getByTestId("explainer-result-amount")).toHaveTextContent(
      CARD_STRING,
    );
    expect(screen.getByTestId("explainer-reading")).toHaveTextContent(
      `Đọc là: ${READING}`,
    );
    // A screen reader hears one sentence for the equation, not loose numbers.
    const group = screen.getByTestId("explainer-equation");
    expect(group.props.accessibilityRole).toBe("image");
    expect(group.props.accessibilityLabel).toBe(`Đọc là: ${READING}`);
  });

  it("shows the error state and no figure when a part is missing; Thử lại asks again", async () => {
    const onRetry = await renderBody(
      explainerEquation(bankParts(null), RESULT),
    );
    expect(screen.queryByTestId("explainer-equation")).toBeNull();
    expect(screen.queryByText(CARD_STRING)).toBeNull();
    expect(screen.getByText("Không tải được")).toBeTruthy();
    expect(screen.getByText("Chưa đủ số để hiện phép tính này.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("error-state-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("never draws the equation as an image without a name: no sentence gives the error state", async () => {
    await renderBody(explainerEquation(bankParts(), RESULT), jest.fn(), "  ");
    expect(screen.queryByTestId("explainer-equation")).toBeNull();
    expect(screen.queryByText(CARD_STRING)).toBeNull();
    expect(screen.getByText("Không tải được")).toBeTruthy();
    expect(screen.getByTestId("error-state-retry")).toBeTruthy();
  });

  it("puts label and amount side by side below 1.3, the amount on one line", async () => {
    mockFontScale = 1.235; // iOS xxLarge
    await renderBody();
    expect(style("explainer-part-manual").flexDirection).toBe("row");
    expect(
      screen.getByTestId("explainer-part-manual-amount").props.numberOfLines,
    ).toBe(1);
  });

  it.each([1.3, 1.5, 2.643])(
    "at font scale %s stacks each box: label line, then the amount right-aligned, never cut (C16)",
    async (scale) => {
      mockFontScale = scale;
      await renderBody();
      for (const id of ["explainer-part-credit", "explainer-result"]) {
        expect(style(id).flexDirection).toBe("column");
        const amount = screen.getByTestId(`${id}-amount`);
        expect(amount.props.numberOfLines).toBeUndefined();
        expect(StyleSheet.flatten(amount.props.style)).toMatchObject({
          textAlign: "right",
          alignSelf: "stretch",
        });
      }
    },
  );

  it("keeps the 28 wide operator column and the close button at the touch minimum", async () => {
    await renderBody();
    expect(OPERATOR_COLUMN).toBe(28);
    expect(screen.getAllByText("−")).toHaveLength(3);
    expect(screen.getByText("=")).toBeTruthy();
    const close = screen.getByTestId("explainer-close");
    expect(close.props.accessibilityLabel).toBe("Đóng");
    expect(StyleSheet.flatten(close.props.style).width).toBeGreaterThanOrEqual(
      44,
    );
  });

  it("draws the result in the hero's colours, with an edge in dark (DL 7.2)", async () => {
    mockScheme = "dark";
    await renderBody();
    expect(style("explainer-result")).toMatchObject({
      backgroundColor: HERO.dark.bg,
      borderColor: DARK.lineStrong,
    });
  });
});
