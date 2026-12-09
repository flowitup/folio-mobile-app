import { fireEvent, screen, within } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

import i18n from "@/i18n";
import { OverviewHero } from "@/features/dashboard/overview-hero";
import type {
  BankExplainerMeta,
  BankExplainerRow,
} from "@/features/explainer/bank-explainer";
import type { BankRemainingExplainerProps } from "@/features/explainer/bank-remaining-explainer";
import { computeBudgetMetrics } from "@/lib/dashboard/overview-metrics";
import { formatMoney } from "@/lib/format/money";
import { renderWithProviders } from "./helpers/release-qa-fixtures";

/**
 * S3-MOB-13 (po.md §11.4; sprint-3 po.md §17.8, §14.5, §14.8): the (i) of "Chưa giải ngân",
 * mounted after the amount on the home hero's bank line. The sheet's result is the line's own
 * string, never a second sum; no (i) where there is no bank line or no list answer handed down.
 * Vitry's figures: 185 000,00 € − 1 500,00 € − 0,00 € − 0,00 € = 183 500,00 €.
 */
// The phone's text size (useLargeText reads the window's font scale); 1 unless a test sets it.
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

const VITRY: BankExplainerMeta = {
  funds_released_total: 1500,
  bank_credit_drawn_total: 1500,
  bank_credit_manual_drawn_total: 1500,
  bank_credit_manual_drawn_count: 1,
  bank_credit_bank_refund_total: 0,
  bank_credit_bank_refund_count: 0,
  bank_credit_client_payments_total: 93061.68,
  bank_credit_client_payments_count: 2,
  bank_credit_client_payments_refunded_total: 0,
  bank_credit_client_payments_refunded_count: 0,
  bank_credit_manual_not_bank_total: 0,
  bank_credit_manual_not_bank_count: 0,
};

const row = (
  issue_date: string,
  invoice_number: string,
  kind: BankExplainerRow["bank_credit_kind"],
  drawn: boolean,
): BankExplainerRow => ({
  issue_date,
  invoice_number,
  bank_credit_kind: kind,
  bank_credit_drawn: drawn,
  not_bank_money: false,
});

const ROWS: BankExplainerRow[] = [
  row("2026-10-30", "GN-0003", "client_payment", false),
  row("2026-09-22", "GN-0001", "manual", true),
  row("2026-08-28", "GN-0002", "client_payment", false),
];

const SPENT = 94724.3;
const onRetry = jest.fn();
const onOpenReleases = jest.fn();
const onOpenClientPayments = jest.fn();

type BankData = Omit<BankRemainingExplainerProps, "figureText" | "color">;

function bank(overrides: Partial<BankData> = {}): BankData {
  return {
    credit: 185000,
    meta: VITRY,
    rows: ROWS,
    siteName: "Nhà 5 – Vitry",
    onRetry,
    onOpenReleases,
    onOpenClientPayments,
    ...overrides,
  };
}

async function renderHero({
  bankRemaining = 183500,
  explainer = bank(),
}: {
  bankRemaining?: number | null;
  /** null: the hero alone, without the home's list answer handed down. */
  explainer?: BankData | null;
} = {}) {
  await renderWithProviders(
    <OverviewHero
      budget={computeBudgetMetrics(185000, SPENT, 0)}
      spentTotal={SPENT}
      spentByCredits={87678.5}
      spentPersonal={5184.6}
      bankRemaining={bankRemaining}
      clientPaid={93061.68}
      onOpenClientPayments={() => {}}
      bankExplainer={explainer ?? undefined}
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
  mockFontScale = 1;
  onRetry.mockReset();
  onOpenReleases.mockReset();
  onOpenClientPayments.mockReset();
});

