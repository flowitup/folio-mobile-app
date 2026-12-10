import {
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";

import i18n from "@/i18n";
import OverviewTab from "../../app/(app)/(tabs)/index";
import { businessToday } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import type { Invoice } from "@/features/invoices/invoice-types";
import {
  COMPANY_ID,
  INVOICE_MATERIALS,
  PROJECT_ID,
  TODAY,
  answerGet,
  callsTo,
  containing,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * Overview tab per company role. A manager and an admin get the ink hero with the money
 * figures and quick actions; a member (no `project:manage_labor`) gets their own attendance
 * view instead and the app never even asks for the invoice ledger on their behalf.
 */
let mockPersona: Persona = persona("manager");
const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};

jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockPersona.user }),
}));

// Open-Meteo is reached with the global `fetch`; the strip is not what these tests assert on.
jest.mock("@/features/dashboard/weather-api", () => ({
  useSiteWeather: () => ({ data: null, isPending: false, isError: false }),
}));

// The home order is one constant (L34, B10); the tests flip it to render both orders.
let mockFirstBlock: "money" | "today" = "money";
jest.mock("@/features/dashboard/home-order", () => {
  const actual = jest.requireActual("@/features/dashboard/home-order");
  // A real getter (an object spread would copy the value once, at import): each render reads
  // the order the test set. `__esModule` keeps the import live.
  const mocked = { __esModule: true, homeBlockOrder: actual.homeBlockOrder };
  Object.defineProperty(mocked, "HOME_FIRST_BLOCK", {
    enumerable: true,
    get: () => mockFirstBlock,
  });
  return mocked;
});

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
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    PUT: jest.fn(),
    PATCH: jest.fn(),
    DELETE: jest.fn(),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockFirstBlock = "money";
  mockGet.mockImplementation(answerGet(() => mockPersona));
});

/** Where a testID first appears in the rendered tree, top to bottom (-1: absent). */
function treeIndex(testID: string): number {
  const order: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    const element = node as {
      props?: { testID?: unknown };
      children?: unknown;
    };
    if (typeof element.props?.testID === "string")
      order.push(element.props.testID);
    walk(element.children);
  };
  walk(screen.toJSON());
  return order.indexOf(testID);
}

/** The materials expense waits for its company refund, so the tile offers "View". */
function withPendingRefund() {
  const answer = answerGet(() => mockPersona);
  mockGet.mockImplementation(async (path: string, options?: unknown) => {
    const result = await answer(path, options as never);
    if (path !== "/api/v1/projects/{project_id}/invoices") return result;
    const data = result.data as { invoices: Invoice[] };
    return {
      ...result,
      data: {
        ...data,
        invoices: data.invoices.map((row) =>
          row.id === INVOICE_MATERIALS.id
            ? { ...row, refundable_status: "refundable" }
            : row,
        ),
      },
    };
  });
}

