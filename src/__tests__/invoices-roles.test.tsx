import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import i18n from "@/i18n";
import { monthInSentence } from "@/features/dashboard/overview-cards";
import { formatMoney } from "@/lib/format/money";
import ExpensesTab from "../../app/(app)/(tabs)/expenses";
import ProjectSalariesSection from "../../app/(app)/(tabs)/projects/[id]/salaries";
import InvoiceDetailScreen from "../../app/(app)/(tabs)/projects/[id]/invoices/[invoiceId]/index";
import NewInvoiceScreen from "../../app/(app)/(tabs)/projects/[id]/invoices/new";
import {
  INVOICE_MATERIALS,
  INVOICE_RELEASE,
  MONTH,
  PROJECT_ID,
  WORKER_MINH,
  answerGet,
  callsTo,
  containing,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * Invoices per company role: the expenses ledger, the new-invoice form and the detail screen
 * for a manager (full write), the salary view for a member (read-only, own labor invoices
 * only), and the salaries section that toggles a month paid only with `project:manage_invoices`.
 */
let mockPersona: Persona = persona("manager");
let mockParams: {
  id?: string;
  invoiceId?: string;
  type?: string;
  month?: string;
  focus?: string;
} = {};
const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};

const mockNavigation = { dispatch: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
  useNavigation: () => mockNavigation,
}));

// The unsaved-expense guard: the latest `usePreventRemove` call, to fire a back gesture by hand.
let mockPreventRemove: {
  prevent: boolean;
  callback: (event: { data: { action: unknown } }) => void;
} | null = null;
jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: (
    prevent: boolean,
    callback: (event: { data: { action: unknown } }) => void,
  ) => {
    mockPreventRemove = { prevent, callback };
  },
}));
const mockShowToast = jest.fn();
jest.mock("@/components/ui/toast", () => ({
  ...jest.requireActual("@/components/ui/toast"),
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

// Native pickers / share sheets are not what these tests assert on.
jest.mock("@react-native-community/datetimepicker", () => "DateTimePicker");
jest.mock("expo-print", () => ({ printToFileAsync: jest.fn() }));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => false),
  shareAsync: jest.fn(),
}));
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

jest.mock("@/features/projects/selected-project", () => {
  const fixtures = jest.requireActual("./helpers/release-qa-fixtures");
  return { useSelectedProject: () => fixtures.selectedProject(mockPersona) };
});

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPut = jest.fn();
const mockPatch = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
    PUT: (...args: unknown[]) => mockPut(...args),
    PATCH: (...args: unknown[]) => mockPatch(...args),
    DELETE: jest.fn(),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  // Implementations installed by one describe must not leak into the next.
  mockPost.mockReset();
  mockPut.mockReset();
  mockPatch.mockReset();
  mockParams = { id: PROJECT_ID };
  mockGet.mockImplementation(answerGet(() => mockPersona));
});

