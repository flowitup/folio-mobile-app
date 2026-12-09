import { fireEvent, screen } from "@testing-library/react-native";

import type { Invoice } from "@/features/invoices/invoice-types";
import { buildSiteMoney } from "@/lib/dashboard/site-money";
import { formatMoney } from "@/lib/format/money";
import ExpensesTab from "../../app/(app)/(tabs)/expenses";
import {
  INVOICE_MATERIALS,
  MONTH,
  PROJECT_ID,
  answerGet,
  containing,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * Chi phí · the "Biểu đồ | Sổ chi" switch. For the roles that already see the site's totals
 * (`project:view_budget`) the page opens on the charts, with the purse figures on top (owner,
 * 09/12/2026); the ledger is untouched and every link to its rows still lands on it. A manager
 * and a worker keep the page they have today, without the switch.
 */
let mockPersona: Persona = persona("admin");
let mockParams: {
  id?: string;
  month?: string;
  type?: string;
  focus?: string;
} = {};
const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
  useNavigation: () => ({ dispatch: jest.fn() }),
}));
jest.mock("@react-native-community/datetimepicker", () => "DateTimePicker");
jest.mock("expo-print", () => ({ printToFileAsync: jest.fn() }));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => false),
  shareAsync: jest.fn(),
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
  mockParams = { id: PROJECT_ID };
  mockGet.mockImplementation(answerGet(() => mockPersona));
});

/** Vitry's purses (as `company-purse-card-spent-s3-mob-13`), with a 3 000 € cash advance. */
const VITRY_ANSWER = {
  funds_released_total: 106100,
  funds_released_company_total: 100000,
  funds_released_personal_total: 6100,
  company_spent_total: 87678.5,
  company_cash_advanced_total: 3000,
  personal_spent_total: 5184.6,
  company_name: "Công ty Mẫu",
};

/** The list answer of the fixtures, with other purse totals. */
function answerWithPurses(purses: Record<string, unknown>) {
  const fallback = answerGet(() => mockPersona);
  mockGet.mockImplementation(async (path: string, options?: never) => {
    const answer = await fallback(path, options);
    return path === "/api/v1/projects/{project_id}/invoices"
      ? ok({ ...(answer.data as object), ...purses })
      : answer;
  });
}

