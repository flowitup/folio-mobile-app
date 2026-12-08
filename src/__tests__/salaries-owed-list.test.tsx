import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import ProjectSalariesSection from "../../app/(app)/(tabs)/projects/[id]/salaries";
import i18n from "@/i18n";
import { formatMoney } from "@/lib/format/money";
import {
  MONTH,
  WORKERS,
  WORKER_MINH,
  WORKER_TUAN,
  answerGet,
  callsTo,
  containing,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * C4 (po.md §4): "Lương" opens on who is still owed. The figures are the server's
 * (`labor-owed-workers`, S3-BE-1); the list sorts them, totals them with the server's
 * `total_owed`, and opens a worker's months (today's screen) on a tap.
 */
let mockCurrent: Persona = persona("manager");
let mockParams: { id: string; worker?: string } = { id: "p1" };

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    navigate: jest.fn(),
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
}));

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockCurrent.user }),
}));

const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    DELETE: jest.fn(),
  },
}));

const OWED_PATH = "/api/v1/projects/{project_id}/labor-owed-workers";
const PAYMENT_METHODS_PATH = "/api/v1/companies/{company_id}/payment-methods";

const WORKER_AN_INACTIVE = {
  ...WORKER_TUAN,
  id: "w-an",
  name: "An Settled",
  is_active: false,
  user_id: null,
};

// Unsorted on purpose; Tuan's two owed months, Minh's one (his overpaid month never counts).
const OWED = {
  as_of: "2026-12-08",
  total_owed: "1350.00",
  workers: [
    {
      worker_id: WORKER_TUAN.id,
      name: WORKER_TUAN.name,
      is_active: true,
      owed: "150.00",
      overpaid: "0.00",
      unassigned_paid: "0.00",
      months: [
        { month: "2026-12", earned: "90.00", paid: "0.00", remaining: "90.00" },
        { month: "2026-11", earned: "60.00", paid: "0.00", remaining: "60.00" },
      ],
    },
    {
      worker_id: WORKER_MINH.id,
      name: WORKER_MINH.name,
      is_active: true,
      owed: "1200.00",
      overpaid: "500.00",
      unassigned_paid: "0.00",
      months: [
        {
          month: "2026-11",
          earned: "1200.00",
          paid: "0.00",
          remaining: "1200.00",
        },
        {
          month: "2026-10",
          earned: "3390.00",
          paid: "3890.00",
          remaining: "-500.00",
        },
      ],
    },
  ],
};

function answer(
  owed: () => Promise<unknown> = async () => ok(OWED),
  methods: unknown[] = [],
) {
  const base = answerGet(() => mockCurrent, {
    workers: [...WORKERS, WORKER_AN_INACTIVE],
  });
  return async (path: string, options?: never) => {
    if (path === OWED_PATH) return owed();
    if (path === PAYMENT_METHODS_PATH) return ok({ items: methods });
    return base(path, options);
  };
}

beforeEach(() => {
  mockCurrent = persona("manager");
  mockParams = { id: "p1" };
  mockPush.mockReset();
  mockGet.mockReset();
  mockGet.mockImplementation(answer());
});

afterAll(() => i18n.changeLanguage("vi"));

