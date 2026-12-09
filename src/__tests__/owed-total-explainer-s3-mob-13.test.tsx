import { fireEvent, screen, within } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

import ProjectSalariesSection from "../../app/(app)/(tabs)/projects/[id]/salaries";
import i18n from "@/i18n";
import { formatMoney } from "@/lib/format/money";
import { OWED, owedAnswer } from "./helpers/owed-explainer-fixtures";
import { persona, renderWithProviders } from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * S3-MOB-13 (po.md §11.4 row 7): the (i) of "Lương chưa trả" stands at the end of the Lương
 * list's total line "Còn phải trả · … · … thợ", as its own 44 pt / 48 dp target, named
 * "Số này tính thế nào: Lương chưa trả". Its sheet adds the months still owed from the same
 * answer (`by_month`) and ends on the line's own string. No total line, no (i).
 */
let mockCurrent: Persona = persona("manager");
const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    navigate: mockNavigate,
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => ({ id: "p1" }),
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

beforeEach(() => {
  mockCurrent = persona("manager");
  mockNavigate.mockReset();
  mockGet.mockReset();
  mockGet.mockImplementation(owedAnswer(() => mockCurrent, OWED));
});
afterAll(() => i18n.changeLanguage("vi"));

describe("(i) Lương chưa trả on the Lương list (S3-MOB-13)", () => {
  it("stands at the end of the total line, its own named target of the touch minimum", async () => {
    await renderWithProviders(<ProjectSalariesSection />);
    await screen.findByTestId("owed-total");
    const trigger = screen.getByTestId("owed-total-explainer");
    expect(trigger.props.accessibilityLabel).toBe(
      "Số này tính thế nào: Lương chưa trả",
    );
    expect(trigger.props.accessibilityRole).toBe("button");
    const style = StyleSheet.flatten(trigger.props.style);
    const min = Platform.OS === "ios" ? 44 : 48;
    expect(style.width).toBe(min);
    expect(style.height).toBe(min);
    // The total line keeps its words and its figure; the (i) is not inside a worker row.
    expect(screen.getByTestId("owed-total")).toHaveTextContent(
      `Còn phải trả · ${formatMoney(1350)} · 2 thợ`,
    );
    for (const row of screen.getAllByTestId(/^owed-row-/))
      expect(within(row).queryByTestId("owed-total-explainer")).toBeNull();
  });

  it("shows the error state, never a figure, when the answer has no month table", async () => {
    const { by_month: _drop, ...older } = OWED;
    mockGet.mockImplementation(owedAnswer(() => mockCurrent, older));
    await renderWithProviders(<ProjectSalariesSection />);
    await fireEvent.press(await screen.findByTestId("owed-total-explainer"));
    const sheet = screen.getByTestId("explainer-sheet");
    expect(within(sheet).queryByTestId("explainer-equation")).toBeNull();
    expect(within(sheet).queryByText(formatMoney(1350))).toBeNull();
    expect(within(sheet).getByText("Thử lại")).toBeTruthy();
  });

  it("has no (i) when the total line is absent (nobody owed)", async () => {
    mockGet.mockImplementation(
      owedAnswer(() => mockCurrent, {
        ...OWED,
        total_owed: "0.00",
        workers: [],
        by_month: [],
      }),
    );
    await renderWithProviders(<ProjectSalariesSection />);
    await screen.findByTestId("owed-empty");
    expect(screen.queryByTestId("owed-total")).toBeNull();
    expect(screen.queryByTestId("owed-total-explainer")).toBeNull();
  });
});
