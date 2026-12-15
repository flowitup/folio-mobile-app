import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import i18n from "@/i18n";
import LaborTab from "../../app/(app)/(tabs)/labor";
import { ToastProvider } from "@/components/ui/toast";
import type { LaborEntry } from "@/features/labor/labor-types";
import { sundayPrefsKey } from "@/features/labor/week-plan/sunday-prefs";
import type { WeekPlanItem } from "@/features/labor/week-plan/week-plan-types";
import {
  ENTRIES,
  WORKERS,
  WORKER_MINH,
  WORKER_TUAN,
  answerGet,
  callsTo,
  containing,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * "Kế hoạch tuần" on the labor tab, through the screen: the segment, the week read in one
 * call, logging a day (result, reason, what was done), jobs added on the day, the carry-over
 * that only happens when asked, the planning view, and who may write.
 *
 * The plan lives on the business's day (Paris). It is pinned to Thursday 17 December 2026,
 * week 51, so the cases do not depend on the day the suite runs.
 */
const MON = "2026-12-14";
const TUE = "2026-12-15";
const WED = "2026-12-16";
const TODAY = "2026-12-17";
const SAT = "2026-12-19";
const SUN = "2026-12-20";
const NEXT_MON = "2026-12-21";
const PREV_WED = "2026-12-09";

const LIST = "/api/v1/projects/{project_id}/labor-week-plan";
const ITEM = "/api/v1/projects/{project_id}/labor-week-plan/{item_id}";

let mockPersona: Persona = persona("manager");
let mockParams: { segment?: string } = {};
let mockItems: WeekPlanItem[] = [];
let mockEntries: LaborEntry[] = [];
let mockListBroken = false;
let mockPatchFails = false;
let mockSeq = 0;
const mockStore = new Map<string, string>();
const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};

jest.mock("@/lib/format/date", () => ({
  ...jest.requireActual("@/lib/format/date"),
  businessToday: () => "2026-12-17",
}));

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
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
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
    PUT: jest.fn(),
    PATCH: (...args: unknown[]) => mockPatch(...args),
    DELETE: (...args: unknown[]) => mockDelete(...args),
  },
}));

type Call = {
  params?: { path?: Record<string, string>; query?: Record<string, string> };
  body?: Record<string, unknown>;
};

function item(
  id: string,
  date: string,
  planned: string,
  overrides: Partial<WeekPlanItem> = {},
): WeekPlanItem {
  return {
    id,
    project_id: "p1",
    date,
    position: 0,
    planned,
    actual: null,
    status: "planned",
    reason_code: null,
    reason_note: null,
    worker_ids: [],
    unplanned: false,
    carried_from: null,
    updated_at: `${date}T08:00:00+00:00`,
    ...overrides,
  };
}

function attendance(
  id: string,
  worker: { id: string; name: string },
  date: string,
  status: LaborEntry["status"] = "validated",
): LaborEntry {
  return {
    ...ENTRIES[0],
    id,
    worker_id: worker.id,
    worker_name: worker.name,
    date,
    status,
  };
}

/** Week 51: one job done, one partial, one skipped, two still to log today. */
const SLAB = item("i-slab", MON, "Đổ sàn tầng 1", { status: "done" });
const WIRING = item("i-wiring", TUE, "Đi dây điện", {
  status: "partial",
  actual: "Xong 2 phòng",
  reason_code: "drawings",
});
const PAINT = item("i-paint", WED, "Sơn mặt ngoài", {
  status: "skipped",
  reason_code: "weather",
});
const WINDOWS = item("i-windows", TODAY, "Lắp cửa sổ");
const TILES = item("i-tiles", TODAY, "Ốp gạch", { position: 1 });
/** Week 52 already has one job; week 50 left one unfinished. */
const CLEANUP = item("i-cleanup", NEXT_MON, "Dọn công trường");
const SEALING = item("i-sealing", PREV_WED, "Chống thấm", {
  status: "partial",
});

const bodiesOf = (mock: jest.Mock, path: string) =>
  callsTo(mock, path).map(([, options]) => (options as Call).body);

