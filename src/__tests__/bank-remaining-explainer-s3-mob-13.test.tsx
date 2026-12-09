import { fireEvent, screen } from "@testing-library/react-native";

import i18n from "@/i18n";
import { BankRemainingExplainer } from "@/features/explainer/bank-remaining-explainer";
import type {
  BankExplainerMeta,
  BankExplainerRow,
} from "@/features/explainer/bank-explainer";
import { formatMoney } from "@/lib/format/money";
import { renderWithProviders } from "./helpers/release-qa-fixtures";

/**
 * S3-MOB-13 (po.md §11.4; sprint-3 po.md §17.8, §14.5, §14.8): the (i) of "Chưa giải ngân" and
 * its sheet, on Vitry's figures (D2 `explainer-chua-giai-ngan-*`): 185 000,00 € − 1 500,00 € −
 * 0,00 € − 0,00 € = 183 500,00 €, the home's own string; 93 061,68 € of client payments not
 * marked, in the "Không trừ:" box with their two dates. The mount: hero-bank-explainer-s3-mob-13.
 */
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

const onRetry = jest.fn();
const onOpenReleases = jest.fn();
const onOpenClientPayments = jest.fn();

async function renderSheet(meta: BankExplainerMeta | undefined = VITRY) {
  await renderWithProviders(
    <BankRemainingExplainer
      credit={185000}
      meta={meta}
      rows={ROWS}
      figureText={formatMoney(183500)}
      siteName="Nhà 5 – Vitry"
      color="#000000"
      onRetry={onRetry}
      onOpenReleases={onOpenReleases}
      onOpenClientPayments={onOpenClientPayments}
    />,
  );
  await fireEvent.press(screen.getByTestId("bank-remaining-explainer"));
}

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});
beforeEach(() => {
  onRetry.mockReset();
  onOpenReleases.mockReset();
  onOpenClientPayments.mockReset();
});

describe("BankRemainingExplainer (Chưa giải ngân, S3-MOB-13)", () => {
  it("names the (i) after the figure and prints Vitry's four parts with the home's own result", async () => {
    await renderSheet();
    expect(
      screen.getByTestId("bank-remaining-explainer").props.accessibilityLabel,
    ).toContain("Chưa giải ngân");
    expect(screen.getByTestId("explainer-result")).toHaveTextContent(
      new RegExp(formatMoney(183500).replace(/\s/g, "\\s")),
    );
    expect(screen.getByText(/1 lần · 22\/09\/2026/)).toBeTruthy();
    expect(screen.getByText(/0 trên 2 khoản/)).toBeTruthy();
    expect(screen.getByTestId("explainer-bank-cash")).toHaveTextContent(
      "Tiền mặt ứng trước không phải giải ngân nên không bị trừ.",
    );
  });

  it("puts the unmarked client payments in the “Không trừ:” box with their two dates", async () => {
    await renderSheet();
    const note = screen.getByTestId("explainer-bank-not-deducted");
    expect(note).toHaveTextContent(/^Không trừ:/);
    expect(note).toHaveTextContent(
      /\(2 hóa đơn, 28\/08\/2026 và 30\/10\/2026\), vì chưa khoản nào được đánh dấu/,
    );
  });

  it("closes the sheet and opens the list from each link", async () => {
    await renderSheet();
    await fireEvent.press(screen.getByTestId("explainer-bank-see-releases"));
    expect(onOpenReleases).toHaveBeenCalledTimes(1);
    await fireEvent.press(
      screen.getByTestId("explainer-bank-see-client-payments"),
    );
    expect(onOpenClientPayments).toHaveBeenCalledTimes(1);
  });

  it("shows the error state, never a second result, when the parts are missing", async () => {
    await renderSheet({ ...VITRY, bank_credit_manual_drawn_total: undefined });
    expect(screen.queryByTestId("explainer-result")).toBeNull();
    expect(screen.queryByTestId("explainer-bank-not-deducted")).toBeNull();
    await fireEvent.press(screen.getByText(i18n.t("common.retry")));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
