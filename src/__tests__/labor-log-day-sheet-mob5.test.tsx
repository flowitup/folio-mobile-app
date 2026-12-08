import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import "@/i18n";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { LogDaySheet } from "@/features/labor/labor-sheets";
import type { LaborEntry, Worker } from "@/features/labor/labor-types";
import { ok, renderWithProviders } from "./helpers/release-qa-fixtures";

/**
 * S3-MOB-5 (L41 to L44, J2-001): the "Chấm công" sheet finds a worker without accents, lists
 * the site's crew of the last 7 days first, starts with nothing ticked, gives the selection's
 * figures above the confirm button, and still sends the same payload.
 */
const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));

const ENTRIES_PATH = "/api/v1/projects/{project_id}/labor-entries";

const worker = (id: string, name: string): Worker => ({
  id,
  project_id: "p1",
  name,
  phone: null,
  daily_rate: 150,
  is_active: true,
  created_at: "2026-09-01T08:00:00Z",
});
const KHANH = worker("w-khanh", "Nguyễn Văn Khánh");
const LONG = worker("w-long", "Trần Đức Long");
const AN = worker("w-an", "Lê Văn An");
const day = (workerId: string, date: string) =>
  ({
    id: `${workerId}-${date}`,
    worker_id: workerId,
    worker_name: workerId,
    date,
    amount_override: null,
    effective_cost: 150,
    note: null,
    shift_type: "full",
    supplement_hours: 0,
    created_at: `${date}T08:00:00Z`,
  }) as LaborEntry;

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockImplementation(async (path: string) =>
    path === ENTRIES_PATH
      ? ok({
          entries: [day("w-long", "2026-12-07"), day("w-long", "2026-12-04")],
        })
      : ok({}),
  );
});

async function renderSheet(onSubmit = jest.fn()) {
  await renderWithProviders(
    <LogDaySheet
      projectId="p1"
      date="2026-12-08"
      workers={[KHANH, LONG, AN]}
      loggedWorkerIds={new Set()}
      lastDayEntries={[]}
      submitting={false}
      onSubmit={onSubmit}
    />,
  );
  return onSubmit;
}

it("reads the 7 days before the logged day and lists that crew first", async () => {
  await renderSheet();
  await waitFor(() =>
    expect(screen.getByTestId("log-group-recent")).toHaveTextContent(
      "Ở công trình này · 7 ngày qua · 1 thợ",
    ),
  );
  const call = mockGet.mock.calls.find((c) => c[0] === ENTRIES_PATH);
  expect(call?.[1]).toMatchObject({
    params: { query: { from: "2026-12-01", to: "2026-12-07" } },
  });
  expect(screen.getByTestId("log-group-others")).toHaveTextContent(
    "Thợ khác của công ty · 2",
  );
  const order = screen
    .getAllByTestId(/^log-tile-/)
    .map((tile) => tile.props.testID);
  expect(order).toEqual([
    "log-tile-w-long",
    "log-tile-w-an",
    "log-tile-w-khanh",
  ]);
});

it("finds “Khánh” from “khanh”, says so when nothing matches, and starts with nothing ticked", async () => {
  await renderSheet();
  expect(screen.getByTestId("log-day-search")).toHaveProp(
    "placeholder",
    "Tìm trong 3 thợ",
  );
  expect(screen.queryByTestId("log-day-summary")).toBeNull();
  expect(screen.getByTestId("log-day-submit")).toBeDisabled();

  await fireEvent.changeText(screen.getByTestId("log-day-search"), "khanh");
  expect(
    screen.getAllByTestId(/^log-tile-/).map((t) => t.props.testID),
  ).toEqual(["log-tile-w-khanh"]);
  await fireEvent.changeText(screen.getByTestId("log-day-search"), "zzz");
  expect(screen.queryAllByTestId(/^log-tile-/)).toHaveLength(0);
  expect(screen.getByTestId("log-day-no-match")).toHaveTextContent(
    "Không có thợ nào khớp với “zzz”.",
  );
});

it("keeps a tick made before a search, sums the selection, and sends the same payload", async () => {
  const onSubmit = await renderSheet();
  // The 7-day read is made when the labor tab renders, before the sheet is opened.
  await screen.findByTestId("log-group-recent");
  await fireEvent.press(screen.getByTestId("log-tile-w-long"));
  await fireEvent.press(screen.getByTestId("log-shift-w-long"));
  await fireEvent.press(screen.getByTestId("log-shift-w-long"));
  await fireEvent.press(screen.getByTestId("log-supp-plus-w-long"));
  await fireEvent.press(screen.getByTestId("log-supp-plus-w-long"));
  await fireEvent.changeText(screen.getByTestId("log-day-search"), "an");
  await fireEvent.press(screen.getByTestId("log-tile-w-an"));
  await fireEvent.changeText(screen.getByTestId("log-day-search"), "");

  expect(screen.getByTestId("log-day-summary")).toHaveTextContent(
    "Đã chọn 2 · 1 cả ngày · 1 tăng ca · +2 h",
  );
  await fireEvent.press(screen.getByTestId("log-day-submit"));
  expect(onSubmit).toHaveBeenCalledWith([
    { worker_id: "w-long", shift_type: "overtime", supplement_hours: 2 },
    { worker_id: "w-an", shift_type: "full" },
  ]);
});

it("draws the shift chip at the touch minimum, naming its shift (J2-004)", async () => {
  await renderSheet();
  await screen.findByTestId("log-group-recent");
  await fireEvent.press(screen.getByTestId("log-tile-w-an"));
  const chip = screen.getByTestId("log-shift-w-an");
  // 44 pt on iOS, 48 dp on Android (wave 6: the platform minimum, not 44 everywhere).
  expect(StyleSheet.flatten(chip.props.style)).toMatchObject({
    minHeight: BUTTON_MIN_HEIGHT.sm,
  });
  expect(chip).toHaveProp("accessibilityLabel", "Ca: Cả ngày");
  await fireEvent.press(chip);
  expect(screen.getByTestId("log-shift-w-an")).toHaveProp(
    "accessibilityLabel",
    "Ca: Nửa ngày",
  );
});