describe("expenses tab · manager", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
  });

  it("lists the month's invoices and the create button, but not the purses", async () => {
    await renderWithProviders(<ExpensesTab />);

    expect(await screen.findByTestId("expenses-title")).toBeTruthy();
    expect(
      await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeTruthy();
    // The purse cards read spend as a share of the funds released to each
    // purse, so they need project:view_budget. The fixture still serves the
    // admin's meta — released totals and all — so these assertions fail if the
    // client-side gate goes, rather than passing on an empty response.
    expect(screen.queryByTestId("expenses-purse-company")).toBeNull();
    expect(screen.queryByTestId("expenses-purse-personal")).toBeNull();
    expect(screen.getByTestId("invoices-export")).toBeTruthy();
    // Released funds are left out of a file exported without view_budget: not offered.
    expect(
      screen.getByTestId("export-type-option-materials_services"),
    ).toBeTruthy();
    expect(
      screen.queryByTestId("export-type-option-released_funds"),
    ).toBeNull();
    expect(screen.queryByTestId("worker-salary-title")).toBeNull();

    // A labelled button in the header, not a floating "+" over the amounts (P-11).
    expect(screen.getByTestId("invoices-create")).toHaveTextContent(
      i18n.t("invoices.addExpense"),
      { exact: false },
    );
    // Wave 9: drawn at least the touch minimum (Android measured 38 dp with `h-11`).
    expect(
      StyleSheet.flatten(screen.getByTestId("invoices-create").props.style),
    ).toMatchObject({ minHeight: BUTTON_MIN_HEIGHT.sm });
    expect(screen.getByTestId("invoices-create").props.className).not.toMatch(
      /\bh-11\b/,
    );
    await fireEvent.press(screen.getByTestId("invoices-create"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/projects/${PROJECT_ID}/invoices/new`,
    );
  });
});

describe("expenses tab · admin", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
  });

  // An admin's page opens on "Biểu đồ" (owner, 09/12/2026); these cases read "Sổ chi".
  async function renderLedger() {
    await renderWithProviders(<ExpensesTab />);
    await fireEvent.press(await screen.findByTestId("expenses-view-ledger"));
  }

  it("keeps the purses a manager does not get", async () => {
    await renderLedger();

    // Await the ledger before reading it — the rows arrive with the query.
    expect(
      await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeTruthy();
    expect(
      screen.getByTestId(`invoice-row-${INVOICE_RELEASE.id}`),
    ).toBeTruthy();
    expect(screen.getByTestId("expenses-purse-company")).toBeTruthy();
    expect(screen.getByTestId("expenses-purse-personal")).toBeTruthy();
    expect(
      screen.getByTestId("export-type-option-released_funds"),
    ).toBeTruthy();
  });

  it("says what its counts cover and what sits in no purse", async () => {
    await renderLedger();
    await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`);

    // Materials 540 (personal) + two labor rows 100 and 80; the release is not an expense.
    expect(screen.getByTestId("expenses-total-caption")).toHaveTextContent(
      containing(i18n.t("expenses.spendCount", { count: 3 })),
    );
    // The two labor rows have no payment method: in neither purse, as the web says.
    expect(screen.getByTestId("expenses-no-purse")).toHaveTextContent(
      i18n.t("invoices.summary.noPurseSpend", {
        count: 2,
        amount: formatMoney(180),
      }),
    );
  });

  it("sums the releases under the 'released funds' chip instead of 0,00 €", async () => {
    await renderLedger();
    await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`);

    await fireEvent.press(screen.getByTestId("expenses-filter-released_funds"));

    expect(screen.getByTestId("expenses-total")).toHaveTextContent(
      formatMoney(20000),
    );
    expect(screen.getByTestId("expenses-total-caption")).toHaveTextContent(
      i18n.t("invoices.summary.releasedTotal"),
    );
    expect(
      screen.queryByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeNull();
  });

  it("says a month without expenses in words, not '0 · −100 %' (L0-18)", async () => {
    // Every fixture row sits in this month: the month before has nothing.
    const [year, monthNumber] = MONTH.split("-").map(Number);
    const before = new Date(year, monthNumber - 2, 1);
    const previous = `${before.getFullYear()}-${String(before.getMonth() + 1).padStart(2, "0")}`;
    mockParams = { id: PROJECT_ID, month: previous, focus: "1" };
    await renderWithProviders(<ExpensesTab />);

    await waitFor(() =>
      expect(screen.getByTestId("expenses-total-caption")).toHaveTextContent(
        i18n.t("invoices.summary.noSpendInMonth", monthInSentence(previous)),
      ),
    );
    expect(screen.getByTestId("expenses-total-caption")).not.toHaveTextContent(
      /%|—/,
    );
  });

  it("words the dash of a month with nothing to compare with (L0-18)", async () => {
    await renderLedger();
    await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`);

    // Nothing was spent the month before: "—" stays on screen, a screen reader gets words.
    const caption = screen.getByTestId("expenses-total-caption");
    expect(caption).toHaveTextContent(containing("—"));
    expect(caption).toHaveProp(
      "accessibilityLabel",
      [
        i18n.t("expenses.spendCount", { count: 3 }),
        i18n.t("invoices.summary.noComparison"),
      ].join(" · "),
    );
  });
});

