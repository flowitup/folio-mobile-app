import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import i18n from "@/i18n";
import type { Invoice } from "@/features/invoices/invoice-types";
import { formatInstant } from "@/lib/format/date";
import InvoiceDetailScreen from "../../app/(app)/(tabs)/projects/[id]/invoices/[invoiceId]/index";
import {
  INVOICE_RELEASE,
  PROJECT_ID,
  answerGet,
  containing,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * "Ngân hàng đã hoàn cho khách" on a client payment (S3-MOB-10, po.md §14.4), against the
 * S3-BE-6 contract with mocked answers: who sees it and who may tick, one tap with no
 * confirmation, nothing moves before the server answers, a second tap while saving does
 * nothing, the error and offline states with "Thử lại", and the "who, when" caption.
 */
let mockPersona: Persona = persona("admin");
const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: "p1", invoiceId: "rel-client" }),
  useFocusEffect: () => undefined,
  useNavigation: () => ({ dispatch: jest.fn() }),
}));
const mockShowToast = jest.fn();
jest.mock("@/components/ui/toast", () => ({
  ...jest.requireActual("@/components/ui/toast"),
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));
jest.mock("expo-print", () => ({ printToFileAsync: jest.fn() }));
jest.mock("@/lib/files/pick", () => ({
  captureImage: jest.fn(),
  pickDocuments: jest.fn(),
  pickImages: jest.fn(),
}));
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockPersona.user }),
}));
jest.mock("@/components/shell/shell-context", () => {
  const fixtures = jest.requireActual("./helpers/release-qa-fixtures");
  return {
    ...jest.requireActual("@/components/shell/shell-context"),
    useShell: () => fixtures.SHELL,
  };
});

const mockGet = jest.fn();
const mockPatch = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    PUT: jest.fn(),
    PATCH: (...args: unknown[]) => mockPatch(...args),
    DELETE: jest.fn(),
  },
}));

const TICK_PATH =
  "/api/v1/projects/{project_id}/invoices/{invoice_id}/bank-refunded-client";
const TICKED_AT = "2026-12-08T12:30:05+00:00";

/** A client payment as S3-BE-6 answers it (contract fields always present). */
function clientPayment(
  ticked: boolean,
  name: string | null = "Admin",
): Invoice {
  return {
    ...INVOICE_RELEASE,
    id: "rel-client",
    invoice_number: "FR-2026-0002",
    recipient_name: "Khách đã trả (tự động)",
    total_amount: 46337.13,
    source_billing_document_id: "bd-1",
    is_auto_generated: true,
    bank_credit_kind: "client_payment",
    bank_credit_drawn: ticked,
    bank_refunded_client_at: ticked ? TICKED_AT : null,
    bank_refunded_client_by: ticked ? "u-admin" : null,
    bank_refunded_client_by_name: ticked ? name : null,
  };
}

/** The server's copy of the row: GET answers it, a successful PATCH changes it. */
let mockServerRow: Invoice = clientPayment(false);
function serve(row: Invoice) {
  mockServerRow = row;
  const fallback = answerGet(() => mockPersona);
  mockGet.mockImplementation(async (path: string, options?: unknown) =>
    path === "/api/v1/projects/{project_id}/invoices/{invoice_id}"
      ? ok(mockServerRow)
      : fallback(path, options as never),
  );
}
/** PATCH answers like the route: 200 with the row, now ticked or not. */
function patchSucceeds() {
  mockPatch.mockImplementation(
    async (_path: string, init: { body: { refunded: boolean } }) => {
      mockServerRow = clientPayment(init.body.refunded);
      return ok(mockServerRow);
    },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPatch.mockReset();
  mockPersona = persona("admin");
  serve(clientPayment(false));
});

async function renderRow() {
  await renderWithProviders(<InvoiceDetailScreen />);
  return screen.findByTestId("bank-refunded-client-row");
}