describe("(i) of “Chưa giải ngân” on the home hero (S3-MOB-13)", () => {
  it("sits after the amount as its own named target that adds no height; the sheet's result is the line's own string", async () => {
    await renderHero();
    expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
      `Chưa giải ngân ${formatMoney(183500)}`,
    );
    const trigger = screen.getByTestId("bank-remaining-explainer");
    expect(trigger.props.accessibilityLabel).toBe(
      "Số này tính thế nào: Chưa giải ngân",
    );
    const size = Platform.OS === "ios" ? 44 : 48;
    const style = StyleSheet.flatten(trigger.props.style);
    expect(style.width).toBe(size);
    expect(style.height).toBe(size);
    // The target counts 0 high on the line, starts 8 back over the amount, and counts 14 wide
    // in the row: the text keeps one line wherever it and 14 more fit, else it wraps.
    expect(
      StyleSheet.flatten(
        screen.getByTestId("overview-bank-explainer-slot").props.style,
      ),
    ).toEqual({
      marginVertical: -size / 2,
      marginLeft: -8,
      marginRight: -(size - 8 - 14),
    });

    await fireEvent.press(trigger);
    const sheet = screen.getByTestId("explainer-sheet");
    expect(within(sheet).getByTestId("explainer-subline")).toHaveTextContent(
      /^Chưa giải ngân · Nhà 5 – Vitry · \d\d\/\d\d\/\d{4}$/,
    );
    expect(
      within(sheet).getByTestId("explainer-result-amount"),
    ).toHaveTextContent(formatMoney(183500));
    expect(
      within(sheet).getByTestId("explainer-equation").props.accessibilityLabel,
    ).toBe(
      `Đọc là: tín dụng ${formatMoney(185000)} trừ giải ngân ${formatMoney(1500)}, trừ ngân hàng hoàn chi phí ${formatMoney(0)}, trừ khách trả đã đánh dấu ${formatMoney(0)}, bằng ${formatMoney(183500)}.`,
    );
    await fireEvent.press(
      within(sheet).getByTestId("explainer-bank-see-releases"),
    );
    expect(onOpenReleases).toHaveBeenCalledTimes(1);
  });

  it("drawn above the credit: “Vượt quá” on the line and in the sheet, with the amount over as the line prints it", async () => {
    const over = {
      ...VITRY,
      funds_released_total: 187000,
      bank_credit_drawn_total: 187000,
      bank_credit_manual_drawn_total: 187000,
    };
    await renderHero({ bankRemaining: -2000, explainer: bank({ meta: over }) });
    expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
      `Vượt quá ${formatMoney(2000)}`,
    );
    await fireEvent.press(screen.getByTestId("bank-remaining-explainer"));
    const result = screen.getByTestId("explainer-result");
    expect(result).toHaveTextContent(/Vượt quá/);
    expect(
      within(result).getByTestId("explainer-result-amount"),
    ).toHaveTextContent(formatMoney(2000));
  });

  it("parts that do not add up to the line: the error state with “Thử lại”, the line kept as it is", async () => {
    await renderHero({
      explainer: bank({
        meta: { ...VITRY, bank_credit_manual_drawn_total: 1000 },
      }),
    });
    await fireEvent.press(screen.getByTestId("bank-remaining-explainer"));
    const sheet = screen.getByTestId("explainer-sheet");
    expect(within(sheet).queryByTestId("explainer-result")).toBeNull();
    await fireEvent.press(within(sheet).getByText("Thử lại"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
      `Chưa giải ngân ${formatMoney(183500)}`,
    );
  });

  it("at large text the line may wrap inside the column (it shrinks, as the hero's label), the (i) still after it and 0 high", async () => {
    const classes = () =>
      String(screen.getByTestId("overview-figure-bank").props.className).split(
        /\s+/,
      );
    await renderHero();
    expect(classes()).toContain("shrink");
    expect(classes()).not.toContain("shrink-0");
    // iOS accessibility extra large (2.643): the hero stacks, the line keeps its (i).
    mockFontScale = 2.643;
    await renderHero();
    expect(
      String(screen.getByTestId("overview-hero-row").props.className),
    ).toMatch(/\bitems-start\b/);
    expect(classes()).toContain("shrink");
    const size = Platform.OS === "ios" ? 44 : 48;
    expect(
      StyleSheet.flatten(
        screen.getByTestId("overview-bank-explainer-slot").props.style,
      ).marginVertical,
    ).toBe(-size / 2);
    expect(screen.getByTestId("bank-remaining-explainer")).toBeTruthy();
  });

  it("draws no (i) without the home's list answer handed down, or without a bank line", async () => {
    await renderHero({ explainer: null });
    expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
      `Chưa giải ngân ${formatMoney(183500)}`,
    );
    expect(screen.queryByTestId("bank-remaining-explainer")).toBeNull();
    expect(screen.queryByTestId("overview-bank-explainer-slot")).toBeNull();
    // No bank credit on the site, or a caller who does not see the budget: no line, no (i).
    await renderHero({ bankRemaining: null });
    expect(screen.queryByTestId("overview-figure-bank")).toBeNull();
    expect(screen.queryByTestId("bank-remaining-explainer")).toBeNull();
  });
});
