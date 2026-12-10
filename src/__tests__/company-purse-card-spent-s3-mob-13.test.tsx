import { fireEvent, screen } from "@testing-library/react-native";

import i18n from "@/i18n";
import { HeroSpentExplainer } from "@/features/explainer/hero-spent-explainer";
import { companyPurseCardSpent } from "@/features/explainer/site-spent-explainer";
import { formatMoney } from "@/lib/format/money";
import ExpensesTab from "../../app/(app)/(tabs)/expenses";
import {
  INVOICES,
  answerGet,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * S3-MOB-13 (TL 00:16Z, PO W4-12): the hero sheet's cash sentence and the "Quỹ công ty" purse
 * card of the Chi phí tab print the same "Đã chi" to the cent, from one function
 * (`companyPurseCardSpent`), on the same list answer.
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
  useLocalSearchParams: () => ({ id: "p1" }),
  useFocusEffect: () => undefined,
  useNavigation: () => ({ dispatch: jest.fn() }),
}));
jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: () => undefined,
}));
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
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    PUT: jest.fn(),
    PATCH: jest.fn(),
    DELETE: jest.fn(),
  },
}));

/** Vitry's purses, served with the QA rows: the card's sum and the sheet read the same answer. */
const ANSWER = {
  invoices: INVOICES,
  total: INVOICES.length,
  funds_released_total: 93061.68,
  funds_released_company_total: 93061.68,
  funds_released_personal_total: 0,
  company_spent_total: 87678.5,
  company_cash_advanced_total: 900,
  personal_spent_total: 5184.6,
  spent_by_purse_and_type: {
    company: { total: "87678.50", count: 83 },
    personal: { total: "5184.60", count: 4 },
    unassigned: { total: "1861.20", count: 6 },
  },
};

beforeEach(async () => {
  await i18n.changeLanguage("vi");
  mockPersona = persona("admin");
  const fallback = answerGet(() => mockPersona);
  mockGet.mockImplementation(async (path: string, options?: never) =>
    path === "/api/v1/projects/{project_id}/invoices"
      ? ok(ANSWER)
      : fallback(path, options),
  );
});

/** "… Đã chi 88 578,50 €" → "88 578,50 €": the amount after the last "Đã chi". */
function amountAfterSpent(text: string): string {
  const match = text.match(/Đã chi\s+(−?[\d\s  .,]+€)/g);
  const last = match?.[match.length - 1] ?? "";
  return last.replace(/^Đã chi\s+/, "");
}

describe("“Quỹ công ty”: the card and the hero sheet print one “Đã chi” (S3-MOB-13)", () => {
  it("one function makes it: company-paid expenses plus the cash handed out", () => {
    expect(companyPurseCardSpent(ANSWER)).toBe(88578.5);
    expect(companyPurseCardSpent({ company_spent_total: 10 })).toBe(10);
    // An older server: the card falls back on its own rows, the sheet says nothing.
    expect(companyPurseCardSpent({ company_cash_advanced_total: 900 })).toBe(
      null,
    );
    expect(
      companyPurseCardSpent({ company_cash_advanced_total: 900 }, 540),
    ).toBe(1440);
  });

  it("the Chi phí card's line and the sheet's cash sentence quote the same string", async () => {
    await renderWithProviders(<ExpensesTab />);
    // The page opens on "Biểu đồ" (owner, 09/12/2026); the card is on "Sổ chi".
    await fireEvent.press(await screen.findByTestId("expenses-view-ledger"));
    const cardLine = await screen.findByTestId("expenses-purse-company-line");
    const fromCard = amountAfterSpent(String(cardLine.props.children));
    expect(fromCard).toBe(formatMoney(88578.5));

    await renderWithProviders(
      <HeroSpentExplainer
        mode="remaining"
        budget={185000}
        spent={94724.3}
        left={90275.7}
        color="#fff"
        answer={ANSWER}
        siteName="Nhà 5 – Vitry"
        laborUnpaid={13750}
        onRetry={() => {}}
        onOpenExpenses={() => {}}
      />,
    );
    await fireEvent.press(screen.getByTestId("hero-remaining-explainer"));
    const cash = screen.getByTestId("explainer-site-cash");
    const sentence = String(cash.props.children);
    expect(sentence).toContain(`ghi Đã chi ${fromCard} vì có thêm`);
  });
});