describe("expenses tab · manager without a full project view", () => {
  beforeEach(() => {
    mockPersona = persona("manager", {
      deny: ["project:manage_labor", "project:view_pay"],
    });
  });

  // Linked to no worker, so outside worker mode: the backend answers the ledger with nothing,
  // and the tab says the area is reserved instead of drawing an empty month.
  it("says the expenses are reserved and offers no export the backend would refuse", async () => {
    await renderWithProviders(<ExpensesTab />);

    expect(await screen.findByTestId("restricted-area")).toBeTruthy();
    expect(screen.getByText(i18n.t("labor.restricted.expenses"))).toBeTruthy();
    expect(
      screen.queryByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeNull();
    expect(screen.queryByTestId("invoices-export")).toBeNull();
  });
});

describe("expenses tab · member (worker mode)", () => {
  beforeEach(() => {
    mockPersona = persona("member");
  });

  it("shows the read-only salary view and asks only for the worker's labor invoices", async () => {
    await renderWithProviders(<ExpensesTab />);

    expect(await screen.findByTestId("worker-salary-title")).toBeTruthy();
    expect(await screen.findByTestId("salaries-outstanding")).toBeTruthy();
    expect(screen.getByText(i18n.t("salaries.readOnly"))).toBeTruthy();
    expect(screen.queryByTestId("invoices-create")).toBeNull();
    expect(screen.queryByTestId("invoices-export")).toBeNull();
    expect(screen.queryByTestId(`salary-pay-${MONTH}`)).toBeNull();
    expect(screen.queryByTestId(`salary-unpay-${MONTH}`)).toBeNull();

    // Never the whole ledger: every invoices request carries the labor filter (the first one
    // fires before the worker list answers, the next one names the worker).
    const queries = callsTo(
      mockGet,
      "/api/v1/projects/{project_id}/invoices",
    ).map(
      (call) =>
        (
          call[1] as {
            params: { query: { type?: string; worker_id?: string } };
          }
        ).params.query,
    );
    expect(queries.length).toBeGreaterThan(0);
    expect(queries.every((query) => query.type === "labor")).toBe(true);
    expect(queries.some((query) => query.worker_id === WORKER_MINH.id)).toBe(
      true,
    );
  });
});

describe("salaries section · manager", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
  });

  it("lets a manager mark the month paid", async () => {
    await renderWithProviders(
      <ProjectSalariesSection projectId={PROJECT_ID} />,
    );

    // Minh (first worker) earned 150 this month and has no payment → unpaid.
    expect(await screen.findByTestId(`salary-month-${MONTH}`)).toBeTruthy();
    expect(await screen.findByTestId(`salary-pay-${MONTH}`)).toBeTruthy();
    expect(screen.queryByText(i18n.t("salaries.readOnly"))).toBeNull();
  });
});

describe("new invoice · manager", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
    mockParams = { id: PROJECT_ID, type: "released_funds" };
    mockPost.mockImplementation(async (_path: string, options: unknown) => ({
      data: {
        ...INVOICE_RELEASE,
        id: "created-1",
        ...(options as { body: Record<string, unknown> }).body,
      },
      response: { status: 201, statusText: "Created" },
    }));
  });

  it("ignores a released-funds deep link and opens an expense instead", async () => {
    await renderWithProviders(<NewInvoiceScreen />);

    // `?type=released_funds` is a link the manager can still be handed (an old
    // build, a shared URL); without project:view_budget the form falls back to
    // the everyday expense type rather than posting a release the API refuses.
    expect(await screen.findByTestId("invoice-type")).toHaveTextContent(
      containing(i18n.t("invoices.types.materials_services")),
    );
    expect(screen.getByTestId("invoice-type")).not.toHaveTextContent(
      containing(i18n.t("invoices.types.released_funds")),
    );
  });
});

