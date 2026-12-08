import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import type { Invoice } from "@/features/invoices/invoice-types";
import { invoiceBadge } from "@/features/invoices/expense-cards";
import i18n from "@/i18n";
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
 * "Không phải tiền NH" on a manual "Giải ngân" (S3-MOB-12, po.md §14.8), against the S3-BE-10
 * contract with mocked answers: shown only on a manual release, set by whoever may edit that row
 * today, one tap with no confirmation through a PUT that carries only the flag, the caption,
 * the read-only state, the error state, and the stamp on the Chi phí row.
 */
let mockPersona: Persona = persona("admin");
let mockInvoiceId = "rel-manual";
const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: "p1", invoiceId: mockInvoiceId }),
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
const mockPut = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    PUT: (...args: unknown[]) => mockPut(...args),
    PATCH: jest.fn(),
    DELETE: jest.fn(),
  },
}));

const ROW_PATH = "/api/v1/projects/{project_id}/invoices/{invoice_id}";
const FLAGGED_AT = "2026-12-08T14:50:05+00:00";

/** A manual "Giải ngân" as S3-BE-10 answers it (the four fields always present). */
function manualRelease(
  flagged: boolean,
  name: string | null = "Admin",
): Invoice {
  return {
    ...INVOICE_RELEASE,
    id: "rel-manual",
    invoice_number: "INV-2026-0004",
    total_amount: 19950,
    is_cash_advance: false,
    is_auto_generated: false,
    bank_credit_kind: "manual",
    bank_credit_drawn: !flagged,
    not_bank_money: flagged,
    not_bank_money_at: flagged ? FLAGGED_AT : null,
    not_bank_money_by: flagged ? "u-admin" : null,
    not_bank_money_by_name: flagged ? name : null,
  };
}

let mockServerRow: Invoice = manualRelease(false);
function serve(row: Invoice) {
  mockServerRow = row;
  mockInvoiceId = row.id;
  const fallback = answerGet(() => mockPersona);
  mockGet.mockImplementation(async (path: string, options?: unknown) =>
    path === ROW_PATH ? ok(mockServerRow) : fallback(path, options as never),
  );
}
function putSucceeds() {
  mockPut.mockImplementation(
    async (_path: string, init: { body: { not_bank_money: boolean } }) => {
      mockServerRow = manualRelease(init.body.not_bank_money);
      return ok(mockServerRow);
    },
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockPut.mockReset();
  mockPersona = persona("admin");
  serve(manualRelease(false));
  await i18n.changeLanguage("vi");
});

async function renderRow() {
  await renderWithProviders(<InvoiceDetailScreen />);
  return screen.findByTestId("not-bank-money-row");
}

describe("Không phải tiền NH on a manual Giải ngân · may set it", () => {
  it("shows the label, the help line and the switch off; a 56 px row is the control", async () => {
    const row = await renderRow();
    expect(row).toHaveTextContent(containing("Không phải tiền NH"));
    expect(row).toHaveTextContent(
      containing(
        "Khi đánh dấu, khoản này không trừ vào “Chưa giải ngân”. Quỹ không đổi.",
      ),
    );
    expect(row.props.accessibilityRole).toBe("switch");
    expect(row).not.toBeChecked();
    expect(row).toBeEnabled();
    expect(row.props.className).toContain("min-h-[56px]");
    expect(screen.queryByTestId("not-bank-money-caption")).toBeNull();
  });

  it("sets the flag in one tap through a PUT carrying only the flag, then says who and when", async () => {
    putSucceeds();
    await fireEvent.press(await renderRow());

    expect(mockPut).toHaveBeenCalledTimes(1);
    expect(mockPut).toHaveBeenCalledWith(ROW_PATH, {
      params: { path: { project_id: PROJECT_ID, invoice_id: "rel-manual" } },
      body: { not_bank_money: true },
    });
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(
        "Đã đánh dấu: không phải tiền NH.",
        "success",
      ),
    );
    expect(
      await screen.findByTestId("not-bank-money-caption"),
    ).toHaveTextContent(`Đã đánh dấu bởi Admin · ${formatInstant(FLAGGED_AT)}`);
    expect(screen.getByTestId("not-bank-money-row")).toBeChecked();
  });

  it("clears it with the same tap", async () => {
    serve(manualRelease(true));
    putSucceeds();
    await fireEvent.press(await renderRow());
    expect(mockPut).toHaveBeenCalledWith(
      ROW_PATH,
      expect.objectContaining({ body: { not_bank_money: false } }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith("Đã bỏ đánh dấu.", "success"),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("not-bank-money-caption")).toBeNull(),
    );
  });

  it("writes the caption without a name when the server has none", async () => {
    serve(manualRelease(true, null));
    await renderRow();
    expect(screen.getByTestId("not-bank-money-caption")).toHaveTextContent(
      `Đã đánh dấu · ${formatInstant(FLAGGED_AT)}`,
    );
  });

  it('keeps the old state and says "Chưa lưu được." with "Thử lại" on an error', async () => {
    mockPut.mockResolvedValue({
      error: { error: "Forbidden", message: "nope", status_code: 403 },
      response: { status: 403, statusText: "Forbidden" },
    });
    await fireEvent.press(await renderRow());
    expect(
      await screen.findByTestId("not-bank-money-failed"),
    ).toHaveTextContent(containing("Chưa lưu được."));
    expect(screen.getByTestId("not-bank-money-row")).not.toBeChecked();
  });
});

describe("Không phải tiền NH · who sees it and where", () => {
  it("is read only for a budget reader without the edit right", async () => {
    mockPersona = persona("admin", { deny: ["project:manage_invoices"] });
    serve(manualRelease(true));
    const row = await renderRow();
    expect(row).toBeChecked();
    expect(row).toBeDisabled();
    await fireEvent.press(row);
    expect(mockPut).not.toHaveBeenCalled();
  });

  it("is not shown to a manager who does not see the budget", async () => {
    mockPersona = persona("manager");
    await renderWithProviders(<InvoiceDetailScreen />);
    await screen.findByTestId("invoice-detail-actions").catch(() => null);
    expect(screen.queryByTestId("not-bank-money-row")).toBeNull();
  });

  it("is not shown on a cash advance, a client payment or an automatic release", async () => {
    for (const row of [
      {
        ...manualRelease(false),
        is_cash_advance: true,
        bank_credit_kind: null,
      },
      {
        ...manualRelease(false),
        is_auto_generated: true,
        source_billing_document_id: "bd-1",
        bank_credit_kind: "client_payment" as const,
      },
      {
        ...manualRelease(false),
        is_auto_generated: true,
        refunds_invoice_id: "exp-1",
        bank_credit_kind: "bank_refund" as const,
      },
    ]) {
      serve(row);
      const { unmount } = await renderWithProviders(<InvoiceDetailScreen />);
      await waitFor(() => expect(mockGet).toHaveBeenCalled());
      expect(screen.queryByTestId("not-bank-money-row")).toBeNull();
      unmount();
    }
  });

  it('stamps a flagged row of the Chi phí list "Không phải tiền NH", and nothing else', () => {
    const t = i18n.t.bind(i18n) as (key: string) => string;
    expect(invoiceBadge(manualRelease(true), t)).toEqual({
      label: "Không phải tiền NH",
      tone: "stamp",
    });
    expect(invoiceBadge(manualRelease(false), t)).toBeNull();
  });
});