describe("bank tick on a client payment · may tick", () => {
  it("shows the label, the help line and an unticked switch", async () => {
    const row = await renderRow();
    expect(row).toHaveTextContent(containing("Ngân hàng đã hoàn cho khách"));
    expect(row).toHaveTextContent(
      containing("Khi đánh dấu, khoản này được trừ vào “Chưa giải ngân”."),
    );
    expect(row.props.accessibilityRole).toBe("switch");
    expect(row).not.toBeChecked();
    expect(row).toBeEnabled();
    expect(screen.queryByTestId("bank-refunded-client-caption")).toBeNull();
    // The whole row is the control, at least 44 pt / 48 dp.
    expect(row.props.className).toContain("min-h-[56px]");
  });

  it("ticks in one tap, with no confirmation, then says who and when", async () => {
    patchSucceeds();
    await fireEvent.press(await renderRow());

    expect(mockPatch).toHaveBeenCalledTimes(1);
    expect(mockPatch).toHaveBeenCalledWith(TICK_PATH, {
      params: { path: { project_id: PROJECT_ID, invoice_id: "rel-client" } },
      body: { refunded: true },
    });
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(
        "Đã đánh dấu: ngân hàng đã hoàn cho khách.",
        "success",
      ),
    );
    expect(
      await screen.findByTestId("bank-refunded-client-caption"),
    ).toHaveTextContent(`Đã đánh dấu bởi Admin · ${formatInstant(TICKED_AT)}`);
    expect(screen.getByTestId("bank-refunded-client-row")).toBeChecked();
  });

  it("unticks with the same tap", async () => {
    serve(clientPayment(true));
    patchSucceeds();
    await fireEvent.press(await renderRow());

    expect(mockPatch).toHaveBeenCalledWith(
      TICK_PATH,
      expect.objectContaining({ body: { refunded: false } }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith("Đã bỏ đánh dấu.", "success"),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("bank-refunded-client-caption")).toBeNull(),
    );
  });

  it("writes the caption without a name when the server has none", async () => {
    serve(clientPayment(true, null));
    await renderRow();
    expect(
      screen.getByTestId("bank-refunded-client-caption"),
    ).toHaveTextContent(`Đã đánh dấu · ${formatInstant(TICKED_AT)}`);
  });

  it("is disabled with a spinner while saving; a second tap does nothing", async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockPatch.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const row = await renderRow();
    await fireEvent.press(row);
    await screen.findByTestId("bank-refunded-client-saving");
    const saving = screen.getByTestId("bank-refunded-client-row");
    expect(saving).not.toBeChecked();
    expect(saving).toBeDisabled();
    expect(saving).toBeBusy();
    await fireEvent.press(screen.getByTestId("bank-refunded-client-row"));
    expect(mockPatch).toHaveBeenCalledTimes(1);

    mockServerRow = clientPayment(true);
    answer(ok(mockServerRow));
    await waitFor(() =>
      expect(screen.queryByTestId("bank-refunded-client-saving")).toBeNull(),
    );
  });

  it('keeps the old state on an error and says "Chưa lưu được." with "Thử lại"', async () => {
    mockPatch.mockResolvedValue({
      error: { error: "Internal Server Error", message: "boom" },
      response: { status: 500, statusText: "Internal Server Error" },
    });
    await fireEvent.press(await renderRow());

    expect(
      await screen.findByTestId("bank-refunded-client-failed-message"),
    ).toHaveTextContent("Chưa lưu được.");
    expect(screen.getByTestId("bank-refunded-client-row")).not.toBeChecked();
    expect(screen.getByTestId("bank-refunded-client-row")).toBeEnabled();
    // The row says it; no toast on top.
    expect(mockShowToast).not.toHaveBeenCalled();

    patchSucceeds();
    await fireEvent.press(
      screen.getByTestId("bank-refunded-client-failed-retry"),
    );
    expect(mockPatch).toHaveBeenLastCalledWith(
      TICK_PATH,
      expect.objectContaining({ body: { refunded: true } }),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("bank-refunded-client-failed")).toBeNull(),
    );
  });

  it("says the network is gone when the request never reached the server", async () => {
    mockPatch.mockRejectedValue(new TypeError("Network request failed"));
    await fireEvent.press(await renderRow());

    expect(
      await screen.findByTestId("bank-refunded-client-failed-message"),
    ).toHaveTextContent(containing("Chưa lưu được vì mất mạng"));
    expect(
      screen.getByTestId("bank-refunded-client-failed-retry"),
    ).toBeTruthy();
  });
});