describe("Chi phí · Biểu đồ | Sổ chi · owner", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
  });

  it("opens on Biểu đồ, listed first in the switch; Sổ chi is one tap away, as it was", async () => {
    await renderWithProviders(<ExpensesTab />);
    expect(await screen.findByTestId("expense-charts")).toBeTruthy();

    expect(screen.getByTestId("expenses-view-charts")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(screen.getByTestId("expenses-view")).toHaveTextContent(
      "Biểu đồSổ chi",
    );
    expect(
      screen.queryByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeNull();

    await fireEvent.press(screen.getByTestId("expenses-view-ledger"));

    expect(screen.getByTestId("expenses-view-ledger")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(
      await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeTruthy();
    expect(screen.getByTestId("expenses-month")).toBeTruthy();
    expect(screen.getByTestId("expenses-purse-company")).toBeTruthy();
    expect(screen.getByTestId("invoices-create")).toBeTruthy();
    expect(screen.queryByTestId("expense-charts")).toBeNull();
  });

  it("shows the charts instead of the ledger, and keeps + Chi phí", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-charts");

    expect(screen.getByTestId("expenses-view-charts")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    // The fixture's month: 540 materials + 100 + 80 labour; the release is not spend.
    expect(screen.getByTestId("expense-chart-total")).toHaveTextContent(
      formatMoney(720),
    );
    expect(screen.getByTestId("expense-chart-caption")).toHaveTextContent(
      containing("3 khoản chi"),
    );
    expect(screen.getByTestId(`expense-chart-col-${MONTH}`)).toBeTruthy();
    expect(screen.getByTestId("invoices-create")).toBeTruthy();
    // The ledger's own pieces are away: its month stepper, purse cards and rows.
    expect(screen.queryByTestId("expenses-month")).toBeNull();
    expect(screen.queryByTestId("expenses-purse-company")).toBeNull();
    expect(
      screen.queryByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeNull();
  });

  it("Mở sổ on a tapped column returns to the ledger on that month, same count", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-charts");

    await fireEvent.press(screen.getByTestId(`expense-chart-col-${MONTH}`));
    expect(screen.getByTestId("expense-chart-tapped")).toHaveTextContent(
      containing("3 khoản chi"),
    );
    await fireEvent.press(screen.getByTestId("expense-chart-open-ledger"));

    expect(screen.getByTestId("expenses-view-ledger")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(
      await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeTruthy();
    expect(screen.getByTestId("expenses-filter-all")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(screen.queryByTestId("expense-charts")).toBeNull();
  });

  it("a type's line opens the ledger on that chip", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-charts");

    await fireEvent.press(screen.getByTestId("expense-chart-type-labor"));

    expect(screen.getByTestId("expenses-filter-labor")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(
      screen.queryByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeNull();
  });

  it("a link from the overview still lands on the ledger", async () => {
    mockParams = { id: PROJECT_ID, type: "labor", focus: "1" };
    await renderWithProviders(<ExpensesTab />);
    expect(await screen.findByTestId("expenses-filter-labor")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(screen.getByTestId("expenses-view-ledger")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(screen.queryByTestId("expense-charts")).toBeNull();
  });

  it("a link to a month of the ledger lands on Sổ chi on that month", async () => {
    mockParams = { id: PROJECT_ID, month: MONTH, focus: "2" };
    await renderWithProviders(<ExpensesTab />);
    expect(
      await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeTruthy();
    expect(screen.getByTestId("expenses-view-ledger")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(screen.getByTestId("expenses-filter-all")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(screen.queryByTestId("expense-chart-balance")).toBeNull();
  });
});

describe("Chi phí · Biểu đồ · the purse block on top", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
    answerWithPurses(VITRY_ANSWER);
  });

  it("prints money in, spent with the cash advanced, and what is left, per purse", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-chart-balance");

    // Company: 100 000 in; 87 678,50 paid + 3 000 cash handed out = 90 678,50; 9 321,50 left.
    expect(
      screen.getByTestId("expense-chart-balance-company"),
    ).toHaveTextContent(containing("Quỹ công ty · Công ty Mẫu"));
    expect(
      screen.getByTestId("expense-chart-balance-company-left"),
    ).toHaveTextContent(formatMoney(9321.5));
    expect(
      screen.getByTestId("expense-chart-balance-company-status"),
    ).toHaveTextContent("còn lại");
    expect(
      screen.getByTestId("expense-chart-balance-company-released"),
    ).toHaveTextContent(`Tiền đã về quỹ${formatMoney(100000)}`);
    expect(
      screen.getByTestId("expense-chart-balance-company-spent"),
    ).toHaveTextContent(`Đã chi${formatMoney(90678.5)}`);
    expect(
      screen.getByTestId("expense-chart-balance-company-cash"),
    ).toHaveTextContent(`gồm tiền mặt ứng trước${formatMoney(3000)}`);
    // Personal: 6 100 in, 5 184,60 spent, 915,40 left; no cash line.
    expect(
      screen.getByTestId("expense-chart-balance-personal-left"),
    ).toHaveTextContent(formatMoney(915.4));
    expect(
      screen.getByTestId("expense-chart-balance-personal-released"),
    ).toHaveTextContent(`Tiền đã về quỹ${formatMoney(6100)}`);
    expect(
      screen.getByTestId("expense-chart-balance-personal-spent"),
    ).toHaveTextContent(`Đã chi${formatMoney(5184.6)}`);
    expect(
      screen.queryByTestId("expense-chart-balance-personal-cash"),
    ).toBeNull();
    // The block is the first card, above "Chi theo tháng".
    const cards = screen.getByTestId("expense-charts").children;
    expect((cards[0] as { props: { testID?: string } }).props.testID).toBe(
      "expense-chart-balance",
    );
  });

  it("shows the very figures of the two purse cards of Sổ chi", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-chart-balance");
    const textOf = (testID: string) => {
      const node = screen.getByTestId(testID);
      const flat = (children: unknown): string =>
        Array.isArray(children)
          ? children.map(flat).join("")
          : typeof children === "string"
            ? children
            : children && typeof children === "object" && "props" in children
              ? flat(
                  (children as { props: { children?: unknown } }).props
                    .children,
                )
              : "";
      return flat(node.props.children);
    };
    const block = {
      companyLeft: textOf("expense-chart-balance-company-left"),
      personalLeft: textOf("expense-chart-balance-personal-left"),
    };

    await fireEvent.press(screen.getByTestId("expenses-view-ledger"));

    expect(textOf("expenses-purse-company-figure")).toBe(block.companyLeft);
    expect(textOf("expenses-purse-personal-figure")).toBe(block.personalLeft);
    expect(screen.getByTestId("expenses-purse-company-line")).toHaveTextContent(
      `Tiền đã về quỹ ${formatMoney(100000)} · Đã chi ${formatMoney(90678.5)}`,
    );
    expect(
      screen.getByTestId("expenses-purse-company-cash-advance"),
    ).toHaveTextContent(containing(formatMoney(3000)));
    expect(
      screen.getByTestId("expenses-purse-personal-line"),
    ).toHaveTextContent(
      `Tiền đã về quỹ ${formatMoney(6100)} · Đã chi ${formatMoney(5184.6)}`,
    );
  });

  it("keeps the two refund figures apart: the block adds no refund sum", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-chart-balance");
    expect(screen.getByTestId("expense-chart-refund-company")).toBeTruthy();
    expect(screen.getByTestId("expense-chart-refund-bank")).toBeTruthy();
    expect(screen.getByTestId("expense-chart-balance")).not.toHaveTextContent(
      /hoàn/i,
    );
  });

  it("says a purse with spend and no money in is not funded, as the card does", async () => {
    answerWithPurses({});
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-chart-balance");
    // The fixtures' own totals: nothing released to the personal purse, 540 spent from it.
    expect(
      screen.getByTestId("expense-chart-balance-personal-left"),
    ).toHaveTextContent(formatMoney(540));
    expect(
      screen.getByTestId("expense-chart-balance-personal-status"),
    ).toHaveTextContent("đã chi · chưa được cấp vốn");
    // The two labour rows sit in no purse: the ledger's own note.
    expect(
      screen.getByTestId("expense-chart-balance-no-purse"),
    ).toHaveTextContent(containing(formatMoney(180)));
  });
});

describe("Chi phí · Biểu đồ · Số liệu công trình and the period (owner, 09/12/2026)", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
  });

  it("prints the home's three figures under the purses: same rules, same answer", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-chart-site");
    // The fixtures' site: a bank credit of 60 000, 20 000 released, wages owed 230.
    const list = (await answerGet(() => mockPersona)(
      "/api/v1/projects/{project_id}/invoices",
      { params: { path: { project_id: PROJECT_ID }, query: {} } } as never,
    )) as { data: { invoices: Invoice[]; funds_released_total: number } };
    const money = buildSiteMoney(list.data, list.data.invoices, 60000);
    expect(money.budget.left).toBe(60000 - money.spentTotal);
    expect(
      screen.getByTestId("expense-chart-site-remaining-amount"),
    ).toHaveTextContent(formatMoney(money.budget.left));
    expect(
      screen.getByTestId("expense-chart-site-bank-amount"),
    ).toHaveTextContent(formatMoney(40000));
    expect(
      screen.getByTestId("expense-chart-site-labor-amount"),
    ).toHaveTextContent(formatMoney(230));
    // "Chưa giải ngân" keeps its (i), as on the home.
    expect(screen.getByTestId("bank-remaining-explainer")).toBeTruthy();
  });

  it("opens on every month since the first entry; a year chip draws twelve months and back", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expense-charts");
    const year = MONTH.slice(0, 4);
    expect(
      screen.getByTestId("expense-chart-period-all").props.accessibilityState,
    ).toEqual({ selected: true });
    expect(screen.queryByTestId(`expense-chart-col-${year}-01`)).toBeNull();
    expect(screen.getByTestId("expense-chart-total")).toHaveTextContent(
      formatMoney(720),
    );

    await fireEvent.press(screen.getByTestId(`expense-chart-period-${year}`));
    for (let n = 1; n <= 12; n += 1)
      expect(
        screen.getByTestId(
          `expense-chart-col-${year}-${String(n).padStart(2, "0")}`,
        ),
      ).toBeTruthy();
    expect(screen.getByTestId("expense-chart-caption")).toHaveTextContent(
      containing(`Năm ${year}`),
    );
    // The fixtures' site lies inside one year: the year's sum is the site's.
    expect(screen.getByTestId("expense-chart-total")).toHaveTextContent(
      formatMoney(720),
    );
    // The purses on top and the site's figures do not follow the period.
    expect(screen.getByTestId("expense-chart-balance")).toBeTruthy();
    expect(screen.getByTestId("expense-chart-site")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("expense-chart-period-all"));
    expect(screen.queryByTestId(`expense-chart-col-${year}-01`)).toBeNull();
  });
});

describe("Chi phí · Biểu đồ | Sổ chi · other roles", () => {
  it("a manager gets no site figures and no period chips", async () => {
    mockPersona = persona("manager");
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId("expenses-total");
    expect(screen.queryByTestId("expense-chart-site")).toBeNull();
    expect(screen.queryByTestId("expense-chart-period")).toBeNull();
  });

  it("a manager keeps today's page: no switch, no charts", async () => {
    mockPersona = persona("manager");
    await renderWithProviders(<ExpensesTab />);
    expect(
      await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeTruthy();
    expect(screen.queryByTestId("expenses-view")).toBeNull();
    expect(screen.queryByTestId("expenses-view-charts")).toBeNull();
    expect(screen.queryByTestId("expense-charts")).toBeNull();
    expect(screen.queryByTestId("expense-chart-balance")).toBeNull();
    expect(screen.getByTestId("expenses-month")).toBeTruthy();
  });

  it("a worker keeps the salary view: no switch", async () => {
    mockPersona = persona("member");
    await renderWithProviders(<ExpensesTab />);
    expect(await screen.findByTestId("worker-salary-title")).toBeTruthy();
    expect(screen.queryByTestId("expenses-view")).toBeNull();
  });
});