describe("overview tab · manager", () => {
  beforeEach(() => {
    mockPersona = persona("manager");
  });

  it('renders the ink hero, "Cần xử lý", the agenda and today on site', async () => {
    await renderWithProviders(<OverviewTab />);

    expect(await screen.findByTestId("overview-headline")).toBeTruthy();
    expect(screen.getByTestId("overview-remaining")).toBeTruthy();
    // Financing side: no project:view_budget on the matrix, so the ring (spend
    // as a share of the credit) and the bank draw-down are both absent. The
    // fixture still serves the admin's payload — budget 60 000, 20 000
    // released — so these assertions fail if the client-side gate is removed,
    // rather than passing on an empty response.
    expect(screen.queryByTestId("overview-ring-pct")).toBeNull();
    expect(screen.queryByTestId("overview-figure-bank")).toBeNull();
    expect(await screen.findByTestId("overview-needs-action")).toBeTruthy();
    expect(
      screen.getByTestId("overview-labor-unpaid-amount"),
    ).toHaveTextContent(containing(formatMoney(230)));
    // The 80 € labor invoice with no worker settles nobody: said apart under the tile (P-02).
    expect(screen.getByTestId("overview-labor-unassigned")).toHaveTextContent(
      i18n.t("dashboard.overview.unassignedLabor", {
        amount: formatMoney(80),
      }),
    );
    expect(screen.getByTestId("overview-agenda")).toBeTruthy();
    expect(screen.getByText("Livraison carrelage")).toBeTruthy();
    expect(screen.getByTestId("overview-today-on-site")).toBeTruthy();
    expect(screen.queryByTestId("worker-attendance-title")).toBeNull();
  });

  it("quick actions open the invoice form and the payments segment, but not a release", async () => {
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-headline");

    await fireEvent.press(screen.getByTestId("overview-add-invoice"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/projects/${PROJECT_ID}/invoices/new`,
    );

    // Recording a release needs project:view_budget, which a manager lacks.
    expect(screen.queryByTestId("overview-add-release")).toBeNull();

    // The labor tab keys its segment effect on the params it receives, so the call carries a
    // fresh `focus` nonce: without it a second tap after the user switched segment does nothing.
    await fireEvent.press(screen.getByTestId("overview-pay-labor"));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: "/(app)/(tabs)/labor",
      params: { segment: "payments", focus: expect.any(String) },
    });
    const first = mockRouter.navigate.mock.calls.at(-1)?.[0] as {
      params: { focus: string };
    };
    jest.spyOn(Date, "now").mockReturnValue(Number(first.params.focus) + 1000);
    await fireEvent.press(screen.getByTestId("overview-pay-labor"));
    const second = mockRouter.navigate.mock.calls.at(-1)?.[0] as {
      params: { focus: string };
    };
    expect(second.params.focus).not.toBe(first.params.focus);
    jest.restoreAllMocks();
  });

  it("turns today on site into one button straight into today's attendance", async () => {
    await renderWithProviders(<OverviewTab />);
    const card = await screen.findByTestId("overview-today-on-site");
    // The fixture has one worker logged today, so the card offers to correct it.
    await waitFor(() =>
      expect(screen.getByTestId("overview-today-action")).toHaveTextContent(
        i18n.t("dashboard.today.editToday", { count: 1 }),
      ),
    );
    await fireEvent.press(card);
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: "/(app)/(tabs)/labor",
      params: {
        segment: "calendar",
        day: businessToday(),
        log: "edit",
        focus: expect.any(String),
      },
    });
  });

  it("asks to log today while nobody is logged yet", async () => {
    mockGet.mockImplementation(answerGet(() => mockPersona, { entries: [] }));
    await renderWithProviders(<OverviewTab />);
    const card = await screen.findByTestId("overview-today-on-site");
    expect(screen.getByTestId("overview-today-action")).toHaveTextContent(
      i18n.t("dashboard.today.logToday"),
    );
    await fireEvent.press(card);
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: "/(app)/(tabs)/labor",
      params: expect.objectContaining({ log: "1", day: businessToday() }),
    });
  });

  it("drops both invoice actions when the project denies project:manage_invoices", async () => {
    mockPersona = persona("manager", { deny: ["project:manage_invoices"] });
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-headline");

    // POST /invoices refuses them, so neither the expense nor the release action is offered.
    await waitFor(() =>
      expect(screen.queryByTestId("overview-add-invoice")).toBeNull(),
    );
    expect(screen.queryByTestId("overview-add-release")).toBeNull();
    // Paying labor is a different permission and stays.
    expect(screen.getByTestId("overview-pay-labor")).toBeTruthy();
  });

  it("keeps today on site a plain line for a caller who may not log attendance", async () => {
    mockPersona = persona("manager", { deny: ["project:manage_labor"] });
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-today-on-site");
    expect(screen.queryByTestId("overview-today-action")).toBeNull();
    expect(
      screen.getByTestId("overview-today-on-site").props.accessibilityRole,
    ).toBeUndefined();
  });

  it("drops the pay-labor action for a caller who can neither manage labor nor view pay", async () => {
    mockPersona = persona("manager", {
      deny: ["project:manage_labor", "project:view_pay"],
    });
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-headline");

    await waitFor(() =>
      expect(screen.queryByTestId("overview-pay-labor")).toBeNull(),
    );
    expect(screen.getByTestId("overview-add-invoice")).toBeTruthy();
    // Their attendance view is their own worker only, so no head count of the site.
    const location = screen.getByTestId("overview-today-location");
    for (const count of [0, 1, 2, 3])
      expect(location).not.toHaveTextContent(
        containing(i18n.t("dashboard.today.workers", { count })),
      );
  });

  it("sends a manager (not a company admin) to the expenses tab for pending refunds", async () => {
    withPendingRefund();
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-needs-action");

    await fireEvent.press(screen.getByTestId("overview-pending-refunds"));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/(app)/(tabs)/expenses");
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe("overview tab · nothing due", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
  });

  it("offers no 'pay now' or 'view' over 0,00 €", async () => {
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-needs-action");
    expect(screen.getByTestId("overview-figure-pending")).toHaveTextContent(
      containing(formatMoney(0)),
    );
    expect(screen.queryByTestId("overview-pending-refunds")).toBeNull();
  });
});

describe("overview tab · admin", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
  });

  it("shows the financing side a manager does not get", async () => {
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-headline");

    expect(screen.getByTestId("overview-ring-pct")).toBeTruthy();
    // Bank credit still to draw: budget 60 000 − 20 000 released.
    expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
      containing(formatMoney(40000)),
    );

    await fireEvent.press(screen.getByTestId("overview-add-release"));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: `/projects/${PROJECT_ID}/invoices/new`,
      params: { type: "released_funds" },
    });
  });

  /**
   * The invoice list as the server answers it, changed by `patch` (S3-BE-6 contract: the
   * bank_credit_* meta beside funds_released_total). The fixtures' release of 20 000 is manual.
   */
  function withInvoiceList(
    patch: (data: {
      invoices: Invoice[];
      funds_released_total: number;
    }) => object,
  ) {
    const answer = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) => {
      const result = await answer(path, options as never);
      if (path !== "/api/v1/projects/{project_id}/invoices") return result;
      const data = result.data as {
        invoices: Invoice[];
        funds_released_total: number;
      };
      return { ...result, data: { ...data, ...patch(data) } };
    });
  }
  const clientPayment = (ticked: boolean): Invoice => ({
    ...INVOICE_MATERIALS,
    id: "rel-client",
    type: "released_funds",
    total_amount: 8169,
    source_billing_document_id: "bd-1",
    is_auto_generated: true,
    paid_by_personal: false,
    bank_credit_kind: "client_payment",
    bank_credit_drawn: ticked,
    bank_refunded_client_at: ticked ? "2026-12-08T12:30:05+00:00" : null,
    bank_refunded_client_by: ticked ? "u-admin" : null,
    bank_refunded_client_by_name: ticked ? "Admin" : null,
  });
  /** Rule A meta for the fixtures plus one client payment of 8 169 (po.md §14). */
  const ruleA = (ticked: boolean) =>
    withInvoiceList((data) => ({
      invoices: [...data.invoices, clientPayment(ticked)],
      funds_released_total: data.funds_released_total + 8169,
      bank_credit_drawn_total: 20000 + (ticked ? 8169 : 0),
      bank_credit_drawn_count: ticked ? 2 : 1,
      bank_credit_manual_total: 20000,
      bank_credit_manual_count: 1,
      bank_credit_bank_refund_total: 0,
      bank_credit_bank_refund_count: 0,
      bank_credit_client_payments_total: 8169,
      bank_credit_client_payments_count: 1,
      bank_credit_client_payments_refunded_total: ticked ? 8169 : 0,
      bank_credit_client_payments_refunded_count: ticked ? 1 : 0,
    }));

  it("rule A: an unticked client payment leaves the bank figure alone and is still said apart", async () => {
    ruleA(false);
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-headline");

    // Owner, 2026-12-08 (po.md §14): credit − bank_credit_drawn_total, 60 000 − 20 000. The
    // client's 8 169 is not drawn until "Ngân hàng đã hoàn cho khách" is ticked.
    await waitFor(() =>
      expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
        containing(formatMoney(40000)),
      ),
    );
    // W4: the hero names the figure "Chưa giải ngân" (po.md §13).
    expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
      containing(`Chưa giải ngân ${formatMoney(40000)}`),
    );
    expect(screen.getByTestId("overview-figure-client-paid")).toHaveTextContent(
      containing(formatMoney(8169)),
    );
  });

  it("rule A: a ticked client payment is drawn, to the cent", async () => {
    ruleA(true);
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-headline");

    await waitFor(() =>
      expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
        containing(formatMoney(31831)),
      ),
    );
    // "Khách đã trả" keeps every client payment, ticked or not.
    expect(screen.getByTestId("overview-figure-client-paid")).toHaveTextContent(
      containing(formatMoney(8169)),
    );
  });

  it("keeps an older backend's own rule when it sends no bank_credit fields", async () => {
    withInvoiceList((data) => ({
      invoices: [
        ...data.invoices,
        {
          ...INVOICE_MATERIALS,
          id: "rel-client",
          type: "released_funds",
          total_amount: 8169,
          source_billing_document_id: "bd-1",
          is_auto_generated: true,
        },
      ],
      funds_released_total: data.funds_released_total + 8169,
    }));
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-headline");

    await waitFor(() =>
      expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
        containing(formatMoney(31831)),
      ),
    );
  });

  it('reads "Vượt quá" with the amount over when the draws pass the credit (G8)', async () => {
    withInvoiceList(() => ({ bank_credit_drawn_total: 62000 }));
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-headline");

    await waitFor(() =>
      expect(screen.getByTestId("overview-figure-bank")).toHaveTextContent(
        containing(
          `${i18n.t("dashboard.bankRelease.overDrawn")} ${formatMoney(2000)}`,
        ),
      ),
    );
  });

  it('opens the Chi phí list on the releases from "Khách đã trả"', async () => {
    ruleA(false);
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-client-paid-link");

    await fireEvent.press(screen.getByTestId("overview-client-paid-link"));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: "/(app)/(tabs)/expenses",
      params: expect.objectContaining({ type: "released_funds" }),
    });
  });

  it("opens the refund list of the project's company for pending refunds", async () => {
    withPendingRefund();
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-needs-action");

    await fireEvent.press(screen.getByTestId("overview-pending-refunds"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/billing/refundable?company=${COMPANY_ID}`,
    );
    expect(mockRouter.navigate).not.toHaveBeenCalledWith(
      "/(app)/(tabs)/expenses",
    );
  });
});

describe("overview tab · member (worker mode)", () => {
  beforeEach(() => {
    mockPersona = persona("member");
  });

  it("replaces the overview with the worker's own attendance", async () => {
    await renderWithProviders(<OverviewTab />);

    expect(await screen.findByTestId("worker-attendance-title")).toBeTruthy();
    expect(await screen.findByTestId("worker-log-card")).toBeTruthy();
    expect(screen.queryByTestId("overview-headline")).toBeNull();
    expect(screen.queryByTestId("overview-needs-action")).toBeNull();
    expect(screen.queryByTestId("overview-add-invoice")).toBeNull();
  });

  it("never requests the invoice ledger nor the priced single-day summary", async () => {
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("worker-log-card");
    await waitFor(() =>
      expect(
        callsTo(mockGet, "/api/v1/projects/{project_id}/labor/roster"),
      ).toHaveLength(1),
    );

    expect(
      callsTo(mockGet, "/api/v1/projects/{project_id}/invoices"),
    ).toHaveLength(0);
    // The day-pay summary (`from === to`) is only fetched for a caller with project:view_pay.
    const dayPayCalls = callsTo(
      mockGet,
      "/api/v1/projects/{project_id}/labor-summary",
    ).filter((call) => {
      const query = (
        call[1] as { params?: { query?: { from?: string; to?: string } } }
      ).params?.query;
      return query?.from === TODAY && query?.to === TODAY;
    });
    expect(dayPayCalls).toHaveLength(0);
    // The roster still lists colleagues, without any pay figure (D3).
    expect(await screen.findByText("Tuan Worker")).toBeTruthy();
    expect(screen.queryByTestId("roster-pay-w-tuan")).toBeNull();
  });
});

describe("overview tab · home order (L34, B10)", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
  });

  it("ships the money card first, then 'Hôm nay', then 'Cần xử lý'", async () => {
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-needs-action");

    // The money card stays the ink hero: not wrapped as a card in the sheet.
    expect(screen.queryByTestId("overview-money-card")).toBeNull();
    const money = treeIndex("overview-headline");
    const today = treeIndex("overview-today-on-site");
    const needs = treeIndex("overview-needs-action");
    expect(money).toBeGreaterThanOrEqual(0);
    expect(money).toBeLessThan(today);
    expect(today).toBeLessThan(needs);
  });

  it("puts 'Hôm nay' first behind the switch, with the same blocks below", async () => {
    mockFirstBlock = "today";
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-needs-action");

    expect(screen.getByTestId("overview-money-card")).toBeTruthy();
    const today = treeIndex("overview-today-on-site");
    const money = treeIndex("overview-headline");
    const needs = treeIndex("overview-needs-action");
    expect(today).toBeGreaterThanOrEqual(0);
    expect(today).toBeLessThan(money);
    expect(money).toBeLessThan(needs);
    // Same figures in both orders; the ring's share is written like every percent (C6):
    // 720 € of 60 000 € is "1 %", with a no-break space.
    expect(screen.getByTestId("overview-ring-pct").props.children).toBe(
      "1\u00a0%",
    );
  });
});