describe("bank tick on a client payment · who sees it", () => {
  it("is read-only for a user who sees the budget without the edit right", async () => {
    mockPersona = persona("admin", { deny: ["project:manage_invoices"] });
    serve(clientPayment(true));
    const row = await renderRow();
    expect(row).toBeChecked();
    expect(row).toBeDisabled();
    await fireEvent.press(row);
    expect(mockPatch).not.toHaveBeenCalled();
    // The state and its caption still read.
    expect(screen.getByTestId("bank-refunded-client-caption")).toBeTruthy();
  });

  it("is hidden from a user without the budget (a site manager)", async () => {
    mockPersona = persona("manager");
    await renderWithProviders(<InvoiceDetailScreen />);
    await screen.findByTestId("invoice-lines-card").catch(() => undefined);
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith(
        "/api/v1/projects/{project_id}/invoices/{invoice_id}",
        expect.anything(),
      ),
    );
    expect(screen.queryByTestId("bank-refunded-client")).toBeNull();
  });

  it("is not offered on a manual release", async () => {
    serve({
      ...INVOICE_RELEASE,
      bank_credit_kind: "manual",
      bank_credit_drawn: true,
      bank_refunded_client_at: null,
      bank_refunded_client_by: null,
      bank_refunded_client_by_name: null,
    });
    await renderWithProviders(<InvoiceDetailScreen />);
    await waitFor(() =>
      expect(screen.getByText(containing(INVOICE_RELEASE.invoice_number))),
    );
    expect(screen.queryByTestId("bank-refunded-client")).toBeNull();
  });

  it("is not offered by a backend older than the tick", async () => {
    const legacy: Partial<Invoice> = { ...clientPayment(false) };
    delete legacy.bank_credit_kind;
    delete legacy.bank_credit_drawn;
    delete legacy.bank_refunded_client_at;
    delete legacy.bank_refunded_client_by;
    delete legacy.bank_refunded_client_by_name;
    serve(legacy as Invoice);
    await renderWithProviders(<InvoiceDetailScreen />);
    await waitFor(() => expect(screen.getByText(containing("FR-2026-0002"))));
    expect(screen.queryByTestId("bank-refunded-client")).toBeNull();
  });

  it("names the switch for a screen reader", async () => {
    const row = await renderRow();
    expect(row.props.accessibilityLabel).toBe(i18n.t("bankRefundClient.label"));
  });

  it("keeps the switch out of the screen reader: the row is the control", async () => {
    await renderRow();
    const drawn = screen.getByTestId("bank-refunded-client-switch", {
      includeHiddenElements: true,
    });
    // iOS and Android show the platform switch...
    expect(drawn.type).not.toBe("View");
    // ...hidden from assistive technologies, so it is not a second control.
    expect(screen.queryByTestId("bank-refunded-client-switch")).toBeNull();
  });

  it("draws the switch on the web build instead of a second focusable input", async () => {
    jest.replaceProperty(Platform, "OS", "web");
    await renderRow();
    const drawn = screen.getByTestId("bank-refunded-client-switch", {
      includeHiddenElements: true,
    });
    expect(drawn.type).toBe("View");
    expect(screen.queryByTestId("bank-refunded-client-switch")).toBeNull();
  });
});