describe("Lương opens on who is still owed (C4)", () => {
  it("lists the owed workers largest first, under the server's total", async () => {
    await renderWithProviders(<ProjectSalariesSection />);

    const total = await screen.findByTestId("owed-total");
    expect(total).toHaveTextContent(
      containing(`Còn phải trả · ${formatMoney(1350)} · 2 thợ`),
    );
    const rows = screen.getAllByTestId(/^owed-row-/);
    expect(rows.map((row) => row.props.testID)).toEqual([
      `owed-row-${WORKER_MINH.id}`,
      `owed-row-${WORKER_TUAN.id}`,
    ]);
    // One month owed: its name; several: how many. Minh's overpaid October is not counted.
    expect(rows[0]).toHaveTextContent(containing(formatMoney(1200)));
    expect(rows[0]).toHaveTextContent(containing("Tháng 11"));
    expect(rows[1]).toHaveTextContent(containing(formatMoney(150)));
    expect(rows[1]).toHaveTextContent(containing("2 tháng chưa trả"));
    // The months screen is not drawn underneath.
    expect(screen.queryByTestId("salaries-outstanding")).toBeNull();
  });

  it("orders equal amounts by name and leaves nobody at 0 in the owed rows", async () => {
    mockGet.mockImplementation(
      answer(async () =>
        ok({
          ...OWED,
          total_owed: "300.00",
          workers: [
            { ...OWED.workers[0], name: "Tuan Worker", owed: "150.00" },
            { ...OWED.workers[1], name: "Minh Worker", owed: "150.00" },
            {
              ...OWED.workers[1],
              worker_id: "w-zero",
              name: "Zero",
              owed: "0.00",
            },
          ],
        }),
      ),
    );
    await renderWithProviders(<ProjectSalariesSection />);

    await screen.findByTestId("owed-total");
    expect(
      screen.getAllByTestId(/^owed-row-/).map((row) => row.props.testID),
    ).toEqual([`owed-row-${WORKER_MINH.id}`, `owed-row-${WORKER_TUAN.id}`]);
  });

  it("keeps every other worker reachable under one collapsed 'Đã trả đủ' row", async () => {
    await renderWithProviders(<ProjectSalariesSection />);

    const toggle = await screen.findByTestId("owed-settled-toggle");
    expect(toggle).toHaveTextContent(containing("Đã trả đủ · 1 thợ"));
    expect(toggle.props.accessibilityState).toMatchObject({ expanded: false });
    expect(
      screen.queryByTestId(`owed-settled-${WORKER_AN_INACTIVE.id}`),
    ).toBeNull();

    await fireEvent.press(toggle);
    const settled = screen.getByTestId(`owed-settled-${WORKER_AN_INACTIVE.id}`);
    // Inactive, named as today's picker names them.
    expect(settled).toHaveTextContent(containing("An Settled (ngừng)"));
    await fireEvent.press(settled);
    expect(mockPush).toHaveBeenCalledWith(
      `/projects/p1/salaries?worker=${WORKER_AN_INACTIVE.id}`,
    );
  });

  it("opens a worker's months on a tap, on the same route with the worker", async () => {
    await renderWithProviders(<ProjectSalariesSection />);

    await fireEvent.press(
      await screen.findByTestId(`owed-row-${WORKER_TUAN.id}`),
    );
    expect(mockPush).toHaveBeenCalledWith(
      `/projects/p1/salaries?worker=${WORKER_TUAN.id}`,
    );
  });

  it("shows skeleton rows while loading, never 0,00 €", async () => {
    let release: (value: unknown) => void = () => undefined;
    mockGet.mockImplementation(
      answer(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      ),
    );
    await renderWithProviders(<ProjectSalariesSection />);

    expect(await screen.findByTestId("owed-loading")).toBeTruthy();
    expect(screen.queryByText(containing(formatMoney(0)))).toBeNull();
    expect(screen.queryByTestId("owed-total")).toBeNull();

    release(ok(OWED));
    expect(await screen.findByTestId("owed-total")).toBeTruthy();
  });

  it("says the list could not load, with 'Thử lại' that asks again", async () => {
    let fail = true;
    mockGet.mockImplementation(
      answer(async () =>
        fail
          ? {
              error: { error: "boom" },
              response: { status: 500, statusText: "Server Error" },
            }
          : ok(OWED),
      ),
    );
    await renderWithProviders(<ProjectSalariesSection />);

    expect(
      await screen.findByText(i18n.t("owedWorkers.loadError")),
    ).toBeTruthy();
    expect(screen.queryByTestId("owed-total")).toBeNull();
    fail = false;
    await fireEvent.press(screen.getByText(i18n.t("common.retry")));
    expect(await screen.findByTestId("owed-total")).toBeTruthy();
  });

  it("treats an answer without the figures as an error, never as 'nobody is owed'", async () => {
    mockGet.mockImplementation(answer(async () => ok({ as_of: "2026-12-08" })));
    await renderWithProviders(<ProjectSalariesSection />);

    expect(
      await screen.findByText(i18n.t("owedWorkers.loadError")),
    ).toBeTruthy();
    expect(screen.queryByText(i18n.t("owedWorkers.empty"))).toBeNull();
  });

  it("says nobody is owed, and still offers everyone under 'Đã trả đủ'", async () => {
    mockGet.mockImplementation(
      answer(async () => ok({ ...OWED, total_owed: "0.00", workers: [] })),
    );
    await renderWithProviders(<ProjectSalariesSection />);

    expect(await screen.findByText(i18n.t("owedWorkers.empty"))).toBeTruthy();
    expect(screen.queryByTestId("owed-total")).toBeNull();
    expect(screen.getByTestId("owed-settled-toggle")).toHaveTextContent(
      containing("Đã trả đủ · 3 thợ"),
    );
  });

  it("speaks French with real plurals", async () => {
    await i18n.changeLanguage("fr");
    await renderWithProviders(<ProjectSalariesSection />);

    expect(await screen.findByTestId("owed-total")).toHaveTextContent(
      containing(`Reste à payer · ${formatMoney(1350)} · 2 ouvriers`),
    );
    expect(screen.getByTestId(`owed-row-${WORKER_TUAN.id}`)).toHaveTextContent(
      containing("2 mois non payés"),
    );
    expect(screen.getByTestId("owed-settled-toggle")).toHaveTextContent(
      containing("Payé en totalité · 1 ouvrier"),
    );
    await i18n.changeLanguage("vi");
  });
});