describe('overview tab · card "Chi 4 tháng" (S3-MOB-14, po.md §17.9)', () => {
  it("comes after every approved block, which keep their order", async () => {
    mockPersona = persona("admin");
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("home-four-months-total");

    const order = [
      "overview-headline",
      "overview-today-on-site",
      "overview-needs-action",
      "overview-spend-by-type",
      "overview-type-trends",
      "overview-agenda",
      "home-four-months",
    ].map(treeIndex);
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // No entry to diagrams the phone does not have yet (S3-MOB-15 is not in this build).
    expect(screen.queryByText("Xem bằng sơ đồ")).toBeNull();
  });

  it("a site manager gets the same card", async () => {
    mockPersona = persona("manager");
    await renderWithProviders(<OverviewTab />);
    expect(await screen.findByTestId("home-four-months-total")).toBeTruthy();
  });

  it("worker mode has no money card, so no card either", async () => {
    mockPersona = persona("member");
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("worker-log-card");
    expect(screen.queryByTestId("home-four-months")).toBeNull();
  });
});

describe("overview tab · the two 'chờ hoàn' rows (L36)", () => {
  it("gives a manager both rows, each with its own figure, never added", async () => {
    mockPersona = persona("manager");
    withPendingRefund();
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-needs-action");

    // The materials expense waits on both sides (B-126): it is in both figures, once each.
    expect(screen.getByTestId("overview-figure-pending")).toHaveTextContent(
      containing(formatMoney(INVOICE_MATERIALS.total_amount)),
    );
    expect(
      screen.getByTestId("overview-figure-bank-pending"),
    ).toHaveTextContent(
      containing(formatMoney(INVOICE_MATERIALS.total_amount)),
    );
    expect(
      screen.queryByText(
        containing(formatMoney(2 * INVOICE_MATERIALS.total_amount)),
      ),
    ).toBeNull();
  });

  it("opens the same pair of lists from the bank row as from the company row", async () => {
    mockPersona = persona("admin");
    withPendingRefund();
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-needs-action");

    await fireEvent.press(screen.getByTestId("overview-bank-refunds"));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/billing/refundable?company=${COMPANY_ID}`,
    );
  });

  it("keeps the bank row at 0,00 € with nothing to open", async () => {
    mockPersona = persona("admin");
    await renderWithProviders(<OverviewTab />);
    await screen.findByTestId("overview-needs-action");

    // The bank row's figure appears once the expense list is in, which can land after the card.
    expect(
      await screen.findByTestId("overview-figure-bank-pending"),
    ).toHaveTextContent(containing(formatMoney(0)));
    expect(screen.queryByTestId("overview-bank-refunds")).toBeNull();
  });
});

describe('overview tab · "Cần xử lý" while the expense list loads or fails (po.md §6)', () => {
  beforeEach(() => {
    mockPersona = persona("manager");
  });

  /** The invoice list answers with `answer`; every other path as usual. */
  function invoicesAnswer(answer: () => Promise<unknown>) {
    const fallback = answerGet(() => mockPersona);
    mockGet.mockImplementation(async (path: string, options?: unknown) =>
      path === "/api/v1/projects/{project_id}/invoices"
        ? answer()
        : fallback(path, options as never),
    );
  }

  it("shows the wages row and a skeleton per refund row, never 0,00 €", async () => {
    invoicesAnswer(() => new Promise(() => undefined));
    await renderWithProviders(<OverviewTab />);

    const card = await screen.findByTestId("overview-needs-action");
    // "Lương chưa trả" comes with the site (labor_unpaid), not with the list.
    expect(
      screen.getByTestId("overview-labor-unpaid-amount"),
    ).toHaveTextContent(formatMoney(230));
    expect(screen.getByTestId("overview-company-refund-loading")).toBeTruthy();
    expect(screen.getByTestId("overview-bank-refund-loading")).toBeTruthy();
    expect(screen.queryByTestId("overview-figure-pending")).toBeNull();
    expect(screen.queryByTestId("overview-figure-bank-pending")).toBeNull();
    // No figure stands in the refund rows while they load ("230,00 €" is the wages row).
    for (const row of [
      "overview-company-refund-row",
      "overview-bank-refund-row",
    ])
      expect(within(card).getByTestId(row)).not.toHaveTextContent(/€/);
    // "Hôm nay" does not wait for the list either; the month cards do.
    expect(screen.getByTestId("overview-today-on-site")).toBeTruthy();
    expect(screen.queryByTestId("overview-spend-by-type")).toBeNull();
  });

  it('says "Không tải được…" with "Thử lại" per refund row on an error', async () => {
    invoicesAnswer(async () => ({
      error: { error: "Internal Server Error", message: "boom" },
      response: { status: 500, statusText: "Internal Server Error" },
    }));
    await renderWithProviders(<OverviewTab />);

    expect(
      await screen.findByTestId("overview-company-refund-error"),
    ).toHaveTextContent(containing(i18n.t("common.loadError")));
    expect(screen.getByTestId("overview-bank-refund-error")).toBeTruthy();
    for (const row of [
      "overview-company-refund-row",
      "overview-bank-refund-row",
    ])
      expect(screen.getByTestId(row)).not.toHaveTextContent(/€/);

    const before = callsTo(
      mockGet,
      "/api/v1/projects/{project_id}/invoices",
    ).length;
    invoicesAnswer(async () => ({
      data: { invoices: [], total: 0 },
      response: { status: 200, statusText: "OK" },
    }));
    await fireEvent.press(
      screen.getByTestId("overview-company-refund-error-retry"),
    );
    await waitFor(() =>
      expect(
        callsTo(mockGet, "/api/v1/projects/{project_id}/invoices").length,
      ).toBeGreaterThan(before),
    );
    expect(
      await screen.findByTestId("overview-figure-pending"),
    ).toHaveTextContent(formatMoney(0));
  });
});
