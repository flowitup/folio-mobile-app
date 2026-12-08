import { fireEvent, screen, within } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

import ProjectSalariesSection from "../../app/(app)/(tabs)/projects/[id]/salaries";
import i18n from "@/i18n";
import { formatMoney } from "@/lib/format/money";
import {
  WORKERS,
  WORKER_MINH,
  WORKER_TUAN,
  answerGet,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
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

const OWED_PATH = "/api/v1/projects/{project_id}/labor-owed-workers";
const worker = (id: string, name: string, owed: string) => ({
  worker_id: id,
  name,
  is_active: true,
  owed,
  overpaid: "0.00",
  unassigned_paid: "0.00",
  months: [{ month: "2026-11", earned: owed, paid: "0.00", remaining: owed }],
});
const OWED = {
  as_of: "2026-12-08",
  total_owed: "1350.00",
  workers: [
    worker(WORKER_MINH.id, WORKER_MINH.name, "1200.00"),
    worker(WORKER_TUAN.id, WORKER_TUAN.name, "150.00"),
  ],
  by_month: [
    {
      month: "2026-10",
      earned: "3390.00",
      paid: "3890.00",
      owed: "0.00",
      overpaid: "500.00",
    },
    {
      month: "2026-11",
      earned: "1260.00",
      paid: "0.00",
      owed: "1260.00",
      overpaid: "0.00",
    },
    {
      month: "2026-12",
      earned: "90.00",
      paid: "0.00",
      owed: "90.00",
      overpaid: "0.00",
    },
  ],
  totals: {
    earned: "4740.00",
    paid: "3890.00",
    owed: "1350.00",
    overpaid: "500.00",
  },
  paid_without_month: null,
};

function answer(owed: unknown) {
  const base = answerGet(() => mockCurrent, { workers: WORKERS });
  return async (path: string, options?: never) => {
    if (path === OWED_PATH) return ok(owed);
    if (path === "/api/v1/companies/{company_id}/payment-methods")
      return ok({ items: [] });
    return base(path, options);
  };
}

beforeEach(() => {
  mockCurrent = persona("manager");
  mockNavigate.mockReset();
  mockGet.mockReset();
  mockGet.mockImplementation(answer(OWED));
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
    mockGet.mockImplementation(answer(older));
    await renderWithProviders(<ProjectSalariesSection />);
    fireEvent.press(await screen.findByTestId("owed-total-explainer"));
    const sheet = screen.getByTestId("explainer-sheet");
    expect(within(sheet).queryByTestId("explainer-equation")).toBeNull();
    expect(within(sheet).queryByText(formatMoney(1350))).toBeNull();
    expect(within(sheet).getByText("Thử lại")).toBeTruthy();
  });

  it("has no (i) when the total line is absent (nobody owed)", async () => {
    mockGet.mockImplementation(
      answer({ ...OWED, total_owed: "0.00", workers: [], by_month: [] }),
    );
    await renderWithProviders(<ProjectSalariesSection />);
    await screen.findByTestId("owed-empty");
    expect(screen.queryByTestId("owed-total")).toBeNull();
    expect(screen.queryByTestId("owed-total-explainer")).toBeNull();
  });
  it("opens a sheet whose months add up to the line's own string", async () => {
    await renderWithProviders(<ProjectSalariesSection />);
    fireEvent.press(await screen.findByTestId("owed-total-explainer"));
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
    fireEvent.press(within(sheet).getByTestId("explainer-wages-see-payments"));
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: "/(app)/(tabs)/labor",
        params: expect.objectContaining({ segment: "payments" }),
      }),
    );
  });
});
