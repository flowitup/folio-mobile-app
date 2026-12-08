import { screen } from "@testing-library/react-native";

import RefundableExpensesScreen from "../../app/(app)/(tabs)/billing/refundable";
import type { RefundableSummary } from "@/features/invoices/invoice-types";
import { formatMoney, formatPercent } from "@/lib/format/money";
import {
  COMPANY_ID,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

/**
 * S4-H-3 (J3-044): the phone's Hoàn tiền page showed one "Cần hoàn" figure (what the company
 * still owes) and nothing of what the bank still owes. It now shows the two figures the home
 * and the web show, "Chờ công ty hoàn" and "Chờ ngân hàng hoàn", each with its amount from the
 * summary (`refundable_amount`, `bank_outstanding`) and its count from the server (the list's
 * `total` under `?channel=company` / `?channel=bank`). They overlap, so they are never added
 * together and never shown as one figure.
 */
const mockCurrent = persona("admin");

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), navigate: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockCurrent.user }),
}));

// The figures of J3-044 (all companies, round 4).
const SUMMARY: RefundableSummary = {
  refundable_amount: 12368.91,
  bank_outstanding: 12029.19,
  refunded_total: 2425.32,
  refunded_by_company: 1042.8,
  refunded_by_bank: 1382.52,
  refunded_by_both: 0,
};

type Query = { channel?: string; limit?: number; company_id?: string };
let mockChannelAnswer: (channel: string) => Promise<unknown>;
const mockGet = jest.fn(
  async (path: string, options?: { params?: { query?: Query } }) => {
    if (path === "/api/v1/companies")
      return ok({
        items: [
          {
            company: { id: COMPANY_ID, legal_name: "Folio QA" },
            access: {
              role: "admin",
              is_primary: true,
              attached_at: "2026-09-01T08:00:00Z",
            },
          },
        ],
      });
    if (path === "/api/v1/billing/materials-expenses") {
      const channel = options?.params?.query?.channel;
      if (channel) return mockChannelAnswer(channel);
      return ok({ items: [], total: 0, summary: SUMMARY });
    }
    return ok({});
  },
);
jest.mock("@/api/client", () => ({
  api: {
    GET: (path: string, options?: { params?: { query?: Query } }) =>
      mockGet(path, options),
  },
}));

beforeEach(() => {
  mockGet.mockClear();
  mockChannelAnswer = async (channel) =>
    ok({ items: [], total: channel === "company" ? 3 : 5, summary: SUMMARY });
});

it("shows both pending figures with the home's words, each with its own amount and count", async () => {
  await renderWithProviders(<RefundableExpensesScreen />);

  const company = await screen.findByTestId("summary-companyPending");
  const bank = screen.getByTestId("summary-bankPending");
  expect(company).toHaveTextContent("Chờ công ty hoàn", { exact: false });
  expect(bank).toHaveTextContent("Chờ ngân hàng hoàn", { exact: false });
  expect(screen.getByTestId("summary-companyPending-amount")).toHaveTextContent(
    formatMoney(12368.91),
  );
  expect(screen.getByTestId("summary-bankPending-amount")).toHaveTextContent(
    formatMoney(12029.19),
  );
  expect(
    await screen.findByTestId("summary-companyPending-count"),
  ).toHaveTextContent("3 khoản");
  expect(
    await screen.findByTestId("summary-bankPending-count"),
  ).toHaveTextContent("5 khoản");
});

it("never adds the two figures and no longer shows the single 'Cần hoàn'", async () => {
  await renderWithProviders(<RefundableExpensesScreen />);
  await screen.findByTestId("summary-bankPending-count");

  expect(screen.queryByText(formatMoney(12368.91 + 12029.19))).toBeNull();
  expect(screen.queryByText("Cần hoàn")).toBeNull();
  expect(screen.queryByTestId("summary-toRefund")).toBeNull();
});

it("asks the server for each count with its channel, one row each", async () => {
  await renderWithProviders(<RefundableExpensesScreen />);
  await screen.findByTestId("summary-bankPending-count");

  const channelCalls = mockGet.mock.calls
    .filter(([path]) => path === "/api/v1/billing/materials-expenses")
    .map(([, options]) => options?.params?.query)
    .filter((query) => query?.channel);
  expect(channelCalls).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ channel: "company", limit: 1 }),
      expect.objectContaining({ channel: "bank", limit: 1 }),
    ]),
  );
});

it("keeps both amounts and shows no count (never a 0) when a count cannot be read", async () => {
  mockChannelAnswer = async () => {
    throw new Error("offline");
  };
  await renderWithProviders(<RefundableExpensesScreen />);

  expect(
    await screen.findByTestId("summary-companyPending-amount"),
  ).toHaveTextContent(formatMoney(12368.91));
  expect(screen.getByTestId("summary-bankPending-amount")).toHaveTextContent(
    formatMoney(12029.19),
  );
  expect(screen.queryByTestId("summary-companyPending-count")).toBeNull();
  expect(screen.queryByTestId("summary-bankPending-count")).toBeNull();
  expect(screen.queryByText("0 khoản")).toBeNull();
});

it("keeps the other tiles' figures and writes the share line as C6 does ('43 %')", async () => {
  await renderWithProviders(<RefundableExpensesScreen />);
  await screen.findByTestId("summary-bankPending-count");

  expect(screen.getByTestId("summary-refundedTotal")).toHaveTextContent(
    formatMoney(2425.32),
  );
  expect(screen.getByTestId("summary-refundedByCompany")).toHaveTextContent(
    formatMoney(1042.8),
  );
  expect(screen.getByTestId("summary-refundedByBank")).toHaveTextContent(
    formatMoney(1382.52),
  );
  expect(screen.getByText(`${formatPercent(43)} công ty`)).toBeTruthy();
  expect(screen.getByText(`${formatPercent(57)} ngân hàng`)).toBeTruthy();
  expect(screen.queryByText("43% công ty")).toBeNull();
});
