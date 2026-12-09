import { fireEvent, screen } from "@testing-library/react-native";

import { formatMoney } from "@/lib/format/money";
import ExpensesTab from "../../app/(app)/(tabs)/expenses";
import {
  INVOICE_MATERIALS,
  MONTH,
  PROJECT_ID,
  answerGet,
  containing,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * Chi phí · the "Sổ chi | Biểu đồ" switch. The ledger stays the default and is untouched; the
 * charts are for the roles that already see the site's totals (`project:view_budget`), so a
 * manager and a worker keep the page they have today, without the switch.
 */
let mockPersona: Persona = persona("admin");
let mockParams: { id?: string; type?: string; focus?: string } = {};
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

describe("Chi phí · Sổ chi | Biểu đồ · owner", () => {
  beforeEach(() => {
    mockPersona = persona("admin");
  });

  it("opens on Sổ chi, the ledger as it was, with the switch above it", async () => {
    await renderWithProviders(<ExpensesTab />);
    expect(
      await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeTruthy();

    expect(screen.getByTestId("expenses-view-ledger")).toHaveProp(
      "accessibilityState",
      { selected: true },
    );
    expect(screen.getByTestId("expenses-view-ledger")).toHaveTextContent(
      "Sổ chi",
    );
    expect(screen.getByTestId("expenses-view-charts")).toHaveTextContent(
      "Biểu đồ",
    );
    expect(screen.getByTestId("expenses-month")).toBeTruthy();
    expect(screen.getByTestId("expenses-purse-company")).toBeTruthy();
    expect(screen.getByTestId("invoices-create")).toBeTruthy();
    expect(screen.queryByTestId("expense-charts")).toBeNull();
  });

  it("shows the charts instead of the ledger, and keeps + Chi phí", async () => {
    await renderWithProviders(<ExpensesTab />);
    await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`);

    await fireEvent.press(screen.getByTestId("expenses-view-charts"));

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
    await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`);
    await fireEvent.press(screen.getByTestId("expenses-view-charts"));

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
    await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`);
    await fireEvent.press(screen.getByTestId("expenses-view-charts"));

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
  });
});

describe("Chi phí · Sổ chi | Biểu đồ · other roles", () => {
  it("a manager keeps today's page: no switch, no charts", async () => {
    mockPersona = persona("manager");
    await renderWithProviders(<ExpensesTab />);
    expect(
      await screen.findByTestId(`invoice-row-${INVOICE_MATERIALS.id}`),
    ).toBeTruthy();
    expect(screen.queryByTestId("expenses-view")).toBeNull();
    expect(screen.queryByTestId("expenses-view-charts")).toBeNull();
    expect(screen.queryByTestId("expense-charts")).toBeNull();
    expect(screen.getByTestId("expenses-month")).toBeTruthy();
  });

  it("a worker keeps the salary view: no switch", async () => {
    mockPersona = persona("member");
    await renderWithProviders(<ExpensesTab />);
    expect(await screen.findByTestId("worker-salary-title")).toBeTruthy();
    expect(screen.queryByTestId("expenses-view")).toBeNull();
  });
});