async function openWeekPlan() {
  const rendered = await renderWithProviders(
    <ToastProvider>
      <LaborTab />
    </ToastProvider>,
  );
  await screen.findByTestId("wp-strip");
  // The rest of the labor tab (workers, attendance, the project's rights) has answered too.
  await screen.findByTestId(`wp-day-attendance-${TODAY}`);
  await waitFor(() => expect(rendered.queryClient.isFetching()).toBe(0));
  return rendered;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPersona = persona("manager");
  mockParams = { segment: "weekPlan" };
  mockItems = [SLAB, WIRING, PAINT, WINDOWS, TILES, CLEANUP, SEALING];
  mockEntries = [
    attendance("a-minh", WORKER_MINH, TODAY),
    attendance("a-tuan", WORKER_TUAN, TODAY),
    // A second shift the same day is still one worker on site.
    attendance("a-minh-2", WORKER_MINH, TODAY),
    // A day waiting for the manager is not attendance yet.
    attendance("a-minh-wed", WORKER_MINH, WED, "pending"),
  ];
  mockListBroken = false;
  mockPatchFails = false;
  mockSeq = 0;
  mockStore.clear();

  mockGet.mockImplementation(async (path: string, options?: Call) => {
    if (path !== LIST)
      return answerGet(() => mockPersona, {
        entries: mockEntries,
        workers: WORKERS,
      })(path, options as never);
    if (mockListBroken) return ok({});
    const { from, to } = options?.params?.query ?? {};
    return ok({
      items: mockItems.filter((row) => row.date >= from && row.date <= to),
    });
  });
  mockPatch.mockImplementation(async (_path: string, options: Call) => {
    if (mockPatchFails)
      return {
        error: { message: "boom" },
        response: { status: 500, statusText: "Server Error" },
      };
    const id = options.params?.path?.item_id;
    mockItems = mockItems.map((row) =>
      row.id === id ? ({ ...row, ...options.body } as WeekPlanItem) : row,
    );
    return ok(mockItems.find((row) => row.id === id));
  });
  mockPost.mockImplementation(async (_path: string, options: Call) => {
    mockSeq += 1;
    const body = options.body as { date: string; planned: string };
    const created = item(`i-new-${mockSeq}`, body.date, body.planned, {
      position: 10 + mockSeq,
      ...(options.body as Partial<WeekPlanItem>),
    });
    mockItems = [...mockItems, created];
    return {
      data: created,
      response: { status: 201, statusText: "Created" },
    };
  });
  mockDelete.mockImplementation(async (_path: string, options: Call) => {
    const id = options.params?.path?.item_id;
    mockItems = mockItems.filter((row) => row.id !== id);
    return ok({ deleted: true });
  });
});

describe("weekly plan · the segment on the labor tab", () => {
  it("comes right after Chấm công and opens the plan, without the month stepper", async () => {
    mockParams = {};
    await renderWithProviders(<LaborTab />);
    await screen.findByTestId("labor-title");

    const order = screen
      .getAllByTestId(/^labor-tab-[A-Za-z]+$/)
      .map((node) => String(node.props.testID).replace("labor-tab-", ""))
      .filter((name) => name !== "scroll");
    expect(order).toEqual([
      "overview",
      "calendar",
      "weekPlan",
      "workers",
      "payments",
    ]);
    expect(screen.getByTestId("labor-tab-weekPlan")).toHaveTextContent(
      containing(i18n.t("labor.segments.weekPlan")),
    );
    // Nothing of the plan is read before the segment is opened.
    expect(callsTo(mockGet, LIST)).toHaveLength(0);
    // The other segments scroll as before: the keyboard handling is the plan's alone.
    await fireEvent.press(screen.getByTestId("labor-tab-calendar"));
    expect(
      screen.getByTestId("labor-scroll").props.keyboardShouldPersistTaps,
    ).toBeUndefined();
    expect(
      screen.getByTestId("labor-scroll").props
        .automaticallyAdjustKeyboardInsets,
    ).toBe(false);

    await fireEvent.press(screen.getByTestId("labor-tab-weekPlan"));
    expect(await screen.findByTestId("wp-strip")).toBeTruthy();
    expect(screen.getByTestId("labor-week-plan")).toBeTruthy();
    expect(screen.queryByTestId("labor-month")).toBeNull();
    expect(screen.getByTestId("labor-scroll").props).toMatchObject({
      keyboardShouldPersistTaps: "handled",
      automaticallyAdjustKeyboardInsets: true,
    });
  });

  it("is not offered in worker mode: a linked member keeps their profile", async () => {
    mockPersona = persona("member");
    mockParams = { segment: "weekPlan" };
    const { queryClient } = await renderWithProviders(<LaborTab />);

    expect(await screen.findByTestId("worker-profile-title")).toBeTruthy();
    expect(await screen.findByTestId("worker-profile-name")).toBeTruthy();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByTestId("labor-tab-weekPlan")).toBeNull();
    expect(screen.queryByTestId("week-plan")).toBeNull();
    expect(callsTo(mockGet, LIST)).toHaveLength(0);
  });
});

