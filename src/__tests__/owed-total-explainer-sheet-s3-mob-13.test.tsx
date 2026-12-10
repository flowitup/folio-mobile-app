import { fireEvent, screen, within } from "@testing-library/react-native";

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

describe("(i) Lương chưa trả: the sheet (S3-MOB-13)", () => {
  it("opens a sheet whose months add up to the line's own string", async () => {
    await renderWithProviders(<ProjectSalariesSection />);
    await fireEvent.press(await screen.findByTestId("owed-total-explainer"));
    const sheet = screen.getByTestId("explainer-sheet");
    expect(within(sheet).getByTestId("explainer-subline")).toHaveTextContent(
      "Lương chưa trả · Folio QA Project · 08/12/2026",
    );
    expect(
      within(sheet).getByTestId("explainer-part-month-2026-11-amount"),
    ).toHaveTextContent(formatMoney(1260));
    expect(
      within(sheet).getByTestId("explainer-part-month-2026-12"),
    ).toHaveTextContent(/đến 08\/12\/2026/);
    expect(
      within(sheet).getByTestId("explainer-result-amount"),
    ).toHaveTextContent(formatMoney(1350));
    expect(
      within(sheet).getByTestId("explainer-equation").props.accessibilityLabel,
    ).toBe(
      `Đọc là: còn nợ tháng 11/2026 ${formatMoney(1260)} cộng còn nợ tháng 12/2026 ${formatMoney(90)}, bằng ${formatMoney(1350)}. Mỗi thợ, mỗi tháng tính riêng.`,
    );
    expect(
      within(sheet).getByTestId("explainer-wages-not-in-sum").props
        .accessibilityLabel,
    ).toBe(
      `Không có trong phép cộng: 10/2026 trả dư ${formatMoney(500)}: tiền trả dư của một tháng không trừ vào nợ của tháng khác, nên không làm số này nhỏ đi.`,
    );
    // "Xem các lần trả lương" opens today's list, Nhân công › Thanh toán.
    await fireEvent.press(within(sheet).getByTestId("explainer-wages-see-payments"));
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: "/(app)/(tabs)/labor",
        params: expect.objectContaining({ segment: "payments" }),
      }),
    );
  });
});