describe("new invoice · admin", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
    mockParams = { id: PROJECT_ID, type: "released_funds" };
    mockPost.mockImplementation(async (_path: string, options: unknown) => ({
      data: {
        ...INVOICE_RELEASE,
        id: "created-1",
        ...(options as { body: Record<string, unknown> }).body,
      },
      response: { status: 201, statusText: "Created" },
    }));
  });

  it("presets the released-funds type, posts the invoice and opens its detail", async () => {
    await renderWithProviders(<NewInvoiceScreen />);

    expect(await screen.findByTestId("invoice-type")).toHaveTextContent(
      containing(i18n.t("invoices.types.released_funds")),
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-recipient"),
      "Banque",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-description"),
      "Déblocage 2",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-price"),
      "5000",
    );
    await fireEvent.press(screen.getByTestId("invoice-submit"));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith(
        "/api/v1/projects/{project_id}/invoices",
        expect.objectContaining({
          body: expect.objectContaining({
            type: "released_funds",
            recipient_name: "Banque",
            items: [
              expect.objectContaining({
                description: "Déblocage 2",
                unit_price: 5000,
              }),
            ],
          }),
        }),
      ),
    );
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith(
        `/projects/${PROJECT_ID}/invoices/created-1`,
      ),
    );
    expect(screen.queryByTestId("invoice-form-error")).toBeNull();
  });
});

