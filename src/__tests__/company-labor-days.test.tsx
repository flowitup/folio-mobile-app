import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import i18n from "@/i18n";
import { ok, renderWithProviders } from "./helpers/release-qa-fixtures";

import CompanyLaborDaysScreen from "../../app/(app)/(tabs)/company/labor-days";
import {
  dayLabel,
  shiftMonth,
} from "@/features/companies/company-labor-days-api";

// Company overview, labor: each worker with the sites and days of a month; the month arrows ask
// the neighbouring month, taken from the answer (no clock).

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useFocusEffect: () => undefined,
}));

const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));

const day = (date: string, shift: string | null = "full") => ({
  date,
  shift,
  supplement_hours: 0,
});

const NOVEMBER = {
  company_id: "c1",
  month: "2026-11",
  people: [
    {
      key: "p1",
      name: "Minh",
      day_count: 3,
      sites: [
        {
          site_id: "s1",
          site_name: "Nhà 13",
          day_count: 2,
          days: [day("2026-11-03"), day("2026-11-04", "half")],
        },
        {
          site_id: "s2",
          site_name: "Nhà số 1",
          day_count: 1,
          days: [day("2026-11-05", "overtime")],
        },
      ],
    },
  ],
};

beforeEach(async () => {
  await i18n.changeLanguage("en");
  mockGet.mockReset();
  mockGet.mockImplementation(
    async (path: string, init: { params: { query?: { month?: string } } }) => {
      if (path === "/api/v1/companies")
        return ok({
          items: [
            {
              company: { id: "c1", legal_name: "Folio QA" },
              access: { role: "admin", is_primary: true },
              permissions: [],
            },
          ],
        });
      if (path === "/api/v1/companies/{company_id}/labor-days")
        return ok(
          init.params.query?.month === "2026-12"
            ? { company_id: "c1", month: "2026-12", people: [] }
            : NOVEMBER,
        );
      return ok({});
    },
  );
});

describe("company labor days", () => {
  it("helpers shift the month across the year and mark the days", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(dayLabel(day("2026-11-04", "half"))).toBe("4½");
    expect(dayLabel(day("2026-11-05", "overtime"))).toBe("5+");
    expect(dayLabel(day("2026-11-03"))).toBe("3");
  });

  it("shows each worker with the sites and the days, then the next month", async () => {
    await renderWithProviders(<CompanyLaborDaysScreen />);
    expect(await screen.findByText("Minh")).toBeTruthy();
    expect(screen.getByText("Nhà 13")).toBeTruthy();
    expect(screen.getByText("3, 4½")).toBeTruthy();
    expect(screen.getByText("5+")).toBeTruthy();
    expect(screen.getByTestId("labor-days-month").props.children).toBe(
      "11/2026",
    );

    fireEvent.press(screen.getByTestId("labor-days-next"));
    expect(await screen.findByText("No worked days in 12/2026.")).toBeTruthy();
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith(
        "/api/v1/companies/{company_id}/labor-days",
        expect.objectContaining({
          params: { path: { company_id: "c1" }, query: { month: "2026-12" } },
        }),
      ),
    );
  });
});