describe("weekly plan · tracking the week (manager)", () => {
  it("reads the week before, the week and the week after in one call, and shows week 51", async () => {
    await openWeekPlan();

    expect(callsTo(mockGet, LIST)).toHaveLength(1);
    expect((callsTo(mockGet, LIST)[0][1] as Call).params).toEqual({
      path: { project_id: "p1" },
      query: { from: "2026-12-07", to: "2026-12-27" },
    });
    expect(screen.getByTestId("wp-week-number")).toHaveTextContent(
      i18n.t("labor.weekPlan.weekNumber", { week: 51 }),
    );
    expect(screen.getByTestId("wp-week-range")).toHaveTextContent(
      "14/12 – 19/12/2026",
    );
    expect(screen.getByTestId("wp-this-week")).toBeTruthy();
    // Done as planned, over the week's jobs; the other weeks' jobs are not counted.
    expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/5");
    expect(screen.getByTestId("wp-kpi-todo")).toHaveTextContent(
      containing("2"),
    );

    // Monday to Saturday: Sunday is off until it is switched on or has a job.
    expect(screen.getByTestId(`wp-tile-${MON}`)).toBeTruthy();
    expect(screen.getByTestId(`wp-tile-${SAT}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-tile-${SUN}`)).toBeNull();
    expect(screen.queryByTestId(`wp-day-${SUN}`)).toBeNull();
  });

  it("opens today ready to log, with who was on site, and keeps the other days closed", async () => {
    await openWeekPlan();

    expect(screen.getByTestId(`wp-day-body-${TODAY}`)).toBeTruthy();
    expect(screen.getByTestId(`wp-status-${WINDOWS.id}`)).toBeTruthy();
    expect(screen.getByTestId(`wp-actual-${TILES.id}`)).toBeTruthy();
    // Two workers, one of them logged twice: counted once each.
    await waitFor(() =>
      expect(
        screen.getByTestId(`wp-day-attendance-${TODAY}`),
      ).toHaveTextContent(
        i18n.t("labor.weekPlan.attendance.present", { count: 2 }),
      ),
    );

    expect(screen.queryByTestId(`wp-day-body-${TUE}`)).toBeNull();
    expect(screen.getByTestId(`wp-day-summary-${TUE}`)).toHaveTextContent(
      i18n.t("labor.weekPlan.day.partialCount", { count: 1 }),
    );

    // A closed day opens in read mode: the result and what was done, no entry line.
    await fireEvent.press(screen.getByTestId(`wp-day-toggle-${TUE}`));
    expect(screen.getByTestId(`wp-row-actual-${WIRING.id}`)).toHaveTextContent(
      "Xong 2 phòng",
    );
    expect(screen.getByTestId(`wp-row-status-${WIRING.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-status-${WIRING.id}`)).toBeNull();

    // Wednesday's only attendance is still pending: shown as not logged, not as one worker.
    await fireEvent.press(screen.getByTestId(`wp-day-toggle-${WED}`));
    expect(screen.getByTestId(`wp-day-attendance-${WED}`)).toHaveTextContent(
      i18n.t("labor.weekPlan.attendance.notLogged"),
    );
  });

  it("saves a result as soon as it is tapped, and takes it back on a second tap", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId(`wp-status-${WINDOWS.id}-done`));
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([{ status: "done" }]),
    );
    expect((callsTo(mockPatch, ITEM)[0][1] as Call).params?.path).toEqual({
      project_id: "p1",
      item_id: WINDOWS.id,
    });
    await waitFor(() =>
      expect(screen.getByTestId("wp-done-total")).toHaveTextContent("2/5"),
    );
    expect(
      screen.getByTestId(`wp-status-${WINDOWS.id}-done`).props
        .accessibilityState,
    ).toMatchObject({ selected: true });

    await fireEvent.press(screen.getByTestId(`wp-status-${WINDOWS.id}-done`));
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([
        { status: "done" },
        { status: "planned" },
      ]),
    );
    await waitFor(() =>
      expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/5"),
    );
  });

  it("asks why a job was not done, and saves the reason and the note", async () => {
    await openWeekPlan();
    expect(screen.queryByTestId(`wp-reasons-${TILES.id}`)).toBeNull();

    await fireEvent.press(screen.getByTestId(`wp-status-${TILES.id}-skipped`));
    expect(await screen.findByTestId(`wp-reasons-${TILES.id}`)).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId(`wp-reason-${TILES.id}-materials`),
    );
    const note = screen.getByTestId(`wp-reason-note-${TILES.id}`);
    await fireEvent.changeText(note, "Gạch chưa về");
    // Typing is not a request per letter: it goes when the field is left.
    expect(bodiesOf(mockPatch, ITEM)).not.toContainEqual({
      reason_note: "Gạch chưa về",
    });
    await fireEvent(note, "blur");

    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([
        { status: "skipped" },
        { reason_code: "materials" },
        { reason_note: "Gạch chưa về" },
      ]),
    );
    await waitFor(() =>
      expect(screen.getByTestId("wp-reason-tally-materials")).toHaveTextContent(
        containing(i18n.t("labor.weekPlan.rail.reasonCount", { count: 1 })),
      ),
    );
  });

  it("saves what was done once, when the field is left", async () => {
    await openWeekPlan();

    const field = screen.getByTestId(`wp-actual-${WINDOWS.id}`);
    await fireEvent.changeText(field, "3");
    await fireEvent.changeText(field, "3 cái");
    await fireEvent(field, "blur");

    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([{ actual: "3 cái" }]),
    );
  });

  it("adds a job that was not planned on the day", async () => {
    await openWeekPlan();

    await fireEvent.changeText(
      screen.getByTestId(`wp-unplanned-input-${TODAY}`),
      "  Sửa ống nước  ",
    );
    await fireEvent.press(screen.getByTestId(`wp-unplanned-add-${TODAY}`));

    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)).toEqual([
        { date: TODAY, planned: "Sửa ống nước", unplanned: true },
      ]),
    );
    expect(await screen.findByTestId("wp-row-i-new-1")).toHaveTextContent(
      containing("Sửa ống nước"),
    );
    expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/6");
    expect(screen.getByTestId(`wp-unplanned-input-${TODAY}`).props.value).toBe(
      "",
    );
  });

  it("tells the user when a save fails and shows the server's version again", async () => {
    mockPatchFails = true;
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId(`wp-status-${WINDOWS.id}-done`));

    expect(await screen.findByTestId("toast-error")).toHaveTextContent(
      i18n.t("labor.weekPlan.errors.saveFailed"),
    );
    await waitFor(() =>
      expect(callsTo(mockGet, LIST).length).toBeGreaterThan(1),
    );
    await waitFor(() =>
      expect(
        screen.getByTestId(`wp-status-${WINDOWS.id}-done`).props
          .accessibilityState,
      ).toMatchObject({ selected: false }),
    );
    expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/5");
  });

  it("gives a job to a worker from its sheet", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId(`wp-row-assign-${WINDOWS.id}`));
    expect(await screen.findByTestId("wp-sheet-title")).toHaveTextContent(
      containing(WINDOWS.planned),
    );
    const minh = screen.getByTestId(`wp-sheet-worker-${WORKER_MINH.id}`);
    expect(minh.props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(minh);

    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([
        { worker_ids: [WORKER_MINH.id] },
      ]),
    );
    await waitFor(() =>
      expect(
        screen.getByTestId(`wp-sheet-worker-${WORKER_MINH.id}`).props
          .accessibilityState,
      ).toMatchObject({ checked: true }),
    );
    expect(screen.getByTestId(`wp-row-crew-${WINDOWS.id}`)).toBeTruthy();
    // Attendance is shown for reference in the sheet, never written from it.
    expect(screen.getByTestId("wp-sheet-att-note")).toHaveTextContent(
      i18n.t("labor.weekPlan.sheet.attTodayNote", { count: 2 }),
    );
  });
});