describe("invoice detail · manager", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
    mockParams = { id: PROJECT_ID, invoiceId: INVOICE_MATERIALS.id };
  });

  it("offers back and retry when the invoice cannot be loaded", async () => {
    const answer = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) =>
      path === "/api/v1/projects/{project_id}/invoices/{invoice_id}"
        ? {
            error: { message: "boom" },
            response: { status: 500, statusText: "Server Error" },
          }
        : answer(path, options as never),
    );
    await renderWithProviders(<InvoiceDetailScreen />);

    expect(await screen.findByTestId("error-state")).toBeTruthy();
    expect(screen.getByTestId("header-back")).toBeTruthy();
    const detailCalls = () =>
      callsTo(mockGet, "/api/v1/projects/{project_id}/invoices/{invoice_id}")
        .length;
    const before = detailCalls();
    await fireEvent.press(screen.getByText(i18n.t("common.retry")));
    await waitFor(() => expect(detailCalls()).toBeGreaterThan(before));
  });

  it("says the invoice is unavailable, without a Retry, when the backend answers 404", async () => {
    const answer = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) =>
      path === "/api/v1/projects/{project_id}/invoices/{invoice_id}"
        ? {
            error: { error: "NotFound", message: "Invoice not found" },
            response: { status: 404, statusText: "Not Found" },
          }
        : answer(path, options as never),
    );
    await renderWithProviders(<InvoiceDetailScreen />);

    expect(
      await screen.findByText(i18n.t("invoices.unavailable")),
    ).toBeTruthy();
    expect(screen.queryByTestId("error-state")).toBeNull();
    expect(screen.queryByText(i18n.t("common.retry"))).toBeNull();
    expect(screen.getByTestId("header-back")).toBeTruthy();
  });

  it("shows the write actions but not the company refund prompt", async () => {
    await renderWithProviders(<InvoiceDetailScreen />);

    expect(await screen.findByTestId("invoice-actions")).toBeTruthy();
    expect(screen.getByTestId("invoice-edit")).toBeTruthy();
    expect(screen.getByTestId("invoice-delete")).toBeTruthy();
    expect(screen.getByTestId("attachment-add")).toBeTruthy();

    // The refund workflow writes through the company-scoped billing endpoint, which answers
    // 403 to anyone who is not a company admin — a manager is not, so the prompt stays away.
    await waitFor(() =>
      // The gate reads the project's company against the session's companies.
      expect(
        callsTo(mockGet, "/api/v1/projects/{project_id}").length,
      ).toBeGreaterThan(0),
    );
    expect(screen.queryByTestId("invoice-transfer-company")).toBeNull();

    await fireEvent.press(screen.getByTestId("invoice-edit"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/projects/${PROJECT_ID}/invoices/${INVOICE_MATERIALS.id}/edit`,
    );
  });

  it("drops edit and delete on an invoice the backend freezes", async () => {
    // An auto-generated row mirrors its billing document and a refunded one is closed:
    // the API rejects a write to either, so the buttons that would try are not drawn.
    const frozen = {
      ...INVOICE_MATERIALS,
      is_auto_generated: true,
      refundable_status: "refunded",
    };
    const answer = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) =>
      path === "/api/v1/projects/{project_id}/invoices/{invoice_id}"
        ? { data: frozen, response: { status: 200, statusText: "OK" } }
        : answer(path, options as never),
    );

    await renderWithProviders(<InvoiceDetailScreen />);

    expect(await screen.findByTestId("invoice-actions")).toBeTruthy();
    // Attachments stay: only the invoice body is frozen.
    expect(screen.getByTestId("attachment-add")).toBeTruthy();
    expect(screen.queryByTestId("invoice-edit")).toBeNull();
    expect(screen.queryByTestId("invoice-delete")).toBeNull();

    // No colour set and none can be: the palette is not offered at all.
    expect(screen.queryByTestId("detail-highlight-row")).toBeNull();
  });

  it("dims a frozen invoice's colour and says why it cannot change", async () => {
    const frozen = {
      ...INVOICE_MATERIALS,
      is_auto_generated: true,
      highlight_color: "blue",
    };
    const answer = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) =>
      path === "/api/v1/projects/{project_id}/invoices/{invoice_id}"
        ? { data: frozen, response: { status: 200, statusText: "OK" } }
        : answer(path, options as never),
    );

    await renderWithProviders(<InvoiceDetailScreen />);

    expect(
      await screen.findByTestId("detail-highlight-locked"),
    ).toHaveTextContent(i18n.t("invoices.detail.highlightLockedAuto"));
    expect(screen.getByTestId("detail-highlight-green")).toHaveStyle({
      opacity: 0.35,
    });
    expect(screen.getByTestId("detail-highlight-blue")).toHaveStyle({
      opacity: 1,
    });
    await fireEvent.press(screen.getByTestId("detail-highlight-green"));
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockPatch).not.toHaveBeenCalled();
  });
});

describe("invoice detail · orphaned funds release", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
    mockParams = { id: PROJECT_ID, invoiceId: INVOICE_MATERIALS.id };
  });

  it("offers delete, not edit, on an auto-generated release whose facture is gone", async () => {
    const orphan = {
      ...INVOICE_RELEASE,
      id: INVOICE_MATERIALS.id,
      is_auto_generated: true,
      source_billing_document_id: null,
      refunds_invoice_id: null,
    };
    const answer = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) =>
      path === "/api/v1/projects/{project_id}/invoices/{invoice_id}"
        ? { data: orphan, response: { status: 200, statusText: "OK" } }
        : answer(path, options as never),
    );

    await renderWithProviders(<InvoiceDetailScreen />);

    expect(await screen.findByTestId("invoice-delete")).toBeTruthy();
    expect(screen.queryByTestId("invoice-edit")).toBeNull();
  });

  it("keeps a release still linked to its facture frozen", async () => {
    const linked = {
      ...INVOICE_RELEASE,
      id: INVOICE_MATERIALS.id,
      is_auto_generated: true,
      source_billing_document_id: "doc-1",
    };
    const answer = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) =>
      path === "/api/v1/projects/{project_id}/invoices/{invoice_id}"
        ? { data: linked, response: { status: 200, statusText: "OK" } }
        : answer(path, options as never),
    );

    await renderWithProviders(<InvoiceDetailScreen />);

    expect(await screen.findByTestId("invoice-actions")).toBeTruthy();
    expect(screen.queryByTestId("invoice-delete")).toBeNull();
  });
});

describe("invoice detail · company admin", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
    mockParams = { id: PROJECT_ID, invoiceId: INVOICE_MATERIALS.id };
    mockPatch.mockImplementation(async () => ({
      data: { ...INVOICE_MATERIALS, refundable_status: "refundable" },
      response: { status: 200, statusText: "OK" },
    }));
  });

  it("hands a materials expense to the company refund flow", async () => {
    await renderWithProviders(<InvoiceDetailScreen />);

    // Company project + materials invoice not yet in the refund workflow → transfer prompt.
    const transfer = await screen.findByTestId("invoice-transfer-company");
    await fireEvent.press(transfer);
    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith(
        "/api/v1/billing/materials-expenses/{invoice_id}",
        expect.objectContaining({
          params: { path: { invoice_id: INVOICE_MATERIALS.id } },
          body: expect.objectContaining({ refundable_status: "refundable" }),
        }),
      ),
    );
  });

  it("keeps the transfer prompt away from an expense already paid by the company", async () => {
    // The endpoint answers 400 for company money: it is not the user's to be refunded.
    const answer = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) =>
      path === "/api/v1/projects/{project_id}/invoices/{invoice_id}"
        ? {
            data: {
              ...INVOICE_MATERIALS,
              paid_by_company: true,
              paid_by_personal: false,
            },
            response: { status: 200, statusText: "OK" },
          }
        : answer(path, options as never),
    );

    await renderWithProviders(<InvoiceDetailScreen />);

    expect(await screen.findByTestId("invoice-actions")).toBeTruthy();
    await waitFor(() =>
      // The gate reads the project's company against the session's companies.
      expect(
        callsTo(mockGet, "/api/v1/projects/{project_id}").length,
      ).toBeGreaterThan(0),
    );
    expect(screen.queryByTestId("invoice-transfer-company")).toBeNull();
  });
});

describe("new invoice · member (deep link)", () => {
  beforeEach(() => {
    mockPersona = persona("member");
    mockParams = { id: PROJECT_ID };
  });

  it("answers with the reason instead of a form that cannot be saved", async () => {
    await renderWithProviders(<NewInvoiceScreen />);

    expect(await screen.findByText(i18n.t("invoices.restricted"))).toBeTruthy();
    expect(screen.queryByTestId("invoice-submit")).toBeNull();
  });
});

describe("new invoice · quantity", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
    mockParams = { id: PROJECT_ID };
  });

  it("refuses a described line whose quantity is not a positive number", async () => {
    await renderWithProviders(<NewInvoiceScreen />);

    await fireEvent.changeText(
      await screen.findByTestId("invoice-recipient"),
      "Leroy Merlin",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-description"),
      "Carrelage",
    );
    await fireEvent.changeText(screen.getByTestId("invoice-item-0-price"), "8");
    // The backend answers 422 on a quantity of zero or less.
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-quantity"),
      "0",
    );
    await fireEvent.press(screen.getByTestId("invoice-submit"));

    // Said next to the field, and counted in the banner by the button.
    expect(
      screen.getByText(i18n.t("invoices.form.quantityPositive")),
    ).toBeTruthy();
    expect(screen.getByTestId("invoice-form-error")).toHaveTextContent(
      containing(i18n.t("invoices.form.fixFields", { count: 1 })),
    );
    expect(mockPost).not.toHaveBeenCalled();

    // A typo reads as no quantity at all, and is refused the same way.
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-quantity"),
      "deux",
    );
    await fireEvent.press(screen.getByTestId("invoice-submit"));
    expect(mockPost).not.toHaveBeenCalled();

    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-quantity"),
      "2",
    );
    await fireEvent.press(screen.getByTestId("invoice-submit"));
    await waitFor(() => expect(mockPost).toHaveBeenCalled());
  });
});

describe("new invoice · amount limits", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
    mockParams = { id: PROJECT_ID };
  });

  async function fillLine(quantity: string, price: string) {
    await fireEvent.changeText(
      await screen.findByTestId("invoice-recipient"),
      "Leroy Merlin",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-description"),
      "Carrelage",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-quantity"),
      quantity,
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-price"),
      price,
    );
  }

  it("refuses an amount past the API caps instead of posting it", async () => {
    await renderWithProviders(<NewInvoiceScreen />);
    await fillLine("1", "1e300");
    await fireEvent.press(screen.getByTestId("invoice-submit"));

    expect(screen.getByTestId("invoice-form-error")).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();

    await fillLine("10000000", "8");
    await fireEvent.press(screen.getByTestId("invoice-submit"));
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("refuses a negative unit price on a type that cannot carry one", async () => {
    await renderWithProviders(<NewInvoiceScreen />);
    await fireEvent.press(
      await screen.findByTestId("invoice-type-option-others"),
    );
    await fillLine("1", "-5");
    await fireEvent.press(screen.getByTestId("invoice-submit"));

    // Said next to the field, and counted in the banner by the button.
    expect(
      screen.getByText(i18n.t("invoices.form.pricePositive")),
    ).toBeTruthy();
    expect(screen.getByTestId("invoice-form-error")).toHaveTextContent(
      containing(i18n.t("invoices.form.fixFields", { count: 1 })),
    );
    expect(mockPost).not.toHaveBeenCalled();
  });
});

describe("invoice detail · member (deep link)", () => {
  beforeEach(() => {
    mockPersona = persona("member");
    mockParams = { id: PROJECT_ID, invoiceId: INVOICE_MATERIALS.id };
  });

  it("keeps the sheet readable but hides every write control", async () => {
    await renderWithProviders(<InvoiceDetailScreen />);

    expect(await screen.findByTestId("invoice-actions")).toBeTruthy();
    expect(screen.getByTestId("invoice-print")).toBeTruthy();
    // Wait for the project row (the scoped permissions) before judging the gated controls.
    await waitFor(() =>
      expect(callsTo(mockGet, "/api/v1/projects/{project_id}")).toHaveLength(1),
    );
    expect(screen.queryByTestId("invoice-edit")).toBeNull();
    expect(screen.queryByTestId("invoice-delete")).toBeNull();
    expect(screen.queryByTestId("attachment-add")).toBeNull();
    expect(screen.queryByTestId("invoice-transfer-company")).toBeNull();
    expect(screen.queryByTestId("invoice-mark-refunded")).toBeNull();

    // No colour to show and none to set: the inert palette is not drawn (a tap would PUT).
    expect(screen.queryByTestId("detail-highlight-row")).toBeNull();
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockPatch).not.toHaveBeenCalled();
  });
});

describe("new invoice · inline field errors", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
    mockParams = { id: PROJECT_ID };
  });

  it("flags an empty recipient, an ambiguous price and a 0150 VAT at their fields", async () => {
    await renderWithProviders(<NewInvoiceScreen />);
    await fireEvent.changeText(
      await screen.findByTestId("invoice-item-0-description"),
      "Carrelage",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-price"),
      "1.500",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-vat"),
      "0150",
    );
    await fireEvent.press(screen.getByTestId("invoice-submit"));

    expect(
      // A materials expense names its supplier (P-10).
      screen.getByText(i18n.t("invoices.form.supplierRequired")),
    ).toBeTruthy();
    expect(
      screen.getByText(
        i18n.t("invoices.form.amountAmbiguous", {
          typed: "1.500",
          grouped: "1500",
        }),
      ),
    ).toBeTruthy();
    expect(screen.getByText(i18n.t("invoices.form.vatRange"))).toBeTruthy();
    expect(screen.getByTestId("invoice-form-error")).toHaveTextContent(
      containing(i18n.t("invoices.form.fixFields", { count: 3 })),
    );
    expect(mockPost).not.toHaveBeenCalled();
  });
});

describe("expenses tab · opened from an overview chart", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
  });

  it("opens on the tapped type, leaving the other types out", async () => {
    mockParams = { id: PROJECT_ID, type: "labor", focus: "1" };
    await renderWithProviders(<ExpensesTab />);
    expect(await screen.findByTestId("expenses-filter-labor")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(
      screen.queryByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeNull();
  });
});

describe("new expense · unsaved changes (P-12)", () => {
  const BACK = { type: "GO_BACK" };

  beforeEach(() => {
    mockPersona = persona("manager");
    mockParams = { id: PROJECT_ID };
    mockPreventRemove = null;
  });

  async function typeSupplier() {
    await fireEvent.changeText(
      await screen.findByTestId("invoice-recipient"),
      "Brico Dépôt",
    );
  }

  it("lets an untouched form go, and guards it once something is typed", async () => {
    await renderWithProviders(<NewInvoiceScreen />);
    await screen.findByTestId("invoice-recipient");
    expect(mockPreventRemove?.prevent).toBe(false);

    await typeSupplier();
    await waitFor(() => expect(mockPreventRemove?.prevent).toBe(true));
  });

  it("asks before leaving; Stay keeps the data, Discard leaves", async () => {
    await renderWithProviders(<NewInvoiceScreen />);
    await typeSupplier();
    await waitFor(() => expect(mockPreventRemove?.prevent).toBe(true));

    await act(async () =>
      mockPreventRemove?.callback({ data: { action: BACK } }),
    );
    expect(screen.getByText(i18n.t("invoices.form.discardTitle"))).toBeTruthy();
    await fireEvent.press(screen.getByTestId("confirm-cancel"));
    expect(mockNavigation.dispatch).not.toHaveBeenCalled();
    expect(screen.getByTestId("invoice-recipient").props.value).toBe(
      "Brico Dépôt",
    );

    await act(async () =>
      mockPreventRemove?.callback({ data: { action: BACK } }),
    );
    await fireEvent.press(screen.getByTestId("confirm-ok"));
    expect(mockNavigation.dispatch).toHaveBeenCalledWith(BACK);
  });

  it("keeps the form and says so when the save never reaches the server", async () => {
    mockPost.mockRejectedValue(new TypeError("Network request failed"));
    await renderWithProviders(<NewInvoiceScreen />);
    await typeSupplier();
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-description"),
      "Plâtre",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-price"),
      "12",
    );
    await fireEvent.press(screen.getByTestId("invoice-submit"));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(
        i18n.t("common.networkError"),
        "error",
        { durationMs: expect.any(Number) },
      ),
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(screen.getByTestId("invoice-recipient").props.value).toBe(
      "Brico Dépôt",
    );
    expect(mockPreventRemove?.prevent).toBe(true);
  });

  it("lets the screen leave for the new expense once it is saved", async () => {
    mockPost.mockImplementation(async (_path: string, options: unknown) => ({
      data: {
        ...INVOICE_MATERIALS,
        id: "created-2",
        ...(options as { body: Record<string, unknown> }).body,
      },
      response: { status: 201, statusText: "Created" },
    }));
    await renderWithProviders(<NewInvoiceScreen />);
    await typeSupplier();
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-description"),
      "Plâtre",
    );
    await fireEvent.changeText(
      screen.getByTestId("invoice-item-0-price"),
      "12",
    );
    await fireEvent.press(screen.getByTestId("invoice-submit"));
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith(
        `/projects/${PROJECT_ID}/invoices/created-2`,
      ),
    );
    // The replace is let through without a question.
    await act(async () =>
      mockPreventRemove?.callback({ data: { action: BACK } }),
    );
    expect(mockNavigation.dispatch).toHaveBeenCalledWith(BACK);
    expect(screen.queryByText(i18n.t("invoices.form.discardTitle"))).toBeNull();
  });
});
