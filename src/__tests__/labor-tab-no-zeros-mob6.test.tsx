import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import i18n, { DEFAULT_LOCALE } from "@/i18n";
import LaborTab from "../../app/(app)/(tabs)/labor";
import { formatMonthName } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import {
  TODAY,
  answerGet,
  containing,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * S3-MOB-6, J2-006 and J2-012 (po.md §7.1, §7.2): on "Chấm công", while the month's reads are in
 * flight (slow network, or paused offline) each KPI card shows a block, never "0" or "0,00 €" as
 * a fact, and the header shows a block instead of "0 thợ"; a failed read says so with "Thử lại";
 * "Chưa trả" waits for the payments too (owed − nothing read yet would overstate it); its caption
 * names the month ("Chưa trả · tháng 12").
 */
const mockPersona: Persona = persona("manager");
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

// The loading blocks are hidden from screen readers (the screen says it is loading once).
const HIDDEN = { includeHiddenElements: true };
const SUMMARY = "/api/v1/projects/{project_id}/labor-summary";
const WORKERS = "/api/v1/projects/{project_id}/workers";
const PAYMENTS = "/api/v1/projects/{project_id}/labor-payments-summary";
let hanging = new Set<string>();
let failing = new Set<string>();

beforeEach(() => {
  jest.clearAllMocks();
  hanging = new Set();
  failing = new Set();
  mockGet.mockImplementation((path: string, options?: unknown) => {
    if (hanging.has(path)) return new Promise(() => undefined);
    if (failing.has(path))
      return Promise.resolve({
        error: { error: "InternalError", message: "boom" },
        response: { status: 500, statusText: "Internal Server Error" },
      });
    return answerGet(() => mockPersona, {})(path, options as never);
  });
});
afterEach(async () => {
  await i18n.changeLanguage(DEFAULT_LOCALE);
});

async function openCalendar() {
  await renderWithProviders(<LaborTab />);
  await screen.findByTestId("labor-title");
  await fireEvent.press(screen.getByTestId("labor-tab-calendar"));
}

describe("Nhân công › Chấm công · no zero as a fact (J2-006)", () => {
  it("shows a block per figure and in the header while the reads are in flight", async () => {
    hanging = new Set([SUMMARY, WORKERS]);
    await openCalendar();
    expect(
      await screen.findByTestId("labor-kpi-days-loading", HIDDEN),
    ).toBeTruthy();
    expect(screen.getByTestId("labor-kpi-cost-loading", HIDDEN)).toBeTruthy();
    expect(screen.getByTestId("labor-kpi-unpaid-loading", HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId("labor-kpi-days")).toBeNull();
    expect(screen.queryByTestId("labor-kpi-cost")).toBeNull();
    expect(screen.queryByTestId("labor-kpi-unpaid")).toBeNull();
    expect(screen.getByTestId("labor-kpis")).not.toHaveTextContent(
      containing(formatMoney(0)),
    );
    expect(screen.getByTestId("labor-header-sub-loading", HIDDEN)).toBeTruthy();
    expect(
      screen.queryByText(i18n.t("labor.headerSub", { count: 0 })),
    ).toBeNull();
  });

  it("waits for the payments before Chưa trả (owed − nothing read would overstate it)", async () => {
    hanging = new Set([PAYMENTS]);
    await openCalendar();
    expect(
      await screen.findByTestId("labor-kpi-unpaid-loading", HIDDEN),
    ).toBeTruthy();
    expect(screen.queryByTestId("labor-kpi-unpaid")).toBeNull();
    expect(screen.getByTestId("labor-kpis")).not.toHaveTextContent(
      containing(formatMoney(330)),
    );
    // The workers are in: the header has its real line.
    expect(
      await screen.findByText(i18n.t("labor.headerSub", { count: 2 })),
    ).toBeTruthy();
  });

  it("says a failed read failed, with Thử lại, and reads again", async () => {
    failing = new Set([SUMMARY]);
    await openCalendar();
    expect(await screen.findByTestId("error-state")).toBeTruthy();
    expect(screen.getByText(i18n.t("common.loadError"))).toBeTruthy();
    expect(screen.queryByTestId("labor-kpis")).toBeNull();

    failing = new Set();
    await fireEvent.press(screen.getByText(i18n.t("common.retry")));
    await waitFor(() =>
      expect(screen.getByTestId("labor-kpi-unpaid")).toHaveTextContent(
        containing(formatMoney(230)),
      ),
    );
    expect(screen.queryByTestId("error-state")).toBeNull();
  });
});

describe("Nhân công › Chấm công · Chưa trả names its month (J2-012)", () => {
  it("reads Chưa trả · tháng N in Vietnamese", async () => {
    await i18n.changeLanguage("vi");
    await openCalendar();
    const month = TODAY.slice(0, 7);
    const label = await screen.findByTestId("labor-kpi-unpaid-label");
    expect(label).toHaveTextContent(
      `Chưa trả · tháng ${Number(month.slice(5))}`,
      {
        exact: true,
      },
    );
    expect(await screen.findByTestId("labor-kpi-unpaid")).toHaveTextContent(
      containing(formatMoney(230)),
    );
  });
});

describe("Nhân công › Chấm công · the month in French and English", () => {
  it.each(["fr", "en"])("names the month in %s", async (lng) => {
    await i18n.changeLanguage(lng);
    await openCalendar();
    const month = TODAY.slice(0, 7);
    expect(
      await screen.findByTestId("labor-kpi-unpaid-label"),
    ).toHaveTextContent(
      `${i18n.t("labor.kpi.unpaid")} · ${formatMonthName(month)}`,
      { exact: true },
    );
  });
});