describe("weekly plan · unfinished jobs", () => {
  it("lists them and carries only the ticked ones, only when asked", async () => {
    await openWeekPlan();

    expect(screen.getByTestId(`wp-carry-${WIRING.id}`)).toBeTruthy();
    expect(screen.getByTestId(`wp-carry-${PAINT.id}`)).toBeTruthy();
    expect(screen.getByTestId("wp-next-week-planned")).toHaveTextContent(
      containing(i18n.t("labor.weekPlan.rail.nextWeekPlanned", { count: 1 })),
    );
    // Showing the list moved nothing.
    expect(mockPost).not.toHaveBeenCalled();

    // The paint job is left behind.
    await fireEvent.press(screen.getByTestId(`wp-carry-${PAINT.id}`));
    expect(screen.getByTestId("wp-carry-next")).toHaveTextContent(
      containing(i18n.t("labor.weekPlan.rail.carry", { count: 1, week: 52 })),
    );
    await fireEvent.press(screen.getByTestId("wp-carry-next"));

    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)).toEqual([
        {
          date: NEXT_MON,
          planned: WIRING.planned,
          unplanned: false,
          worker_ids: [],
          carried_from: WIRING.id,
        },
      ]),
    );
    // The old job stays as it was logged.
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();

    // "… sang Thứ 2 21/12, tuần 52."
    expect(await screen.findByTestId("toast-success")).toHaveTextContent(
      /21\/12.*52/,
    );
    // A job carried once is not offered again; the other one still is.
    await waitFor(() =>
      expect(screen.queryByTestId(`wp-carry-${WIRING.id}`)).toBeNull(),
    );
    expect(screen.getByTestId(`wp-carry-${PAINT.id}`)).toBeTruthy();
    expect(screen.getByTestId("wp-next-week-planned")).toHaveTextContent(
      containing(i18n.t("labor.weekPlan.rail.nextWeekPlanned", { count: 2 })),
    );
    await fireEvent.press(screen.getByTestId(`wp-day-toggle-${TUE}`));
    expect(screen.getByTestId(`wp-row-moved-${WIRING.id}`)).toHaveTextContent(
      containing(i18n.t("labor.weekPlan.row.movedTo", { week: 52 })),
    );
  });

  it("shows a week that has not started as a plan, without results to log", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId("wp-next-week"));
    expect(await screen.findByTestId("wp-future-banner")).toBeTruthy();
    expect(screen.getByTestId("wp-week-number")).toHaveTextContent(
      i18n.t("labor.weekPlan.weekNumber", { week: 52 }),
    );
    await waitFor(() =>
      expect(
        callsTo(mockGet, LIST).map(
          ([, options]) => (options as Call).params?.query,
        ),
      ).toContainEqual({ from: "2026-12-14", to: "2027-01-03" }),
    );
    expect(await screen.findByTestId(`wp-row-${CLEANUP.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-edit-day-${NEXT_MON}`)).toBeNull();
    expect(screen.queryByTestId(`wp-status-${CLEANUP.id}`)).toBeNull();
    expect(screen.getByTestId("wp-future-card")).toBeTruthy();
    expect(screen.queryByTestId("wp-carry-next")).toBeNull();
    expect(screen.queryByTestId("wp-reasons-card")).toBeNull();

    await fireEvent.press(screen.getByTestId("wp-back-to-this-week"));
    expect(await screen.findByTestId("wp-this-week")).toBeTruthy();
  });
});

