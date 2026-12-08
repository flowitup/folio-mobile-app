import { fireEvent, screen } from "@testing-library/react-native";

import { InvoiceForm } from "@/features/invoices/invoice-form";
import { renderWithProviders } from "./helpers/release-qa-fixtures";

/**
 * The switch "Không phải tiền NH" in the expense form (S3-MOB-12, po.md §14.8; Tech Lead's
 * should-fix 1 of 14:50Z): off on a new "Giải ngân"; the body carries `not_bank_money: true`
 * once it is set; a cash advance hides it and sends `false` (the API refuses the flag on a cash
 * advance).
 */
jest.mock("@react-native-community/datetimepicker", () => "DateTimePicker");
jest.mock("@/features/projects/use-project-can", () => ({
  useProjectCan: () => true,
}));
jest.mock("@/features/invoices/invoices-api", () => ({
  useInvoices: () => ({ data: { invoices: [] } }),
  usePaymentMethods: () => ({ data: [] }),
  useWorkers: () => ({ data: [] }),
}));

async function renderNewRelease() {
  const onSubmit = jest.fn();
  await renderWithProviders(
    <InvoiceForm
      projectId="p1"
      companyId={null}
      initialType="released_funds"
      submitting={false}
      onSubmit={onSubmit}
    />,
  );
  await fireEvent.changeText(screen.getByTestId("invoice-recipient"), "BNP");
  await fireEvent.changeText(
    screen.getByTestId("invoice-item-0-description"),
    "Giải ngân đợt 2",
  );
  await fireEvent.changeText(
    screen.getByTestId("invoice-item-0-price"),
    "1234,56",
  );
  return onSubmit;
}

describe("InvoiceForm · the switch Không phải tiền NH", () => {
  it("is off on a new Giải ngân and sends false", async () => {
    const onSubmit = await renderNewRelease();
    expect(screen.getByTestId("invoice-not-bank-money").props.value).toBe(
      false,
    );
    await fireEvent.press(screen.getByTestId("invoice-submit"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      type: "released_funds",
      is_cash_advance: false,
      not_bank_money: false,
    });
  });

  it("sends not_bank_money: true once the switch is set", async () => {
    const onSubmit = await renderNewRelease();
    await fireEvent(
      screen.getByTestId("invoice-not-bank-money"),
      "valueChange",
      true,
    );
    expect(screen.getByTestId("invoice-not-bank-money").props.value).toBe(true);
    await fireEvent.press(screen.getByTestId("invoice-submit"));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      type: "released_funds",
      is_cash_advance: false,
      not_bank_money: true,
    });
  });

  it("is hidden on a cash advance, which sends false even after the switch was set", async () => {
    const onSubmit = await renderNewRelease();
    await fireEvent(
      screen.getByTestId("invoice-not-bank-money"),
      "valueChange",
      true,
    );
    await fireEvent(
      screen.getByTestId("invoice-cash-advance"),
      "valueChange",
      true,
    );
    expect(screen.queryByTestId("invoice-not-bank-money")).toBeNull();
    await fireEvent.press(screen.getByTestId("invoice-submit"));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      type: "released_funds",
      is_cash_advance: true,
      not_bank_money: false,
    });
  });
});