describe("Who still opens on the months", () => {
  it("a worker's own route (?worker=) opens on their months, without the list", async () => {
    mockParams = { id: "p1", worker: WORKER_MINH.id };
    await renderWithProviders(<ProjectSalariesSection />);

    await waitFor(() =>
      expect(screen.getByTestId("salaries-outstanding")).toBeTruthy(),
    );
    expect(screen.getByTestId("salaries-worker")).toHaveTextContent(
      containing(WORKER_MINH.name),
    );
    expect(screen.queryByTestId("owed-list")).toBeNull();
    expect(callsTo(mockGet, OWED_PATH)).toHaveLength(0);
  });

  it("a member without the full labor view gets today's screen, not the list", async () => {
    mockCurrent = persona("member");
    await renderWithProviders(<ProjectSalariesSection />);

    await waitFor(() =>
      expect(screen.queryByTestId("salaries-owed-screen")).toBeNull(),
    );
    expect(callsTo(mockGet, OWED_PATH)).toHaveLength(0);
  });

  it("worker mode (the Lương tab) opens on the months, as before", async () => {
    // Worker mode is an account linked to a worker row: the member, linked to Minh.
    mockCurrent = persona("member");
    await renderWithProviders(<ProjectSalariesSection projectId="p1" />);

    await waitFor(() =>
      expect(screen.getByTestId("salaries-outstanding")).toBeTruthy(),
    );
    expect(callsTo(mockGet, OWED_PATH)).toHaveLength(0);
    // Their own months, with no worker picker (B8).
    expect(screen.queryByTestId("salaries-worker")).toBeNull();
  });
});

describe("Default wage method (po.md §2.2)", () => {
  const TRANSFER = {
    id: "pm-transfer",
    label: "Chuyển khoản",
    is_active: true,
  };

  it("opens the pay sheet with the company's default selected", async () => {
    mockParams = { id: "p1", worker: WORKER_MINH.id };
    mockGet.mockImplementation(
      answer(undefined, [
        { id: "pm-cash", label: "Tiền mặt", is_active: true },
        { ...TRANSFER, is_default: true },
      ]),
    );
    await renderWithProviders(<ProjectSalariesSection />);

    await fireEvent.press(await screen.findByTestId(`salary-pay-${MONTH}`));
    await waitFor(() =>
      expect(screen.getByTestId("salary-method")).toHaveTextContent(
        containing("Chuyển khoản"),
      ),
    );
  });

  it("leaves the field empty, as today, when no default is set", async () => {
    mockParams = { id: "p1", worker: WORKER_MINH.id };
    mockGet.mockImplementation(answer(undefined, [TRANSFER]));
    await renderWithProviders(<ProjectSalariesSection />);

    await fireEvent.press(await screen.findByTestId(`salary-pay-${MONTH}`));
    await waitFor(() =>
      expect(screen.getByTestId("salary-method")).toHaveTextContent(
        containing(i18n.t("salaries.noPaymentMethod")),
      ),
    );
  });

  it("ignores an archived default", async () => {
    mockParams = { id: "p1", worker: WORKER_MINH.id };
    mockGet.mockImplementation(
      answer(undefined, [{ ...TRANSFER, is_active: false, is_default: true }]),
    );
    await renderWithProviders(<ProjectSalariesSection />);

    await fireEvent.press(await screen.findByTestId(`salary-pay-${MONTH}`));
    await waitFor(() =>
      expect(screen.getByTestId("salary-method")).toHaveTextContent(
        containing(i18n.t("salaries.noPaymentMethod")),
      ),
    );
  });
});

describe("Lương in list mode reads only what the list shows (PO wave 4, question 6)", () => {
  it("asks nothing of the months view until a worker is opened", async () => {
    await renderWithProviders(<ProjectSalariesSection />);
    await screen.findByTestId("owed-total");

    expect(
      callsTo(mockGet, "/api/v1/projects/{project_id}/labor-monthly-summary"),
    ).toHaveLength(0);
    expect(
      callsTo(mockGet, "/api/v1/projects/{project_id}/invoices"),
    ).toHaveLength(0);
    expect(callsTo(mockGet, PAYMENT_METHODS_PATH)).toHaveLength(0);
  });

  it("the months view still reads them", async () => {
    mockParams = { id: "p1", worker: WORKER_MINH.id };
    await renderWithProviders(<ProjectSalariesSection />);

    await waitFor(() =>
      expect(
        callsTo(mockGet, "/api/v1/projects/{project_id}/labor-monthly-summary")
          .length,
      ).toBeGreaterThan(0),
    );
    await waitFor(() =>
      expect(
        callsTo(mockGet, "/api/v1/projects/{project_id}/invoices").length,
      ).toBeGreaterThan(0),
    );
    expect(callsTo(mockGet, OWED_PATH)).toHaveLength(0);
  });
});