describe("weekly plan · planning the week (manager)", () => {
  async function openPlanView() {
    await openWeekPlan();
    await fireEvent.press(screen.getByTestId("wp-view-plan"));
    await screen.findByTestId("wp-plan-head");
  }

  it("adds a planned job to a day", async () => {
    await openPlanView();

    expect(screen.getByTestId(`wp-plan-day-${SAT}`)).toHaveTextContent(
      containing(i18n.t("labor.weekPlan.plan.dayEmpty")),
    );
    expect(screen.queryByTestId(`wp-plan-count-${SAT}`)).toBeNull();
    await fireEvent.changeText(
      screen.getByTestId(`wp-plan-add-input-${SAT}`),
      "Nghiệm thu",
    );
    await fireEvent.press(screen.getByTestId(`wp-plan-add-${SAT}`));

    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)).toEqual([
        { date: SAT, planned: "Nghiệm thu" },
      ]),
    );
    expect(await screen.findByTestId("wp-plan-item-i-new-1")).toBeTruthy();
    expect(screen.getByTestId(`wp-plan-count-${SAT}`)).toHaveTextContent(
      i18n.t("labor.weekPlan.plan.count", { count: 1 }),
    );
  });

  it("renames a job when its field is left, and never to nothing", async () => {
    await openPlanView();

    const field = screen.getByTestId(`wp-plan-input-${WINDOWS.id}`);
    await fireEvent.changeText(field, "Lắp cửa sổ tầng 2");
    await fireEvent(field, "blur");
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([
        { planned: "Lắp cửa sổ tầng 2" },
      ]),
    );

    const other = screen.getByTestId(`wp-plan-input-${TILES.id}`);
    await fireEvent.changeText(other, "   ");
    await fireEvent(other, "blur");
    await waitFor(() =>
      expect(screen.getByTestId(`wp-plan-input-${TILES.id}`).props.value).toBe(
        TILES.planned,
      ),
    );
    // An emptied name is never sent: the job keeps the name it had.
    for (const body of bodiesOf(mockPatch, ITEM))
      expect(String(body?.planned).trim()).not.toBe("");
    expect(mockItems.find((row) => row.id === TILES.id)?.planned).toBe(
      TILES.planned,
    );
  });

  it("deletes a job nothing was logged on at once", async () => {
    await openPlanView();

    await fireEvent.press(screen.getByTestId(`wp-plan-delete-${TILES.id}`));

    expect(screen.queryByTestId("confirm-ok")).toBeNull();
    await waitFor(() =>
      expect((callsTo(mockDelete, ITEM)[0][1] as Call).params?.path).toEqual({
        project_id: "p1",
        item_id: TILES.id,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByTestId(`wp-plan-item-${TILES.id}`)).toBeNull(),
    );
  });

  it("asks before deleting a job that has a result logged", async () => {
    await openPlanView();
    expect(screen.getByTestId(`wp-plan-logged-${WIRING.id}`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId(`wp-plan-delete-${WIRING.id}`));
    expect(await screen.findByTestId("confirm-ok")).toBeTruthy();
    expect(mockDelete).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("confirm-cancel"));
    expect(mockDelete).not.toHaveBeenCalled();
    expect(screen.getByTestId(`wp-plan-item-${WIRING.id}`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId(`wp-plan-delete-${WIRING.id}`));
    await fireEvent.press(await screen.findByTestId("confirm-ok"));
    await waitFor(() => expect(callsTo(mockDelete, ITEM)).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByTestId(`wp-plan-item-${WIRING.id}`)).toBeNull(),
    );
  });

  it("repeats a job on the next day", async () => {
    await openPlanView();

    await fireEvent.press(screen.getByTestId(`wp-plan-repeat-${WINDOWS.id}`));

    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)).toEqual([
        {
          date: "2026-12-18",
          planned: WINDOWS.planned,
          unplanned: false,
          worker_ids: [],
        },
      ]),
    );
  });

  it("offers last week's unfinished jobs, added to Monday only when asked", async () => {
    await openPlanView();

    expect(screen.getByTestId("wp-carrybox")).toBeTruthy();
    expect(screen.getByTestId(`wp-carry-${SEALING.id}`)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("wp-carry-here"));
    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)).toEqual([
        {
          date: MON,
          planned: SEALING.planned,
          unplanned: false,
          worker_ids: [],
          carried_from: SEALING.id,
        },
      ]),
    );
    await waitFor(() => expect(screen.queryByTestId("wp-carrybox")).toBeNull());
  });

  it("switches Sunday on for the week and remembers it on the phone", async () => {
    const first = await openWeekPlan();
    await fireEvent.press(screen.getByTestId("wp-view-plan"));
    await screen.findByTestId("wp-plan-head");
    expect(screen.queryByTestId(`wp-plan-day-${SUN}`)).toBeNull();

    await fireEvent.press(screen.getByTestId("wp-sunday"));
    expect(await screen.findByTestId(`wp-plan-day-${SUN}`)).toBeTruthy();
    expect(screen.getByTestId("wp-week-range")).toHaveTextContent(
      "14/12 – 20/12/2026",
    );
    expect(JSON.parse(mockStore.get(sundayPrefsKey("p1")) ?? "{}")).toEqual({
      [MON]: true,
    });

    // Coming back to the tab later: the week still shows its Sunday.
    await first.unmount();
    await openWeekPlan();
    expect(await screen.findByTestId(`wp-tile-${SUN}`)).toBeTruthy();
  });

  it("shows Sunday by itself when the week has a job on it", async () => {
    mockItems = [...mockItems, item("i-sunday", SUN, "Trực công trường")];
    await openWeekPlan();

    expect(screen.getByTestId(`wp-tile-${SUN}`)).toBeTruthy();
    expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/6");
  });
});

describe("weekly plan · read only (pay visible, project:manage_labor denied)", () => {
  beforeEach(() => {
    mockPersona = persona("manager", { deny: ["project:manage_labor"] });
  });

  it("shows the plan without anything that writes", async () => {
    await openWeekPlan();

    // The right is denied on the project row, which answers after the session's own list.
    expect(await screen.findByTestId("wp-read-only")).toHaveTextContent(
      i18n.t("labor.weekPlan.readOnly"),
    );
    expect(screen.queryByTestId("wp-view")).toBeNull();
    expect(screen.queryByTestId("wp-view-plan")).toBeNull();
    expect(screen.getByTestId("wp-done-total")).toHaveTextContent("1/5");

    // Today is drawn in read mode: no entry line, no result buttons, no added job.
    expect(screen.getByTestId(`wp-row-${WINDOWS.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-edit-day-${TODAY}`)).toBeNull();
    expect(screen.queryByTestId(`wp-status-${WINDOWS.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-actual-${WINDOWS.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-unplanned-input-${TODAY}`)).toBeNull();
    expect(screen.queryByTestId(`wp-row-assign-${WINDOWS.id}`)).toBeNull();

    // The unfinished jobs are listed, not carried.
    expect(screen.getByTestId("wp-unfinished")).toBeTruthy();
    expect(screen.queryByTestId("wp-carry-next")).toBeNull();
    expect(screen.queryByTestId("wp-plan-next-week")).toBeNull();
  });

  it("opens a job's details without fields, workers to tick or delete", async () => {
    await openWeekPlan();
    await screen.findByTestId("wp-read-only");

    await fireEvent.press(screen.getByTestId(`wp-row-more-${WINDOWS.id}`));
    expect(await screen.findByTestId("wp-sheet-title")).toHaveTextContent(
      containing(WINDOWS.planned),
    );
    expect(screen.queryByTestId("wp-sheet-planned")).toBeNull();
    expect(screen.queryByTestId("wp-sheet-status")).toBeNull();
    expect(screen.queryByTestId("wp-sheet-delete")).toBeNull();
    expect(
      screen.queryByTestId(`wp-sheet-worker-${WORKER_MINH.id}`),
    ).toBeNull();

    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });
});

describe("weekly plan · an answer that cannot be read", () => {
  it("says the plan did not load instead of drawing an empty week, and retries", async () => {
    mockListBroken = true;
    await renderWithProviders(<LaborTab />);

    expect(await screen.findByTestId("wp-load-failed")).toHaveTextContent(
      containing(i18n.t("labor.weekPlan.errors.loadFailed")),
    );
    expect(screen.queryByTestId("wp-strip")).toBeNull();

    mockListBroken = false;
    await fireEvent.press(screen.getByText(i18n.t("common.retry")));
    expect(await screen.findByTestId("wp-strip")).toBeTruthy();
  });
});
