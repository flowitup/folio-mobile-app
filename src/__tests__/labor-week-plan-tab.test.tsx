import {
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { ScrollView, StyleSheet } from "react-native";

import i18n from "@/i18n";
import LaborTab from "../../app/(app)/(tabs)/labor";
import { ToastProvider } from "@/components/ui/toast";
import type { LaborEntry, Worker } from "@/features/labor/labor-types";
import { formatDayMonth, formatMonth } from "@/lib/format/date";
import { sundayPrefsKey } from "@/features/labor/week-plan/sunday-prefs";
import { WEEK_PLAN_BAR_STICKY } from "@/features/labor/week-plan/week-plan-bar";
import {
  DOCK_COUNT_MAX_SCALE,
  WEEK_PLAN_DOCK_RESERVE,
} from "@/features/labor/week-plan/week-plan-dock";
import {
  SWIPE_CLAIM_DX,
  SWIPE_FAIL_DY,
} from "@/features/labor/week-plan/week-plan-swipe";
import { CARD_TITLE_LINES } from "@/features/labor/week-plan/week-plan-task-card";
import { DETAIL_BOTTOM_ROOM } from "@/features/labor/week-plan/week-plan-task-detail";
import type {
  WeekPlanEntry,
  WeekPlanItem,
} from "@/features/labor/week-plan/week-plan-types";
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
 * "Kế hoạch tuần" v2 on the labor tab, through the screen: the segment, the week read in one
 * call, a task that runs over several days (progress, late label, star), a day's quantity and
 * reason, the four ratings set by hand, "Thêm ngày" and its one question, the owner's own
 * row, the task form, and who may write.
 *
 * The plan lives on the business's day (Paris). It is pinned to Thursday 17 December 2026,
 * week 51, so the cases do not depend on the day the suite runs.
 */
const MON = "2026-12-14";
const TUE = "2026-12-15";
const WED = "2026-12-16";
const TODAY = "2026-12-17";
const FRI = "2026-12-18";
const SAT = "2026-12-19";
const SUN = "2026-12-20";
const NEXT_MON = "2026-12-21";

const LIST = "/api/v1/projects/{project_id}/labor-week-plan";
const ITEM = "/api/v1/projects/{project_id}/labor-week-plan/{item_id}";
const ENTRY =
  "/api/v1/projects/{project_id}/labor-week-plan/{item_id}/entries/{day}";
const SHIFT = "/api/v1/projects/{project_id}/labor-week-plan/{item_id}/shift";

let mockPersona: Persona = persona("manager");
let mockParams: { segment?: string } = {};
let mockItems: WeekPlanItem[] = [];
let mockEntries: LaborEntry[] = [];
let mockWorkers: Worker[] = WORKERS;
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
const mockPut = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
    PUT: (...args: unknown[]) => mockPut(...args),
    PATCH: (...args: unknown[]) => mockPatch(...args),
    DELETE: (...args: unknown[]) => mockDelete(...args),
  },
}));

type Call = {
  params?: { path?: Record<string, string>; query?: Record<string, string> };
  body?: Record<string, unknown>;
};

type Day = [string, (number | null)?, WeekPlanEntry["reason_code"]?];

function entries(id: string, ...days: Day[]): WeekPlanEntry[] {
  return days.map(([date, qty_actual = null, reason_code = null]) => ({
    id: `${id}@${date}`,
    date,
    qty_actual,
    reason_code,
    reason_note: null,
    note: null,
  }));
}

function task(
  id: string,
  title: string,
  days: Day[],
  overrides: Partial<WeekPlanItem> = {},
): WeekPlanItem {
  return {
    id,
    project_id: "p1",
    title,
    kind: "site",
    group: null,
    start_date: days[0][0],
    planned_days: null,
    qty_planned: null,
    unit: null,
    worker_ids: [],
    status: "unrated",
    reason_code: null,
    reason_note: null,
    position: 0,
    entries: entries(id, ...days),
    updated_at: `${days[0][0]}T08:00:00+00:00`,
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

/** Foreseen for 2 days, on its 3rd day with 3 of 5 doors, Wednesday short of materials: late. */
const DOORS = task(
  "t-doors",
  "Lắp cửa tầng 2",
  [
    [MON, 1],
    [TUE, 1],
    [WED, 1, "materials"],
  ],
  {
    group: "doors",
    qty_planned: 5,
    unit: "cửa",
    planned_days: 2,
    worker_ids: [WORKER_MINH.id],
  },
);
/** 46 m² for 40 planned: the star. Rated. */
const PAINT = task(
  "t-paint",
  "Sơn tường phòng khách",
  [
    [TUE, 22],
    [WED, 24],
  ],
  {
    group: "paint",
    qty_planned: 40,
    unit: "m²",
    planned_days: 2,
    status: "achieved",
    position: 1,
  },
);
/** Today and tomorrow, nothing logged yet. */
const PIPES = task("t-pipes", "Đi ống nước WC", [[TODAY], [FRI]], {
  group: "plumbing_electric",
  qty_planned: 10,
  unit: "m",
  planned_days: 2,
  position: 2,
});
/** Exactly the plan (12/12): no star. A group the project added. */
const TILES = task("t-tiles", "Lát gạch bếp", [[TODAY, 12]], {
  group: "Ốp lát",
  qty_planned: 12,
  unit: "m²",
  planned_days: 1,
  position: 3,
});
const STOCK = task("o-stock", "Đi stock đồ", [[MON]], {
  kind: "owner",
  status: "achieved",
});
const SCAFFOLD = task("o-scaffold", "Thuê giàn giáo", [[TODAY]], {
  kind: "owner",
});
/** Week 52 has one task of its own. */
const CLEANUP = task("t-cleanup", "Dọn công trường", [[NEXT_MON]]);

const pathOf = (call: unknown[]) => (call[1] as Call).params?.path;
const bodiesOf = (mock: jest.Mock, path: string) =>
  callsTo(mock, path).map(([, options]) => (options as Call).body);
const vi = (key: string, values?: Record<string, unknown>) =>
  i18n.t(`labor.weekPlan.${key}`, values);

/** "Cả tuần": every task of the week is listed, not only the day's. */
async function showWeek() {
  const toggle = screen.getByTestId("wp-all-week");
  if (!toggle.props.accessibilityState?.checked) await fireEvent.press(toggle);
}

/** Taps a task's card: its sheet opens (one task at a time). */
async function openTask(item: { id: string }) {
  if (!screen.queryByTestId(`wp-task-${item.id}`)) await showWeek();
  await fireEvent.press(screen.getByTestId(`wp-task-${item.id}`));
  await screen.findByTestId(`wp-detail-${item.id}`);
}

/** Opens the plan on today's tasks, as the screen starts; `week` lists the whole week. */
async function openWeekPlan({ week = false }: { week?: boolean } = {}) {
  const rendered = await renderWithProviders(
    <ToastProvider>
      <LaborTab />
    </ToastProvider>,
  );
  await screen.findByTestId("wp-summary");
  // The rest of the labor tab (workers, attendance, the project's rights) has answered too.
  await screen.findByTestId(`wp-day-attendance-${TODAY}`);
  await waitFor(() => expect(rendered.queryClient.isFetching()).toBe(0));
  if (week) await showWeek();
  return rendered;
}

const nextWorkingDay = (day: string) => {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + (next.getUTCDay() === 6 ? 2 : 1));
  return next.toISOString().slice(0, 10);
};
const find = (id?: string) => mockItems.find((row) => row.id === id);
const put = (next: WeekPlanItem) => {
  next.entries.sort((a, b) => a.date.localeCompare(b.date));
  next.start_date = next.entries[0].date;
  mockItems = mockItems.map((row) => (row.id === next.id ? next : row));
  return ok(next);
};
const refused = (status: number, message: string) => ({
  error: { message },
  response: { status, statusText: "Error" },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockPersona = persona("manager");
  mockParams = { segment: "weekPlan" };
  mockItems = [DOORS, PAINT, PIPES, TILES, STOCK, SCAFFOLD, CLEANUP];
  mockEntries = [
    attendance("a-minh", WORKER_MINH, TODAY),
    attendance("a-tuan", WORKER_TUAN, TODAY),
    // A day waiting for the manager is not attendance yet.
    attendance("a-minh-wed", WORKER_MINH, WED, "pending"),
  ];
  mockWorkers = WORKERS;
  mockListBroken = false;
  mockPatchFails = false;
  mockSeq = 0;
  mockStore.clear();

  // The same rules as app/application/labor/labor_week_plan_usecases.py, in small.
  mockGet.mockImplementation(async (path: string, options?: Call) => {
    if (path !== LIST)
      return answerGet(() => mockPersona, {
        entries: mockEntries,
        workers: mockWorkers,
      })(path, options as never);
    if (mockListBroken) return ok({});
    const { from, to } = options?.params?.query ?? {};
    return ok({
      items: mockItems.filter((row) =>
        row.entries.some((entry) => entry.date >= from && entry.date <= to),
      ),
      groups: ["Ốp lát"],
    });
  });
  mockPatch.mockImplementation(async (_path: string, options: Call) => {
    if (mockPatchFails) return refused(500, "boom");
    const row = find(options.params?.path?.item_id);
    if (!row) return refused(404, "Item not found");
    const next = { ...row, ...options.body } as WeekPlanItem;
    if (
      (next.status === "acceptable" || next.status === "not_achieved") &&
      !next.reason_code
    )
      return refused(400, "A reason is required for this rating");
    if (next.status === "unrated" || next.status === "achieved") {
      next.reason_code = null;
      next.reason_note = null;
    }
    return put(next);
  });
  mockPut.mockImplementation(async (_path: string, options: Call) => {
    const { item_id, day } = options.params?.path ?? {};
    const row = find(item_id);
    if (!row) return refused(404, "Item not found");
    const known = row.entries.some((entry) => entry.date === day);
    return put({
      ...row,
      entries: known
        ? row.entries.map((entry) =>
            entry.date === day ? { ...entry, ...options.body } : entry,
          )
        : [...row.entries, { ...entries(row.id, [day])[0], ...options.body }],
    });
  });
  mockPost.mockImplementation(async (path: string, options: Call) => {
    if (path === SHIFT) {
      const row = find(options.params?.path?.item_id);
      if (!row) return refused(404, "Item not found");
      const from = String(options.body?.from_date);
      return put({
        ...row,
        entries: row.entries.map((entry) =>
          entry.date >= from
            ? { ...entry, date: nextWorkingDay(entry.date) }
            : entry,
        ),
      });
    }
    mockSeq += 1;
    const body = options.body as Partial<WeekPlanItem> & {
      title: string;
      start_date: string;
    };
    const days: Day[] = [[body.start_date]];
    while (days.length < (body.planned_days ?? 1))
      days.push([nextWorkingDay(days[days.length - 1][0])]);
    const created = task(`t-new-${mockSeq}`, body.title, days, {
      ...body,
      position: 10 + mockSeq,
    });
    mockItems = [...mockItems, created];
    return {
      data: created,
      response: { status: 201, statusText: "Created" },
    };
  });
  mockDelete.mockImplementation(async (path: string, options: Call) => {
    const { item_id, day } = options.params?.path ?? {};
    if (path === ENTRY) {
      const row = find(item_id);
      if (!row) return refused(404, "Item not found");
      return put({
        ...row,
        entries: row.entries.filter((entry) => entry.date !== day),
      });
    }
    mockItems = mockItems.filter((row) => row.id !== item_id);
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
    // The chip of the plan floats over the plan only.
    expect(screen.queryByTestId("wp-owner-chip")).toBeNull();

    await fireEvent.press(screen.getByTestId("labor-tab-weekPlan"));
    expect(await screen.findByTestId("wp-summary")).toBeTruthy();
    expect(screen.getByTestId("labor-week-plan")).toBeTruthy();
    expect(screen.queryByTestId("labor-month")).toBeNull();
    // Nothing is typed in the page any more (the fields are in the sheets): it scrolls as
    // the other segments do.
    expect(
      screen.getByTestId("labor-scroll").props.keyboardShouldPersistTaps,
    ).toBeUndefined();
    expect(await screen.findByTestId("wp-owner-chip")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("labor-tab-calendar"));
    expect(screen.queryByTestId("wp-owner-chip")).toBeNull();
  });

  it("keeps the five segments on one line that scrolls, with a faded edge, on a 390 pt phone", async () => {
    mockParams = {};
    await renderWithProviders(<LaborTab />);
    await screen.findByTestId("labor-title");
    const layout = (width: number) => ({
      nativeEvent: { layout: { width, height: 20, x: 0, y: 0 } },
    });

    // iPhone 13: a 358 pt track; the five labels and their padding need 402 pt.
    await fireEvent(screen.getByTestId("labor-tab"), "layout", layout(358));
    const widths = [60, 68, 92, 66, 70];
    const names = ["overview", "calendar", "weekPlan", "workers", "payments"];
    for (const [index, name] of names.entries())
      await fireEvent(
        within(screen.getByTestId(`labor-tab-${name}`)).getByText(
          i18n.t(`labor.segments.${name}`),
        ),
        "layout",
        layout(widths[index]),
      );
    const scroller = screen.getByTestId("labor-tab-scroll");
    await fireEvent(scroller, "contentSizeChange", 402, 50);

    // Not wrapped onto a second line: one row, each label whole on its line.
    const content = StyleSheet.flatten(
      scroller.props.contentContainerStyle as never,
    ) as Record<string, unknown>;
    expect(content.flexWrap).toBeUndefined();
    expect(content.width).toBeUndefined();
    expect(scroller.props.horizontal).toBe(true);
    for (const name of names)
      expect(
        within(screen.getByTestId(`labor-tab-${name}`)).getByText(
          i18n.t(`labor.segments.${name}`),
        ).props.numberOfLines,
      ).toBe(1);
    // The cut edge fades, so the row shows it goes on; nothing is cut on the left yet.
    expect(screen.getByTestId("labor-tab-fade-right")).toBeTruthy();
    expect(screen.queryByTestId("labor-tab-fade-left")).toBeNull();

    await fireEvent.scroll(scroller, {
      nativeEvent: { contentOffset: { x: 44, y: 0 } },
    });
    expect(screen.queryByTestId("labor-tab-fade-right")).toBeNull();
    expect(screen.getByTestId("labor-tab-fade-left")).toBeTruthy();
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

describe("weekly plan · the week at a glance (manager)", () => {
  it("reads the week in one call and shows week 51", async () => {
    await openWeekPlan();

    expect(callsTo(mockGet, LIST)).toHaveLength(1);
    expect((callsTo(mockGet, LIST)[0][1] as Call).params).toEqual({
      path: { project_id: "p1" },
      query: { from: MON, to: SUN },
    });
    expect(screen.getByTestId("wp-week-number")).toHaveTextContent(
      vi("weekNumber", { week: 51 }),
    );
    expect(screen.getByTestId("wp-week-range")).toHaveTextContent(
      "14/12 – 19/12/2026",
    );
    // This week: said to a screen reader with the week, and there is no way "back" to offer.
    expect(screen.queryByTestId("wp-back-to-this-week")).toBeNull();
    expect(screen.getByTestId("wp-week").props.accessibilityLabel).toBe(
      `${vi("weekNumber", { week: 51 })}, 14/12 – 19/12/2026, ${vi("thisWeek")}`,
    );
    // No print on the phone, and no second view.
    expect(screen.queryByTestId("wp-view")).toBeNull();
    expect(screen.queryByText(/In hoặc lưu PDF|Xem để in/)).toBeNull();
  });

  it("counts the crew's tasks by rating, the late ones and the stars; the owner's tasks apart", async () => {
    await openWeekPlan();

    // Four site tasks: the two tasks of the owner are not work of the site.
    expect(screen.getByTestId("wp-task-total")).toHaveTextContent("4");
    expect(screen.getByTestId("wp-count-achieved")).toHaveTextContent(
      containing("1"),
    );
    expect(screen.getByTestId("wp-count-unrated")).toHaveTextContent(
      containing("3"),
    );
    for (const status of ["acceptable", "not_achieved", "skipped"])
      expect(screen.getByTestId(`wp-count-${status}`)).toHaveTextContent(
        containing("0"),
      );
    expect(screen.getByTestId("wp-count-delayed")).toHaveTextContent(
      vi("summary.delayed", { count: 1 }),
    );
    expect(screen.getByTestId("wp-count-stars")).toHaveTextContent(
      vi("summary.stars", { count: 1 }),
    );
    // The owner's tasks are behind the floating chip: one of the two is still to do.
    expect(screen.queryByTestId("wp-count-owner")).toBeNull();
    expect(screen.getByTestId("wp-owner-chip-count")).toHaveTextContent("1");
  });

  it("totals planned and done per unit, and never adds two units together", async () => {
    await openWeekPlan();

    // cửa 3/5; m² 46 + 12 against 40 + 12; m 0/10: three rows, never one sum.
    expect(screen.getByTestId("wp-unit-row-cửa")).toHaveTextContent(
      containing("3"),
    );
    expect(screen.getByTestId("wp-unit-row-cửa")).toHaveTextContent(
      containing("5"),
    );
    expect(screen.getByTestId("wp-unit-row-m²")).toHaveTextContent(
      containing("58"),
    );
    expect(screen.getByTestId("wp-unit-row-m²")).toHaveTextContent(
      containing("52"),
    );
    expect(screen.getByTestId("wp-unit-row-m")).toHaveTextContent(
      containing("10"),
    );

    // The line over the list spells out the day shown: today until a day is chosen.
    expect(screen.getByTestId(`wp-day-totals-${TODAY}`)).toHaveTextContent(
      "12 m²",
    );
    // Attendance is read only: two workers today, the pending day does not count.
    expect(screen.getByTestId(`wp-day-attendance-${TODAY}`)).toHaveTextContent(
      vi("attendance.present", { count: 2 }),
    );
    // Wednesday: 1 door and 24 m² are two figures.
    await fireEvent.press(screen.getByTestId(`wp-day-${WED}`));
    const wednesday = screen.getByTestId(`wp-day-totals-${WED}`);
    expect(wednesday).toHaveTextContent(containing("1 cửa"));
    expect(wednesday).toHaveTextContent(containing("24 m²"));
    expect(wednesday).not.toHaveTextContent(containing("25"));
    expect(screen.queryByTestId(`wp-day-attendance-${WED}`)).toBeNull();
    // Friday has a task and nothing to total yet: not "0".
    await fireEvent.press(screen.getByTestId(`wp-day-${FRI}`));
    expect(screen.queryByTestId(`wp-day-totals-${FRI}`)).toBeNull();
    // The whole week has no day's total at all.
    await showWeek();
    expect(screen.queryByTestId(/^wp-day-totals-/)).toBeNull();
    expect(screen.queryByTestId(/^wp-day-attendance-/)).toBeNull();
  });

  it("goes to another week from its top, and reads that week", async () => {
    const scrollTo = jest.fn();
    const spy = jest
      .spyOn(
        ScrollView.prototype as unknown as { scrollTo: () => void },
        "scrollTo",
      )
      .mockImplementation(scrollTo);
    try {
      await openWeekPlan();
      await fireEvent(screen.getByTestId("labor-week-bar"), "layout", {
        nativeEvent: { layout: { x: 0, y: 212, width: 358, height: 2400 } },
      });
      scrollTo.mockClear();

      await fireEvent.press(screen.getByTestId("wp-next-week"));

      expect(scrollTo).toHaveBeenCalledWith({ y: 212, animated: true });
      expect(await screen.findByTestId(`wp-task-${CLEANUP.id}`)).toBeTruthy();
      expect(screen.getByTestId("wp-week-number")).toHaveTextContent(
        vi("weekNumber", { week: 52 }),
      );
      expect(screen.queryByTestId(`wp-task-${DOORS.id}`)).toBeNull();
      expect(
        (callsTo(mockGet, LIST).at(-1)?.[1] as Call).params?.query,
      ).toEqual({ from: NEXT_MON, to: "2026-12-27" });

      scrollTo.mockClear();
      await fireEvent.press(screen.getByTestId("wp-back-to-this-week"));
      expect(scrollTo).toHaveBeenCalledWith({ y: 212, animated: true });
      // Back on today's tasks.
      expect(await screen.findByTestId(`wp-task-${PIPES.id}`)).toBeTruthy();
      expect(screen.getByTestId("wp-list-today")).toHaveTextContent(
        vi("days.today"),
      );
    } finally {
      spy.mockRestore();
    }
  });

  it("switches Sunday on for the week and remembers it on the phone; nothing asks to save the plan", async () => {
    const first = await openWeekPlan();
    expect(screen.queryByTestId(`wp-day-${SUN}`)).toBeNull();
    // Every change is saved as it is made: the mark says so, there is no button for it.
    expect(screen.getByTestId("wp-save-state").props.accessibilityLabel).toBe(
      vi("saving.saved"),
    );
    expect(screen.queryByTestId("wp-save-plan")).toBeNull();
    expect(screen.queryByText("Lưu kế hoạch")).toBeNull();

    await fireEvent.press(screen.getByTestId("wp-sunday"));
    expect(await screen.findByTestId(`wp-day-${SUN}`)).toBeTruthy();
    expect(screen.getByTestId("wp-week-range")).toHaveTextContent(
      "14/12 – 20/12/2026",
    );
    expect(JSON.parse(mockStore.get(sundayPrefsKey("p1")) ?? "{}")).toEqual({
      [MON]: true,
    });

    // Coming back to the tab later: the week still shows its Sunday.
    await first.unmount();
    await openWeekPlan();
    expect(await screen.findByTestId(`wp-day-${SUN}`)).toBeTruthy();
  });
});

describe("weekly plan · a task over several days (manager)", () => {
  it("shows total / planned with its unit, the days against the foreseen ones, and the late sentence", async () => {
    await openWeekPlan({ week: true });

    // The card: how far, how it was rated, the late sentence, what was logged today.
    expect(
      screen.getByTestId(`wp-progress-label-${DOORS.id}`),
    ).toHaveTextContent("3/5 cửa");
    expect(screen.getByTestId(`wp-bar-${DOORS.id}`)).toBeTruthy();
    expect(screen.getByTestId(`wp-status-${DOORS.id}`)).toHaveTextContent(
      vi("status.unrated"),
    );
    expect(screen.getByTestId(`wp-delay-${DOORS.id}`)).toHaveTextContent(
      "Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư",
    );
    // On time, or not started: no late label.
    expect(screen.queryByTestId(`wp-delay-${PAINT.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-delay-${PIPES.id}`)).toBeNull();
    expect(screen.getByTestId(`wp-logged-${TILES.id}`)).toHaveTextContent(
      vi("card.logged", { day: vi("days.today"), qty: "12 m²" }),
    );
    expect(screen.getByTestId(`wp-logged-${PIPES.id}`)).toHaveTextContent(
      vi("card.notLogged", { day: vi("days.today") }),
    );
    // The doors do not run today: their card says nothing of today.
    expect(screen.queryByTestId(`wp-logged-${DOORS.id}`)).toBeNull();
    // The group is a dot on the card, and named to a screen reader.
    expect(
      screen.getByTestId(`wp-task-${DOORS.id}`).props.accessibilityLabel,
    ).toContain(vi("group.doors"));
    // Nothing is typed on a card: no field, no rating button.
    expect(screen.queryByTestId(/^wp-qty-/)).toBeNull();
    expect(screen.queryByTestId(/^wp-rate-/)).toBeNull();

    // The sheet: the task in full, and one row per day with its quantity.
    await openTask(DOORS);
    const sheet = screen.getByTestId(`wp-detail-${DOORS.id}`);
    expect(sheet).toHaveTextContent(
      containing(vi("task.daysOfPlanned", { count: 3, planned: 2 })),
    );
    expect(
      screen.getByTestId(`wp-detail-progress-label-${DOORS.id}`),
    ).toHaveTextContent("3/5 cửa");
    expect(screen.getByTestId(`wp-detail-delay-${DOORS.id}`)).toHaveTextContent(
      "Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư",
    );
    expect(screen.getByTestId(`wp-detail-group-${DOORS.id}`)).toHaveTextContent(
      vi("group.doors"),
    );
    expect(screen.getByTestId(`wp-crew-${DOORS.id}`)).toBeTruthy();
    for (const day of [MON, TUE, WED])
      expect(screen.getByTestId(`wp-qty-${DOORS.id}-${day}`).props.value).toBe(
        "1",
      );
    expect(screen.queryByTestId(`wp-cell-${DOORS.id}-${TODAY}`)).toBeNull();

    // One sheet at a time. A group the project typed keeps its own name.
    await openTask(TILES);
    expect(screen.queryByTestId(`wp-detail-${DOORS.id}`)).toBeNull();
    expect(screen.getByTestId(`wp-detail-group-${TILES.id}`)).toHaveTextContent(
      "Ốp lát",
    );
  });

  it("draws the star only when more was done than planned", async () => {
    await openWeekPlan({ week: true });

    expect(
      screen.getByTestId(`wp-progress-label-${PAINT.id}`),
    ).toHaveTextContent("46/40 m²");
    expect(screen.getByTestId(`wp-star-${PAINT.id}`)).toBeTruthy();
    // Exactly the plan is not a star; under it neither.
    expect(
      screen.getByTestId(`wp-progress-label-${TILES.id}`),
    ).toHaveTextContent("12/12 m²");
    expect(screen.queryByTestId(`wp-star-${TILES.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-star-${DOORS.id}`)).toBeNull();
  });

  it("saves a quantity typed in a day's field once, when the field is left, and the total follows", async () => {
    await openWeekPlan();
    await openTask(PIPES);
    // The figure is a field with the decimal keypad: a tap on it types 4,5.
    expect(
      screen.getByTestId(`wp-qty-${PIPES.id}-${TODAY}`).props.keyboardType,
    ).toBe("decimal-pad");

    const field = screen.getByTestId(`wp-qty-${PIPES.id}-${TODAY}`);
    await fireEvent.changeText(field, "4");
    await fireEvent.changeText(field, "4,5");
    // Typing is not a request per digit.
    expect(mockPut).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(`wp-progress-label-${PIPES.id}`),
    ).toHaveTextContent("4,5/10 m");
    await fireEvent(field, "blur");

    await waitFor(() =>
      expect(bodiesOf(mockPut, ENTRY)).toEqual([{ qty_actual: 4.5 }]),
    );
    expect(pathOf(callsTo(mockPut, ENTRY)[0])).toEqual({
      project_id: "p1",
      item_id: PIPES.id,
      day: TODAY,
    });
    await waitFor(() =>
      expect(screen.getByTestId(`wp-day-totals-${TODAY}`)).toHaveTextContent(
        containing("4,5 m"),
      ),
    );
    // The app proposes no rating from the quantities.
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it("never sends something that is not a quantity", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    const field = screen.getByTestId(`wp-qty-${PIPES.id}-${TODAY}`);
    await fireEvent.changeText(field, "ba mét");
    await fireEvent(field, "blur");

    expect(mockPut).not.toHaveBeenCalled();
    expect(screen.getByTestId(`wp-qty-${PIPES.id}-${TODAY}`).props.value).toBe(
      "",
    );
  });

  it("says why a day was slow: one reason and a note", async () => {
    await openWeekPlan();
    await openTask(PIPES);
    expect(screen.queryByTestId(`wp-day-detail-${PIPES.id}`)).toBeNull();

    await fireEvent.press(screen.getByTestId(`wp-why-${PIPES.id}-${TODAY}`));
    expect(await screen.findByTestId(`wp-day-detail-${PIPES.id}`)).toBeTruthy();
    await fireEvent.press(
      screen.getByTestId(`wp-day-reason-${PIPES.id}-weather`),
    );
    const note = screen.getByTestId(`wp-day-reason-note-${PIPES.id}`);
    await fireEvent.changeText(note, "Mưa cả sáng");
    await fireEvent(note, "blur");

    await waitFor(() =>
      expect(bodiesOf(mockPut, ENTRY)).toEqual([
        { reason_code: "weather" },
        { reason_note: "Mưa cả sáng" },
      ]),
    );
    expect(screen.getByTestId(`wp-why-${PIPES.id}-${TODAY}`)).toHaveTextContent(
      vi("reason.weather"),
    );
  });

  it("adds the next day at once when that day is free", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    // Pipes run Thursday and Friday; Saturday holds no other task.
    await fireEvent.press(screen.getByTestId(`wp-add-day-${PIPES.id}`));

    await waitFor(() =>
      expect(callsTo(mockPut, ENTRY).map(pathOf)).toEqual([
        { project_id: "p1", item_id: PIPES.id, day: SAT },
      ]),
    );
    expect(screen.queryByTestId("wp-add-day-dialog")).toBeNull();
    expect(
      await screen.findByTestId(`wp-cell-${PIPES.id}-${SAT}`),
    ).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("asks once when the day has other tasks, and keeps both by default", async () => {
    await openWeekPlan();
    await openTask(DOORS);

    // Doors end Wednesday; Thursday already has the pipes and the tiles.
    await fireEvent.press(screen.getByTestId(`wp-add-day-${DOORS.id}`));
    expect(await screen.findByTestId("wp-add-day-dialog")).toBeTruthy();
    expect(screen.getByTestId("wp-add-day-conflict")).toHaveTextContent(
      containing(`${PIPES.title}, ${TILES.title}`),
    );
    expect(mockPut).not.toHaveBeenCalled();
    // One question for the whole day; "keep both" comes first.
    const choices = screen
      .getAllByTestId(/^wp-add-day-(keep|push|cancel)$/)
      .map((node) => node.props.testID);
    expect(choices[0]).toBe("wp-add-day-keep");

    await fireEvent.press(screen.getByTestId("wp-add-day-keep"));

    await waitFor(() =>
      expect(callsTo(mockPut, ENTRY).map(pathOf)).toEqual([
        { project_id: "p1", item_id: DOORS.id, day: TODAY },
      ]),
    );
    expect(callsTo(mockPost, SHIFT)).toHaveLength(0);
    await waitFor(() =>
      expect(screen.queryByTestId("wp-add-day-dialog")).toBeNull(),
    );
    expect(
      await screen.findByTestId(`wp-cell-${DOORS.id}-${TODAY}`),
    ).toBeTruthy();
    // The pipes stayed on Thursday: three tasks that day now.
    await fireEvent.press(screen.getByTestId(`wp-day-${TODAY}`));
    expect(screen.getByTestId(`wp-task-${PIPES.id}`)).toBeTruthy();
    expect(screen.getByTestId("wp-list-count")).toHaveTextContent(
      vi("days.tasks", { count: 3 }),
    );
  });

  it("pushes the other tasks one working day on when asked to", async () => {
    await openWeekPlan();
    await openTask(DOORS);

    await fireEvent.press(screen.getByTestId(`wp-add-day-${DOORS.id}`));
    await fireEvent.press(await screen.findByTestId("wp-add-day-push"));

    await waitFor(() => expect(callsTo(mockPut, ENTRY)).toHaveLength(1));
    expect(callsTo(mockPost, SHIFT).map(pathOf)).toEqual([
      { project_id: "p1", item_id: PIPES.id },
      { project_id: "p1", item_id: TILES.id },
    ]);
    expect(bodiesOf(mockPost, SHIFT)).toEqual([
      { from_date: TODAY },
      { from_date: TODAY },
    ]);
    // The pipes now run Friday and Saturday; the tiles moved to Friday.
    await waitFor(() =>
      expect(
        screen.getByTestId(`wp-day-${FRI}`).props.accessibilityLabel,
      ).toContain(vi("days.tasks", { count: 2 })),
    );
    await openTask(PIPES);
    expect(screen.getByTestId(`wp-cell-${PIPES.id}-${SAT}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-cell-${PIPES.id}-${TODAY}`)).toBeNull();
    await openTask(TILES);
    expect(screen.getByTestId(`wp-cell-${TILES.id}-${FRI}`)).toBeTruthy();
  });

  it("adds nothing when the question is cancelled", async () => {
    await openWeekPlan();
    await openTask(DOORS);

    await fireEvent.press(screen.getByTestId(`wp-add-day-${DOORS.id}`));
    await fireEvent.press(await screen.findByTestId("wp-add-day-cancel"));

    await waitFor(() =>
      expect(screen.queryByTestId("wp-add-day-dialog")).toBeNull(),
    );
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("takes an empty day off a task at once", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    await fireEvent.press(
      screen.getByTestId(`wp-remove-day-${PIPES.id}-${FRI}`),
    );

    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
    await waitFor(() =>
      expect(callsTo(mockDelete, ENTRY).map(pathOf)).toEqual([
        { project_id: "p1", item_id: PIPES.id, day: FRI },
      ]),
    );
    await waitFor(() =>
      expect(screen.queryByTestId(`wp-cell-${PIPES.id}-${FRI}`)).toBeNull(),
    );
    // A task keeps at least one day: the last one cannot be taken off.
    expect(
      screen.queryByTestId(`wp-remove-day-${PIPES.id}-${TODAY}`),
    ).toBeNull();
    await openTask(TILES);
    expect(
      screen.queryByTestId(`wp-remove-day-${TILES.id}-${TODAY}`),
    ).toBeNull();
  });
});

describe("weekly plan · taking off a day that has something logged (manager)", () => {
  const dayLabel = (day: string, dow: string) =>
    `${vi(`dow.long.${dow}`)} ${formatDayMonth(day)}`;

  it("asks first, naming the day and the quantity that would be lost", async () => {
    await openWeekPlan();
    await openTask(DOORS);

    await fireEvent.press(
      screen.getByTestId(`wp-remove-day-${DOORS.id}-${MON}`),
    );

    const dialog = await screen.findByTestId("confirm-dialog");
    expect(dialog).toHaveTextContent(
      containing(
        vi("task.removeDayConfirmTitle", { day: dayLabel(MON, "mon") }),
      ),
    );
    expect(dialog).toHaveTextContent(
      containing(
        vi("task.removeDayConfirmQty", { task: DOORS.title, qty: "1 cửa" }),
      ),
    );
    expect(screen.getByTestId("confirm-ok")).toHaveTextContent(
      vi("task.removeDayConfirm"),
    );
    expect(mockDelete).not.toHaveBeenCalled();

    // Cancelled: the day and its quantity stay.
    await fireEvent.press(screen.getByTestId("confirm-cancel"));
    await waitFor(() =>
      expect(screen.queryByTestId("confirm-dialog")).toBeNull(),
    );
    expect(mockDelete).not.toHaveBeenCalled();
    expect(screen.getByTestId(`wp-cell-${DOORS.id}-${MON}`)).toBeTruthy();

    // Confirmed: the day goes.
    await fireEvent.press(
      screen.getByTestId(`wp-remove-day-${DOORS.id}-${MON}`),
    );
    await fireEvent.press(await screen.findByTestId("confirm-ok"));
    await waitFor(() =>
      expect(callsTo(mockDelete, ENTRY).map(pathOf)).toEqual([
        { project_id: "p1", item_id: DOORS.id, day: MON },
      ]),
    );
    await waitFor(() =>
      expect(screen.queryByTestId(`wp-cell-${DOORS.id}-${MON}`)).toBeNull(),
    );
  });

  it("asks for a quantity of 0 too, and for a quantity just typed", async () => {
    mockItems = [
      ...mockItems,
      task("t-zero", "Trát tường", [[TODAY, 0], [FRI]], { unit: "m²" }),
    ];
    await openWeekPlan();
    await openTask({ id: "t-zero" });

    await fireEvent.press(screen.getByTestId(`wp-remove-day-t-zero-${TODAY}`));
    expect(await screen.findByTestId("confirm-dialog")).toHaveTextContent(
      containing("0 m²"),
    );
    await fireEvent.press(screen.getByTestId("confirm-cancel"));

    // Friday was empty when the week was read; 4 is typed on it, then × is pressed.
    const field = screen.getByTestId(`wp-qty-t-zero-${FRI}`);
    await fireEvent.changeText(field, "4");
    await fireEvent(field, "blur");
    await waitFor(() => expect(callsTo(mockPut, ENTRY)).toHaveLength(1));
    await fireEvent.press(screen.getByTestId(`wp-remove-day-t-zero-${FRI}`));
    expect(await screen.findByTestId("confirm-dialog")).toHaveTextContent(
      containing("4 m²"),
    );
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("asks when the day only has a reason or a note", async () => {
    mockItems = [
      ...mockItems,
      task("t-rain", "Đổ bê tông sân", [[TODAY, null, "weather"], [FRI]]),
    ];
    await openWeekPlan();
    await openTask({ id: "t-rain" });

    await fireEvent.press(screen.getByTestId(`wp-remove-day-t-rain-${TODAY}`));

    expect(await screen.findByTestId("confirm-dialog")).toHaveTextContent(
      containing(vi("task.removeDayConfirmNote", { task: "Đổ bê tông sân" })),
    );
    expect(mockDelete).not.toHaveBeenCalled();
  });
});

describe("weekly plan · rating a task by hand (manager)", () => {
  const pressed = (id: string, rating: string) =>
    screen.getByTestId(`wp-rate-${id}-${rating}`).props.accessibilityState;

  it("offers the four ratings, in order, on every task", async () => {
    await openWeekPlan();
    await openTask(TILES);

    const ratings = ["achieved", "acceptable", "not_achieved", "skipped"];
    expect(
      screen
        .getAllByTestId(new RegExp(`^wp-rate-${TILES.id}-[a-z_]+$`))
        .map((node) => String(node.props.testID).split("-").pop()),
    ).toEqual(ratings);
    for (const rating of ratings)
      expect(
        screen.getByTestId(`wp-rate-${TILES.id}-${rating}`),
      ).toHaveTextContent(vi(`status.${rating}`));
    // A task done exactly as planned is still not rated by the app.
    for (const rating of ratings)
      expect(pressed(TILES.id, rating)).toMatchObject({ selected: false });
    await openTask(PAINT);
    expect(pressed(PAINT.id, "achieved")).toMatchObject({ selected: true });
  });

  it("saves 'Đạt yêu cầu' as soon as it is tapped, and takes it back on a second tap", async () => {
    await openWeekPlan();
    await openTask(TILES);

    await fireEvent.press(screen.getByTestId(`wp-rate-${TILES.id}-achieved`));
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([
        { status: "achieved", reason_code: null, reason_note: null },
      ]),
    );
    expect(pathOf(callsTo(mockPatch, ITEM)[0])).toEqual({
      project_id: "p1",
      item_id: TILES.id,
    });
    await waitFor(() =>
      expect(screen.getByTestId("wp-count-achieved")).toHaveTextContent(
        containing("2"),
      ),
    );
    expect(pressed(TILES.id, "achieved")).toMatchObject({ selected: true });
    expect(screen.queryByTestId(`wp-rate-reason-${TILES.id}`)).toBeNull();

    await fireEvent.press(screen.getByTestId(`wp-rate-${TILES.id}-achieved`));
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)[1]).toEqual({
        status: "unrated",
        reason_code: null,
        reason_note: null,
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("wp-count-achieved")).toHaveTextContent(
        containing("1"),
      ),
    );
  });

  it.each(["acceptable", "not_achieved"] as const)(
    "saves '%s' only once a reason is chosen",
    async (rating) => {
      await openWeekPlan();
      await openTask(PIPES);

      await fireEvent.press(
        screen.getByTestId(`wp-rate-${PIPES.id}-${rating}`),
      );
      expect(
        await screen.findByTestId(`wp-rate-reason-${PIPES.id}`),
      ).toBeTruthy();
      expect(screen.getByTestId(`wp-rate-hint-${PIPES.id}`)).toHaveTextContent(
        vi("rating.reasonRequired", { rating: vi(`status.${rating}`) }),
      );
      // Nothing is saved without its reason.
      expect(mockPatch).not.toHaveBeenCalled();
      expect(screen.getByTestId(`wp-count-${rating}`)).toHaveTextContent(
        containing("0"),
      );

      await fireEvent.press(
        screen.getByTestId(`wp-rate-why-${PIPES.id}-labor`),
      );
      await waitFor(() =>
        expect(bodiesOf(mockPatch, ITEM)).toEqual([
          { status: rating, reason_code: "labor" },
        ]),
      );
      await waitFor(() =>
        expect(screen.getByTestId(`wp-count-${rating}`)).toHaveTextContent(
          containing("1"),
        ),
      );
      expect(screen.queryByTestId(`wp-rate-hint-${PIPES.id}`)).toBeNull();
    },
  );

  it("drops a rating that was pressed and then cancelled", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    await fireEvent.press(
      screen.getByTestId(`wp-rate-${PIPES.id}-not_achieved`),
    );
    await fireEvent.press(
      await screen.findByTestId(`wp-rate-cancel-${PIPES.id}`),
    );

    expect(screen.queryByTestId(`wp-rate-reason-${PIPES.id}`)).toBeNull();
    expect(pressed(PIPES.id, "not_achieved")).toMatchObject({
      selected: false,
    });
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it("asks for the note when the reason is 'Khác'", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    await fireEvent.press(screen.getByTestId(`wp-rate-${PIPES.id}-acceptable`));
    await fireEvent.press(
      await screen.findByTestId(`wp-rate-why-${PIPES.id}-other`),
    );
    const note = await screen.findByTestId(`wp-rate-other-${PIPES.id}`);
    expect(mockPatch).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(`wp-rate-save-${PIPES.id}`).props.accessibilityState,
    ).toMatchObject({ disabled: true });

    await fireEvent.changeText(note, "  Thiếu máy cắt  ");
    await fireEvent.press(screen.getByTestId(`wp-rate-save-${PIPES.id}`));

    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([
        {
          status: "acceptable",
          reason_code: "other",
          reason_note: "Thiếu máy cắt",
        },
      ]),
    );
  });

  it("saves 'Không làm' at once; its reason is optional", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    await fireEvent.press(screen.getByTestId(`wp-rate-${PIPES.id}-skipped`));
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([{ status: "skipped" }]),
    );
    expect(
      await screen.findByTestId(`wp-rate-reason-${PIPES.id}`),
    ).toHaveTextContent(containing(vi("rating.whySkipped")));
    expect(screen.queryByTestId(`wp-rate-hint-${PIPES.id}`)).toBeNull();
  });

  it("tells the user when a save fails and shows the server's version again", async () => {
    mockPatchFails = true;
    await openWeekPlan();
    await openTask(TILES);

    await fireEvent.press(screen.getByTestId(`wp-rate-${TILES.id}-achieved`));

    expect(await screen.findByTestId("toast-error")).toHaveTextContent(
      vi("errors.saveFailed"),
    );
    await waitFor(() =>
      expect(callsTo(mockGet, LIST).length).toBeGreaterThan(1),
    );
    await waitFor(() =>
      expect(pressed(TILES.id, "achieved")).toMatchObject({ selected: false }),
    );
    expect(screen.getByTestId("wp-count-achieved")).toHaveTextContent(
      containing("1"),
    );
  });
});

describe("weekly plan · Việc của tôi (manager)", () => {
  it("lists the owner's tasks apart, done or not done", async () => {
    await openWeekPlan();
    // The checklist is behind the chip that floats at the bottom.
    expect(screen.queryByTestId("wp-owner")).toBeNull();
    const chip = screen.getByTestId("wp-owner-chip");
    expect(chip.props.accessibilityLabel).toBe(
      vi("owner.chipOpenAria", { count: 1 }),
    );
    await fireEvent.press(chip);

    expect(screen.getByTestId("wp-owner")).toHaveTextContent(
      containing(vi("owner.title")),
    );
    expect(screen.getByTestId("wp-owner-count")).toHaveTextContent(
      vi("owner.count", { done: 1, total: 2 }),
    );
    expect(
      screen.getByTestId(`wp-owner-check-${STOCK.id}`).props.accessibilityState,
    ).toMatchObject({ checked: true });
    expect(
      screen.getByTestId(`wp-owner-check-${SCAFFOLD.id}`).props
        .accessibilityState,
    ).toMatchObject({ checked: false });
    // Not a card of the crew: no quantity, no four ratings.
    expect(screen.queryByTestId(`wp-task-${STOCK.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-rate-${SCAFFOLD.id}`)).toBeNull();
  });

  it("ticks a task done and back", async () => {
    await openWeekPlan();
    await fireEvent.press(screen.getByTestId("wp-owner-chip"));

    await fireEvent.press(screen.getByTestId(`wp-owner-check-${SCAFFOLD.id}`));
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([{ status: "achieved" }]),
    );
    await waitFor(() =>
      expect(screen.getByTestId("wp-owner-count")).toHaveTextContent(
        vi("owner.count", { done: 2, total: 2 }),
      ),
    );
    // The site's figures do not move.
    expect(screen.getByTestId("wp-count-achieved")).toHaveTextContent(
      containing("1"),
    );

    await fireEvent.press(screen.getByTestId(`wp-owner-check-${SCAFFOLD.id}`));
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)[1]).toEqual({ status: "unrated" }),
    );
  });

  it("adds a task of the owner on today", async () => {
    await openWeekPlan();
    await fireEvent.press(screen.getByTestId("wp-owner-chip"));
    expect(
      screen.getByTestId("wp-owner-add").props.accessibilityState,
    ).toMatchObject({ disabled: true });

    await fireEvent.changeText(
      screen.getByTestId("wp-owner-input"),
      "  Chuẩn bị xi măng  ",
    );
    await fireEvent.press(screen.getByTestId("wp-owner-add"));

    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)).toEqual([
        { title: "Chuẩn bị xi măng", start_date: TODAY, kind: "owner" },
      ]),
    );
    expect(
      await screen.findByTestId("wp-owner-task-t-new-1"),
    ).toHaveTextContent(containing("Chuẩn bị xi măng"));
    expect(screen.getByTestId("wp-owner-input").props.value).toBe("");
    expect(screen.getByTestId("wp-task-total")).toHaveTextContent("4");
  });
});

describe("weekly plan · the task form (manager)", () => {
  it("creates a task with its group, quantity, unit, days and workers, with one button", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId("wp-new-task"));
    expect(await screen.findByTestId("wp-form-heading")).toHaveTextContent(
      vi("form.createTitle"),
    );
    // The default groups, then the project's own; the units offered.
    for (const group of [
      "doors",
      "plumbing_electric",
      "paint",
      "finishing",
      "other",
      "Ốp lát",
    ])
      expect(screen.getByTestId(`wp-form-group-${group}`)).toBeTruthy();
    for (const unit of ["cái", "m", "m²", "m³", "ca", "giờ", "bộ"])
      expect(screen.getByTestId(`wp-form-unit-${unit}`)).toBeTruthy();

    // Without a name nothing is sent.
    await fireEvent.press(screen.getByTestId("wp-form-submit"));
    expect(await screen.findByText(vi("form.errors.title"))).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();

    await fireEvent.changeText(
      screen.getByTestId("wp-form-title"),
      "Trát tường ban công",
    );
    await fireEvent.press(screen.getByTestId("wp-form-group-finishing"));
    await fireEvent.changeText(screen.getByTestId("wp-form-qty"), "18,5");
    await fireEvent.press(screen.getByTestId("wp-form-unit-m²"));
    expect(screen.getByTestId("wp-form-unit").props.value).toBe("m²");
    await fireEvent.changeText(screen.getByTestId("wp-form-days"), "2");
    await fireEvent.press(
      screen.getByTestId(`wp-form-worker-${WORKER_TUAN.id}`),
    );
    // Nothing is sent while the form is filled.
    expect(mockPost).not.toHaveBeenCalled();
    // One button saves; there is no second "Xong".
    expect(screen.queryByTestId("wp-sheet-done")).toBeNull();
    expect(screen.queryByText("Xong")).toBeNull();

    await fireEvent.press(screen.getByTestId("wp-form-submit"));

    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)).toEqual([
        {
          title: "Trát tường ban công",
          start_date: TODAY,
          kind: "site",
          group: "finishing",
          planned_days: 2,
          qty_planned: 18.5,
          unit: "m²",
          worker_ids: [WORKER_TUAN.id],
        },
      ]),
    );
    expect(await screen.findByTestId("wp-task-t-new-1")).toBeTruthy();
    expect(screen.getByTestId("wp-progress-label-t-new-1")).toHaveTextContent(
      "0/18,5 m²",
    );
    // One row per foreseen day, in the task's sheet.
    await openTask({ id: "t-new-1" });
    expect(screen.getByTestId(`wp-cell-t-new-1-${TODAY}`)).toBeTruthy();
    expect(screen.getByTestId(`wp-cell-t-new-1-${FRI}`)).toBeTruthy();
    expect(screen.getByTestId("wp-task-total")).toHaveTextContent("5");
  });

  it("takes a unit typed freely and a group typed freely", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId("wp-new-task"));
    await fireEvent.changeText(
      await screen.findByTestId("wp-form-title"),
      "Đổ bê tông sân",
    );
    await fireEvent.press(screen.getByTestId("wp-form-group-add"));
    await fireEvent.changeText(
      await screen.findByTestId("wp-form-group-input"),
      "Bê tông",
    );
    await fireEvent.press(screen.getByTestId("wp-form-group-confirm"));
    expect(
      screen.getByTestId("wp-form-group-Bê tông").props.accessibilityState,
    ).toMatchObject({ selected: true });
    await fireEvent.changeText(screen.getByTestId("wp-form-qty"), "3");
    await fireEvent.changeText(screen.getByTestId("wp-form-unit"), "xe");
    await fireEvent.press(screen.getByTestId("wp-form-submit"));

    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)[0]).toMatchObject({
        group: "Bê tông",
        qty_planned: 3,
        unit: "xe",
        planned_days: null,
      }),
    );
  });

  it("refuses a quantity or a number of days that makes no sense", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId("wp-new-task"));
    await fireEvent.changeText(
      await screen.findByTestId("wp-form-title"),
      "Việc thử",
    );
    await fireEvent.changeText(screen.getByTestId("wp-form-qty"), "-2");
    await fireEvent.changeText(screen.getByTestId("wp-form-days"), "0");
    await fireEvent.press(screen.getByTestId("wp-form-submit"));

    expect(await screen.findByText(vi("form.errors.qty"))).toBeTruthy();
    expect(screen.getByText(vi("form.errors.days"))).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("changes a task with one request, when its button is pressed", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    await fireEvent.press(screen.getByTestId(`wp-task-edit-${PIPES.id}`));
    expect(await screen.findByTestId("wp-form-heading")).toHaveTextContent(
      vi("form.editTitle"),
    );
    // The kind of a task does not change once it exists.
    expect(screen.queryByTestId("wp-form-kind")).toBeNull();
    expect(screen.getByTestId("wp-form-title").props.value).toBe(PIPES.title);
    expect(screen.getByTestId("wp-form-qty").props.value).toBe("10");

    await fireEvent.changeText(screen.getByTestId("wp-form-qty"), "12");
    expect(mockPatch).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("wp-form-submit"));

    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM)).toEqual([
        {
          title: PIPES.title,
          start_date: TODAY,
          group: "plumbing_electric",
          planned_days: 2,
          qty_planned: 12,
          unit: "m",
          worker_ids: [],
        },
      ]),
    );
    await waitFor(() =>
      expect(
        screen.getByTestId(`wp-progress-label-${PIPES.id}`),
      ).toHaveTextContent("0/12 m"),
    );
  });

  it("deletes a task nothing was logged on at once", async () => {
    mockItems = [...mockItems, task("t-bare", "Việc chưa ghi gì", [[FRI]])];
    await openWeekPlan();
    await openTask({ id: "t-bare" });

    await fireEvent.press(screen.getByTestId("wp-task-edit-t-bare"));
    await fireEvent.press(await screen.findByTestId("wp-form-delete"));

    expect(screen.queryByTestId("confirm-ok")).toBeNull();
    await waitFor(() =>
      expect(callsTo(mockDelete, ITEM).map(pathOf)).toEqual([
        { project_id: "p1", item_id: "t-bare" },
      ]),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("wp-task-t-bare")).toBeNull(),
    );
  });

  it("asks before deleting a task that has something logged", async () => {
    await openWeekPlan();
    await openTask(DOORS);

    await fireEvent.press(screen.getByTestId(`wp-task-edit-${DOORS.id}`));
    await fireEvent.press(await screen.findByTestId("wp-form-delete"));
    expect(await screen.findByTestId("confirm-ok")).toBeTruthy();
    // 1 + 1 + 1 doors were logged: the question says how much goes with the task.
    expect(screen.getByTestId("confirm-dialog")).toHaveTextContent(
      containing(vi("form.confirmDeleteQty", { qty: "3 cửa" })),
    );
    expect(mockDelete).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("confirm-cancel"));
    expect(mockDelete).not.toHaveBeenCalled();
    expect(screen.getByTestId(`wp-task-${DOORS.id}`)).toBeTruthy();

    await fireEvent.press(screen.getByTestId("wp-form-delete"));
    await fireEvent.press(await screen.findByTestId("confirm-ok"));
    await waitFor(() => expect(callsTo(mockDelete, ITEM)).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByTestId(`wp-task-${DOORS.id}`)).toBeNull(),
    );
  });
});

describe("weekly plan · read only (pay visible, project:manage_labor denied)", () => {
  beforeEach(() => {
    mockPersona = persona("manager", { deny: ["project:manage_labor"] });
    mockItems = mockItems.map((row) =>
      row.id === PIPES.id
        ? { ...row, status: "not_achieved", reason_code: "labor" }
        : row,
    );
  });

  it("shows the plan without anything that writes", async () => {
    await openWeekPlan({ week: true });

    // The right is denied on the project row, which answers after the session's own list.
    expect(await screen.findByTestId("wp-read-only")).toHaveTextContent(
      vi("readOnly"),
    );
    expect(screen.getByTestId("wp-task-total")).toHaveTextContent("4");
    expect(
      screen.getByTestId(`wp-progress-label-${DOORS.id}`),
    ).toHaveTextContent("3/5 cửa");
    expect(screen.getByTestId(`wp-delay-${DOORS.id}`)).toBeTruthy();
    expect(screen.getByTestId(`wp-star-${PAINT.id}`)).toBeTruthy();

    // The rating is a mark with its reason, not buttons; the quantities are text.
    expect(screen.getByTestId(`wp-status-${PIPES.id}`)).toHaveTextContent(
      vi("status.not_achieved"),
    );
    // A card opens the same sheet, to read: the rating's reason, each day's quantity.
    for (const item of [PIPES, PAINT, TILES, DOORS]) {
      await openTask(item);
      expect(screen.queryByTestId(`wp-rate-${item.id}`)).toBeNull();
      expect(screen.queryByTestId(`wp-task-edit-${item.id}`)).toBeNull();
      expect(screen.queryByTestId(`wp-task-delete-${item.id}`)).toBeNull();
      expect(screen.queryByTestId(`wp-add-day-${item.id}`)).toBeNull();
      expect(screen.queryByTestId(/^wp-(qty|minus|plus)-t-/)).toBeNull();
      if (item.id === PIPES.id) {
        expect(
          screen.getByTestId(`wp-rating-reason-${PIPES.id}`),
        ).toHaveTextContent(containing(vi("reason.labor")));
        expect(
          screen.getByTestId(`wp-detail-status-${PIPES.id}`),
        ).toHaveTextContent(vi("status.not_achieved"));
      }
    }
    expect(
      screen.getByTestId(`wp-qty-read-${DOORS.id}-${MON}`),
    ).toHaveTextContent("1 cửa");
    expect(screen.queryByTestId(`wp-remove-day-${DOORS.id}-${MON}`)).toBeNull();
    expect(screen.queryByTestId("wp-new-task")).toBeNull();
    expect(screen.queryByTestId("wp-sunday")).toBeNull();
    expect(screen.queryByTestId("wp-save-state")).toBeNull();

    // The owner's checklist is read too: no tick, no field, no delete.
    await fireEvent.press(screen.getByTestId("wp-owner-chip"));
    expect(screen.getByTestId(`wp-owner-task-${STOCK.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-owner-check-${STOCK.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-owner-delete-${STOCK.id}`)).toBeNull();
    expect(screen.queryByTestId("wp-owner-input")).toBeNull();
  });

  it("opens a day's reason to read it, and writes nothing", async () => {
    await openWeekPlan();
    await screen.findByTestId("wp-read-only");
    await openTask(DOORS);

    // Only a day with something to read can be opened.
    expect(screen.queryByTestId(`wp-why-${DOORS.id}-${MON}`)).toBeNull();
    await fireEvent.press(screen.getByTestId(`wp-why-${DOORS.id}-${WED}`));
    expect(
      await screen.findByTestId(`wp-day-detail-${DOORS.id}`),
    ).toHaveTextContent(containing(vi("reason.materials")));
    expect(
      screen.queryByTestId(`wp-day-reason-${DOORS.id}-materials`),
    ).toBeNull();
    expect(screen.queryByTestId(`wp-day-note-${DOORS.id}`)).toBeNull();

    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });
});

describe("weekly plan · a plain member (no labor or pay access, linked to no worker)", () => {
  beforeEach(() => {
    mockPersona = persona("manager", {
      deny: ["project:manage_labor", "project:view_pay"],
    });
    // What the backend answers a member: no worker, no attendance.
    mockWorkers = [];
    mockEntries = [];
    mockParams = {};
  });

  async function openAsMember() {
    const rendered = await renderWithProviders(
      <ToastProvider>
        <LaborTab />
      </ToastProvider>,
    );
    await screen.findByTestId("wp-summary");
    await waitFor(() => expect(rendered.queryClient.isFetching()).toBe(0));
    await showWeek();
    return rendered;
  }

  it("opens on the weekly plan, to read only, instead of the reserved card", async () => {
    await openAsMember();

    expect(screen.queryByTestId("restricted-area")).toBeNull();
    expect(screen.getByTestId("labor-title")).toBeTruthy();
    expect(screen.getByTestId("wp-read-only")).toHaveTextContent(
      vi("readOnly"),
    );
    // The week bar is pinned for a member as for a manager.
    const page = screen.getByTestId("labor-member-scroll");
    expect(page.props.stickyHeaderIndices).toEqual(WEEK_PLAN_BAR_STICKY);
    expect(
      within(screen.getByTestId("labor-week-bar")).getByTestId("wp-day-strip"),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId("labor-week-plan")).queryByTestId("wp-bar"),
    ).toBeNull();
    expect(callsTo(mockGet, LIST)).toHaveLength(1);
    expect(
      screen.getByTestId(`wp-progress-label-${DOORS.id}`),
    ).toHaveTextContent("3/5 cửa");

    // Nothing that writes: no field, no rating, no add, no delete, no "Việc của tôi" editing.
    for (const item of [PAINT, PIPES, TILES, DOORS]) {
      await openTask(item);
      expect(screen.queryByTestId(`wp-rate-${item.id}`)).toBeNull();
      expect(screen.queryByTestId(`wp-task-edit-${item.id}`)).toBeNull();
      expect(screen.queryByTestId(`wp-task-delete-${item.id}`)).toBeNull();
      expect(screen.queryByTestId(`wp-add-day-${item.id}`)).toBeNull();
      expect(screen.queryByTestId(/^wp-(qty|minus|plus)-t-/)).toBeNull();
    }
    expect(
      screen.getByTestId(`wp-qty-read-${DOORS.id}-${MON}`),
    ).toHaveTextContent("1 cửa");
    expect(screen.queryByTestId(`wp-remove-day-${DOORS.id}-${MON}`)).toBeNull();
    expect(screen.queryByTestId("wp-new-task")).toBeNull();
    expect(screen.queryByTestId("wp-sunday")).toBeNull();
    await fireEvent.press(screen.getByTestId("wp-owner-chip"));
    expect(screen.getByTestId(`wp-owner-task-${STOCK.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-owner-check-${STOCK.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-owner-delete-${STOCK.id}`)).toBeNull();
    expect(screen.queryByTestId("wp-owner-input")).toBeNull();

    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockPost).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("names no worker and asks for no attendance, pay or roster of the site", async () => {
    // Even if a roster were answered, the member's plan does not read names from it.
    mockWorkers = WORKERS.map((worker) => ({ ...worker, user_id: null }));
    await openAsMember();
    await openTask(DOORS);

    expect(
      screen.getByTestId(`wp-crew-${DOORS.id}`).props.accessibilityLabel,
    ).toBe(vi("task.crewCountAria", { count: 1 }));
    expect(screen.queryByText(containing(WORKER_MINH.name))).toBeNull();
    expect(screen.queryByTestId(`wp-day-attendance-${TODAY}`)).toBeNull();
    const asked = mockGet.mock.calls.map(([path]) => String(path));
    for (const reserved of [
      "labor-entries",
      "labor-summary",
      "labor-payments",
      "invoices",
      "labor-activities",
      "labor-day-descriptions",
    ])
      expect(asked.filter((path) => path.includes(reserved))).toEqual([]);
  });

  it("keeps every other labor segment reserved to managers", async () => {
    await openAsMember();

    expect(screen.queryByTestId("labor-tab-overview")).toBeNull();
    for (const locked of ["calendar", "workers", "payments"]) {
      await fireEvent.press(screen.getByTestId(`labor-tab-${locked}`));
      expect(await screen.findByTestId("restricted-area")).toHaveTextContent(
        containing(i18n.t("labor.restricted.title")),
      );
      expect(screen.queryByTestId("week-plan")).toBeNull();
    }
    expect(screen.queryByTestId("labor-export")).toBeNull();
    expect(screen.queryByTestId("workers-add")).toBeNull();

    await fireEvent.press(screen.getByTestId("labor-tab-weekPlan"));
    expect(await screen.findByTestId("week-plan")).toBeTruthy();
    expect(screen.queryByTestId("restricted-area")).toBeNull();
  });
});

describe("weekly plan · an answer that cannot be read", () => {
  it("says the plan did not load instead of drawing an empty week, and retries", async () => {
    mockListBroken = true;
    await renderWithProviders(<LaborTab />);

    expect(await screen.findByTestId("wp-load-failed")).toHaveTextContent(
      containing(vi("errors.loadFailed")),
    );
    expect(screen.queryByTestId("wp-summary")).toBeNull();

    mockListBroken = false;
    await fireEvent.press(screen.getByText(i18n.t("common.retry")));
    expect(await screen.findByTestId("wp-summary")).toBeTruthy();
  });

  it("does not draw an answer in the shape of before v2 (one job per day) as tasks", async () => {
    mockGet.mockImplementation(async (path: string, options?: Call) =>
      path === LIST
        ? ok({
            items: [
              { id: "old-1", date: TODAY, planned: "Lắp cửa", status: "done" },
            ],
          })
        : answerGet(() => mockPersona, {
            entries: mockEntries,
            workers: WORKERS,
          })(path, options as never),
    );
    await renderWithProviders(<LaborTab />);

    expect(await screen.findByTestId("wp-load-failed")).toBeTruthy();
    expect(screen.queryByTestId("wp-summary")).toBeNull();
  });
});

const SITE = [DOORS.id, PAINT.id, PIPES.id, TILES.id];
/** Thursday's tasks: what the plan opens on. */
const ON_TODAY = [PIPES.id, TILES.id];
const shown = () =>
  screen
    .queryAllByTestId(/^wp-task-t-[a-z0-9-]+$/)
    .map((node) => String(node.props.testID).replace("wp-task-", ""));
const selected = (testID: string) =>
  screen.getByTestId(testID).props.accessibilityState?.selected;
const flat = (testID: string) =>
  (StyleSheet.flatten(screen.getByTestId(testID).props.style) ?? {}) as Record<
    string,
    unknown
  >;

describe("weekly plan · one day at a time", () => {
  const dots = (day: string) =>
    screen.queryAllByTestId(`wp-day-dot-${day}`).length;
  const touch = (pageX: number, pageY: number) => ({
    nativeEvent: { pageX, pageY },
  });
  async function swipe(dx: number, dy = 0) {
    const list = screen.getByTestId("wp-list");
    await fireEvent(list, "touchStart", touch(200, 400));
    await fireEvent(list, "responderRelease", touch(200 + dx, 400 + dy));
  }

  it("opens on today: the summary, the strip, then today's tasks only", async () => {
    await openWeekPlan();

    // The day's name is the same length on any day; "Hôm nay" is said on the line under it.
    expect(screen.getByTestId("wp-list-title")).toHaveTextContent(
      `${vi("dow.long.thu")} ${formatDayMonth(TODAY)}`,
    );
    expect(screen.getByTestId("wp-list-today")).toHaveTextContent(
      vi("days.today"),
    );
    expect(screen.getByTestId("wp-list-count")).toHaveTextContent(
      vi("days.tasks", { count: 2 }),
    );
    expect(shown()).toEqual(ON_TODAY);
    expect(selected(`wp-day-${TODAY}`)).toBe(true);
    expect(selected(`wp-day-${WED}`)).toBe(false);
    expect(screen.getByTestId("wp-all-week").props.accessibilityState).toEqual({
      checked: false,
    });
    // What was logged on the day shown.
    expect(screen.getByTestId(`wp-logged-${TILES.id}`)).toHaveTextContent(
      vi("card.logged", { day: vi("days.today"), qty: "12 m²" }),
    );
    // The first screen is for reading: everything typed is in a task's sheet.
    expect(screen.queryByTestId(/^wp-detail-/)).toBeNull();
    expect(screen.queryByTestId(/^wp-qty-/)).toBeNull();
    expect(screen.queryByTestId("wp-owner")).toBeNull();
  });

  it("draws one dot per task on each day, and says the count to a screen reader", async () => {
    await openWeekPlan();

    // Mon: doors. Tue, Wed: doors and paint. Thu: pipes and tiles. Fri: pipes. Sat: none.
    expect([MON, TUE, WED, TODAY, FRI, SAT].map(dots)).toEqual([
      1, 2, 2, 2, 1, 0,
    ]);
    const tile = screen.getByTestId(`wp-day-${TODAY}`);
    expect(tile.props.accessibilityRole).toBe("button");
    expect(tile.props.accessibilityLabel).toBe(
      [
        `${vi("dow.long.thu")} ${formatDayMonth(TODAY)}`,
        vi("days.today"),
        vi("days.tasks", { count: 2 }),
      ].join(", "),
    );
    expect(
      screen.getByTestId(`wp-day-${SAT}`).props.accessibilityLabel,
    ).toContain(vi("days.noTasks"));
    // Today is marked by more than its colour: a thick top edge.
    expect(flat(`wp-day-${TODAY}`).borderTopWidth).toBe(3);
    expect(flat(`wp-day-${WED}`).borderTopWidth).toBe(1);
  });

  it("writes a figure instead of dots from five tasks on a day", async () => {
    mockItems = [
      ...mockItems,
      ...[1, 2, 3].map((n) => task(`t-extra-${n}`, `Việc ${n}`, [[TODAY]])),
    ];
    await openWeekPlan();

    expect(dots(TODAY)).toBe(0);
    expect(screen.getByTestId(`wp-day-count-${TODAY}`)).toHaveTextContent("5");
    expect(dots(FRI)).toBe(1);
  });

  it("lists another day's tasks when its tile is tapped", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId(`wp-day-${WED}`));

    expect(selected(`wp-day-${WED}`)).toBe(true);
    expect(selected(`wp-day-${TODAY}`)).toBe(false);
    expect(shown()).toEqual([DOORS.id, PAINT.id]);
    expect(screen.getByTestId("wp-list-title")).toHaveTextContent(
      `${vi("dow.long.wed")} ${formatDayMonth(WED)}`,
    );
    // The cards speak of the day shown.
    expect(screen.getByTestId(`wp-logged-${PAINT.id}`)).toHaveTextContent(
      vi("card.logged", { day: vi("dow.short.wed"), qty: "24 m²" }),
    );

    // A day without a task says so, and how to see the rest.
    await fireEvent.press(screen.getByTestId(`wp-day-${SAT}`));
    expect(shown()).toEqual([]);
    expect(screen.getByTestId("wp-day-empty")).toHaveTextContent(
      containing(vi("list.dayEmpty")),
    );
    expect(screen.queryByTestId("wp-empty")).toBeNull();
    expect(screen.getByTestId("wp-list-count")).toHaveTextContent(
      vi("days.noTasks"),
    );
    // Nothing was read again or sent.
    expect(callsTo(mockGet, LIST)).toHaveLength(1);
  });

  it("goes to the next day on a swipe to the left, to the day before on a swipe to the right", async () => {
    await openWeekPlan();

    await swipe(-90);
    expect(selected(`wp-day-${FRI}`)).toBe(true);
    expect(shown()).toEqual([PIPES.id]);

    await swipe(120, 14);
    await swipe(120);
    expect(selected(`wp-day-${WED}`)).toBe(true);
    expect(shown()).toEqual([DOORS.id, PAINT.id]);

    // Too short, or a scroll of the page: the day stays.
    await swipe(-30);
    await swipe(-70, 90);
    expect(selected(`wp-day-${WED}`)).toBe(true);
  });

  it("stops at either end of the week, and takes a sideways finger from the card under it", async () => {
    await openWeekPlan();
    await fireEvent.press(screen.getByTestId(`wp-day-${MON}`));

    await swipe(150);
    expect(selected(`wp-day-${MON}`)).toBe(true);
    await fireEvent.press(screen.getByTestId(`wp-day-${SAT}`));
    await swipe(-150);
    expect(selected(`wp-day-${SAT}`)).toBe(true);
    expect(screen.getByTestId("wp-week-number")).toHaveTextContent(
      vi("weekNumber", { week: 51 }),
    );

    const list = screen.getByTestId("wp-list");
    await fireEvent(list, "touchStart", touch(200, 400));
    // Sideways: the list takes the finger, so the card is not pressed. Down: the page scrolls.
    expect(list.props.onMoveShouldSetResponderCapture(touch(170, 404))).toBe(
      true,
    );
    expect(screen.queryByTestId(/^wp-detail-/)).toBeNull();
  });

  it("never takes a finger that scrolls the page: up or down first is a scroll until it lifts", async () => {
    await openWeekPlan();
    const list = screen.getByTestId("wp-list");
    const claims = (pageX: number, pageY: number) =>
      list.props.onMoveShouldSetResponderCapture(touch(pageX, pageY));

    // A slow scroll, and a fast flick whose first sample is already far down.
    await fireEvent(list, "touchStart", touch(200, 400));
    expect(claims(196, 440)).toBe(false);
    await fireEvent(list, "touchStart", touch(200, 400));
    expect(claims(205, 280)).toBe(false);

    // A flick that starts with a hook: once it has gone up or down by more than the limit
    // it stays a scroll, however far it then goes sideways.
    await fireEvent(list, "touchStart", touch(200, 400));
    expect(claims(200 - 8, 400 + SWIPE_FAIL_DY + 1)).toBe(false);
    expect(claims(200 - 90, 400 + SWIPE_FAIL_DY + 2)).toBe(false);
    expect(claims(200 - 140, 400)).toBe(false);

    // Sideways, but not clearly more than up or down: not taken.
    await fireEvent(list, "touchStart", touch(200, 400));
    expect(claims(200 - SWIPE_CLAIM_DX - 1, 400 + 9)).toBe(false);
    // Not far enough sideways yet: the card under the finger keeps it.
    await fireEvent(list, "touchStart", touch(200, 400));
    expect(claims(200 - SWIPE_CLAIM_DX, 400)).toBe(false);
    expect(claims(200 - SWIPE_CLAIM_DX - 1, 400 + 2)).toBe(true);

    // The page that starts to scroll takes the finger back, and the day stays.
    expect(list.props.onResponderTerminationRequest()).toBe(true);
    await fireEvent(list, "responderTerminate", touch(100, 400));
    expect(claims(100, 400)).toBe(false);
    expect(selected(`wp-day-${TODAY}`)).toBe(true);
    // The next touch is judged afresh.
    await swipe(-90);
    expect(selected(`wp-day-${FRI}`)).toBe(true);
  });

  it("lists every task of the week with 'Cả tuần', and comes back to the day", async () => {
    await openWeekPlan();
    const toggle = screen.getByTestId("wp-all-week");
    expect(toggle.props.accessibilityRole).toBe("switch");
    expect(toggle).toHaveTextContent(vi("list.allWeek"));
    expect(flat("wp-all-week").minHeight).toBeGreaterThanOrEqual(44);

    await fireEvent.press(toggle);

    expect(shown()).toEqual(SITE);
    expect(screen.getByTestId("wp-all-week").props.accessibilityState).toEqual({
      checked: true,
    });
    expect(screen.getByTestId("wp-list-title")).toHaveTextContent(
      vi("list.allWeek"),
    );
    expect(screen.getByTestId("wp-list-count")).toHaveTextContent(
      vi("days.tasks", { count: 4 }),
    );
    // No day is the one shown; a swipe changes nothing.
    for (const day of [MON, TUE, WED, TODAY, FRI, SAT])
      expect(selected(`wp-day-${day}`)).toBe(false);
    expect(screen.getByTestId("wp-list").props.onTouchStart).toBeUndefined();

    await fireEvent.press(screen.getByTestId("wp-all-week"));
    expect(shown()).toEqual(ON_TODAY);
    expect(selected(`wp-day-${TODAY}`)).toBe(true);

    // A day tapped from the whole week is that day.
    await fireEvent.press(screen.getByTestId("wp-all-week"));
    await fireEvent.press(screen.getByTestId(`wp-day-${TUE}`));
    expect(shown()).toEqual([DOORS.id, PAINT.id]);
    expect(screen.getByTestId("wp-all-week").props.accessibilityState).toEqual({
      checked: false,
    });
  });

  it("keeps the days on one line that scrolls, each tile a touch target", async () => {
    await openWeekPlan();

    const strip = screen.getByTestId("wp-day-strip");
    expect(strip.props.horizontal).toBe(true);
    expect(strip.props.accessibilityLabel).toBe(vi("days.title"));
    for (const day of [MON, TUE, WED, TODAY, FRI, SAT]) {
      const style = flat(`wp-day-${day}`);
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
      expect(style.minWidth).toBeGreaterThanOrEqual(44);
      expect(style.flexGrow).toBe(1);
      expect(style.height).toBeUndefined();
      expect(style.width).toBeUndefined();
    }
  });

  it("starts a task added from a day on that day", async () => {
    await openWeekPlan();
    await fireEvent.press(screen.getByTestId(`wp-day-${TUE}`));

    await fireEvent.press(screen.getByTestId("wp-new-task"));
    await fireEvent.changeText(
      await screen.findByTestId("wp-form-title"),
      "Chống thấm sân thượng",
    );
    await fireEvent.press(screen.getByTestId("wp-form-submit"));

    await waitFor(() =>
      expect(bodiesOf(mockPost, LIST)[0]).toMatchObject({
        title: "Chống thấm sân thượng",
        start_date: TUE,
      }),
    );
    // It joins Tuesday's list.
    expect(await screen.findByTestId("wp-task-t-new-1")).toBeTruthy();
    expect(shown()).toEqual([DOORS.id, PAINT.id, "t-new-1"]);
  });

  it("opens another week on its first day", async () => {
    await openWeekPlan();
    await fireEvent.press(screen.getByTestId(`wp-day-${WED}`));

    await fireEvent.press(screen.getByTestId("wp-next-week"));

    expect(await screen.findByTestId(`wp-task-${CLEANUP.id}`)).toBeTruthy();
    expect(selected(`wp-day-${NEXT_MON}`)).toBe(true);
    expect(screen.getByTestId("wp-list-title")).toHaveTextContent(
      `${vi("dow.long.mon")} ${formatDayMonth(NEXT_MON)}`,
    );
  });
});

describe("weekly plan · the task sheet and its stepper (manager)", () => {
  it("makes a card one button that opens the task's sheet", async () => {
    await openWeekPlan();

    const card = screen.getByTestId(`wp-task-${PIPES.id}`);
    expect(card.props.accessibilityRole).toBe("button");
    expect(card.props.accessibilityHint).toBe(vi("card.openHint"));
    for (const part of [
      PIPES.title,
      vi("group.plumbing_electric"),
      vi("status.unrated"),
      vi("task.progressAria", { label: "0/10 m" }),
    ])
      expect(card.props.accessibilityLabel).toContain(part);
    // A long name stops at two lines on the card; the sheet has it in full.
    expect(
      screen.getByTestId(`wp-task-title-${PIPES.id}`).props.numberOfLines,
    ).toBe(CARD_TITLE_LINES);
    expect(CARD_TITLE_LINES).toBe(2);

    await fireEvent.press(card);

    const sheet = await screen.findByTestId(`wp-detail-${PIPES.id}`);
    expect(
      screen.getByTestId(`wp-detail-title-${PIPES.id}`).props.accessibilityRole,
    ).toBe("header");
    expect(sheet).toHaveTextContent(containing(PIPES.title));
    // One row per day of the task, the day shown in the list ringed.
    expect(flat(`wp-cell-${PIPES.id}-${TODAY}`).borderWidth).toBe(2);
    expect(flat(`wp-cell-${PIPES.id}-${FRI}`).borderWidth).toBe(1);
    for (const testID of [
      `wp-stepper-${PIPES.id}-${TODAY}`,
      `wp-stepper-${PIPES.id}-${FRI}`,
      `wp-add-day-${PIPES.id}`,
      `wp-rate-${PIPES.id}`,
      `wp-task-edit-${PIPES.id}`,
      `wp-task-delete-${PIPES.id}`,
      "wp-detail-close",
    ])
      expect(screen.getByTestId(testID)).toBeTruthy();
    expect(flat("wp-detail-close")).toMatchObject({
      minWidth: 44,
      minHeight: 44,
    });
  });

  it("adds one with +, takes one off with −, and saves once the taps pause", async () => {
    await openWeekPlan();
    await openTask(PIPES);
    const plus = screen.getByTestId(`wp-plus-${PIPES.id}-${TODAY}`);
    const minus = screen.getByTestId(`wp-minus-${PIPES.id}-${TODAY}`);
    // Nothing logged yet: there is nothing to take off.
    expect(minus.props.accessibilityState).toMatchObject({ disabled: true });
    expect(plus.props.accessibilityLabel).toBe(
      vi("task.qtyPlusAria", { day: vi("dow.long.thu") }),
    );
    expect(minus.props.accessibilityLabel).toBe(
      vi("task.qtyMinusAria", { day: vi("dow.long.thu") }),
    );
    for (const testID of [
      `wp-plus-${PIPES.id}-${TODAY}`,
      `wp-minus-${PIPES.id}-${TODAY}`,
    ]) {
      expect(flat(testID).width).toBeGreaterThanOrEqual(48);
      expect(flat(testID).height).toBeGreaterThanOrEqual(48);
    }

    await fireEvent.press(plus);
    await fireEvent.press(plus);
    await fireEvent.press(plus);
    await fireEvent.press(screen.getByTestId(`wp-minus-${PIPES.id}-${TODAY}`));

    // On screen at once: the field, the card and the day's total.
    expect(screen.getByTestId(`wp-qty-${PIPES.id}-${TODAY}`).props.value).toBe(
      "2",
    );
    expect(
      screen.getByTestId(`wp-progress-label-${PIPES.id}`),
    ).toHaveTextContent("2/10 m");
    expect(screen.getByTestId(`wp-logged-${PIPES.id}`)).toHaveTextContent(
      vi("card.logged", { day: vi("days.today"), qty: "2 m" }),
    );
    // Four taps are one request, sent when they pause.
    expect(mockPut).not.toHaveBeenCalled();
    await waitFor(
      () => expect(bodiesOf(mockPut, ENTRY)).toEqual([{ qty_actual: 2 }]),
      { timeout: 3000 },
    );
    expect(pathOf(callsTo(mockPut, ENTRY)[0])).toEqual({
      project_id: "p1",
      item_id: PIPES.id,
      day: TODAY,
    });
    // The app proposes no rating from the quantities.
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it("steps from a quantity already logged, down to 0 and no further", async () => {
    mockItems = [
      ...mockItems,
      task("t-one", "Lắp bồn rửa", [[TODAY, 1.5]], { unit: "cái" }),
    ];
    await openWeekPlan();
    await openTask({ id: "t-one" });
    const minus = () => screen.getByTestId(`wp-minus-t-one-${TODAY}`);
    const value = () => screen.getByTestId(`wp-qty-t-one-${TODAY}`).props.value;

    await fireEvent.press(minus());
    expect(value()).toBe("0,5");
    await fireEvent.press(minus());
    expect(value()).toBe("0");
    expect(minus().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByTestId(`wp-plus-t-one-${TODAY}`));
    expect(value()).toBe("1");

    await waitFor(
      () => expect(bodiesOf(mockPut, ENTRY)).toEqual([{ qty_actual: 1 }]),
      { timeout: 3000 },
    );
  });

  it("deletes a task from its sheet, asking first when something was logged", async () => {
    mockItems = [...mockItems, task("t-bare", "Việc chưa ghi gì", [[TODAY]])];
    await openWeekPlan();

    // Nothing logged: at once, and the sheet goes with the task.
    await openTask({ id: "t-bare" });
    await fireEvent.press(screen.getByTestId("wp-task-delete-t-bare"));
    expect(screen.queryByTestId("confirm-ok")).toBeNull();
    await waitFor(() =>
      expect(callsTo(mockDelete, ITEM).map(pathOf)).toEqual([
        { project_id: "p1", item_id: "t-bare" },
      ]),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("wp-task-t-bare")).toBeNull(),
    );
    expect(screen.queryByTestId("wp-detail-t-bare")).toBeNull();

    // 12 m² logged: the question says how much goes with the task.
    await openTask(TILES);
    await fireEvent.press(screen.getByTestId(`wp-task-delete-${TILES.id}`));
    expect(await screen.findByTestId("confirm-dialog")).toHaveTextContent(
      containing(vi("form.confirmDeleteQty", { qty: "12 m²" })),
    );
    await fireEvent.press(screen.getByTestId("confirm-cancel"));
    expect(callsTo(mockDelete, ITEM)).toHaveLength(1);
    expect(screen.getByTestId(`wp-detail-${TILES.id}`)).toBeTruthy();
  });
});

describe("weekly plan · the Việc của tôi chip", () => {
  it("floats outside the page's scroller and counts what is still to do", async () => {
    await openWeekPlan();

    const chip = screen.getByTestId("wp-owner-chip");
    expect(chip.props.accessibilityRole).toBe("button");
    expect(flat("wp-owner-chip").minHeight).toBeGreaterThanOrEqual(44);
    expect(
      within(screen.getByTestId("labor-scroll")).queryByTestId("wp-owner-chip"),
    ).toBeNull();
    expect(screen.getByTestId("wp-owner-chip-count")).toHaveTextContent("1");
    // Small: the icon and the figure, no words (its name is read out), in the bottom left
    // corner, away from the chat tab on the right edge; the figure stops growing early.
    expect(chip).toHaveTextContent("1");
    const dock = StyleSheet.flatten(
      screen.getByTestId("wp-owner-dock").props.style,
    ) as Record<string, unknown>;
    expect(dock).toMatchObject({ left: 16, bottom: 12 });
    expect(dock.right).toBeUndefined();
    const figure = within(screen.getByTestId("wp-owner-chip-count")).getByText(
      "1",
    );
    expect(figure.props.maxFontSizeMultiplier).toBe(DOCK_COUNT_MAX_SCALE);
    expect(figure.props.numberOfLines).toBe(1);
    // The page leaves room under its last card for the chip.
    expect(
      (
        StyleSheet.flatten(
          screen.getByTestId("labor-scroll").props.contentContainerStyle,
        ) as { paddingBottom: number }
      ).paddingBottom,
    ).toBeGreaterThanOrEqual(WEEK_PLAN_DOCK_RESERVE);
    expect(WEEK_PLAN_DOCK_RESERVE).toBeGreaterThanOrEqual(44 + 24);

    // Ticking the last one: nothing left, the chip says so without a figure.
    await fireEvent.press(chip);
    await fireEvent.press(screen.getByTestId(`wp-owner-check-${SCAFFOLD.id}`));
    await waitFor(() =>
      expect(screen.queryByTestId("wp-owner-chip-count")).toBeNull(),
    );
    expect(screen.getByTestId("wp-owner-chip-done")).toBeTruthy();
    expect(screen.getByTestId("wp-owner-chip").props.accessibilityLabel).toBe(
      vi("owner.chipDoneAria"),
    );
    // Unticked again: one to do.
    await fireEvent.press(screen.getByTestId(`wp-owner-check-${SCAFFOLD.id}`));
    await waitFor(() =>
      expect(screen.getByTestId("wp-owner-chip-count")).toHaveTextContent("1"),
    );
  });

  it("is offered to a manager with no task of their own yet, not to a reader", async () => {
    mockItems = mockItems.filter((row) => row.kind === "site");
    const first = await openWeekPlan();

    expect(screen.getByTestId("wp-owner-chip").props.accessibilityLabel).toBe(
      vi("owner.title"),
    );
    expect(screen.queryByTestId("wp-owner-chip-count")).toBeNull();
    expect(screen.queryByTestId("wp-owner-chip-done")).toBeNull();
    await fireEvent.press(screen.getByTestId("wp-owner-chip"));
    expect(screen.getByTestId("wp-owner-empty")).toBeTruthy();
    expect(screen.getByTestId("wp-owner-input")).toBeTruthy();

    await first.unmount();
    mockPersona = persona("manager", { deny: ["project:manage_labor"] });
    await openWeekPlan();
    await screen.findByTestId("wp-read-only");
    expect(screen.queryByTestId("wp-owner-chip")).toBeNull();
  });
});

describe("weekly plan · tapping the summary", () => {
  it("lists the week's tasks of a rating, says how many, and comes back to the day on a second tap", async () => {
    await openWeekPlan();
    expect(shown()).toEqual(ON_TODAY);
    expect(screen.queryByTestId("wp-filter-bar")).toBeNull();
    const chip = screen.getByTestId("wp-count-unrated");
    expect(chip.props.accessibilityRole).toBe("button");
    expect(selected("wp-count-unrated")).toBe(false);

    await fireEvent.press(chip);

    expect(selected("wp-count-unrated")).toBe(true);
    // The chip counts over the week, so its list is the week's: the doors are not today's.
    expect(shown()).toEqual([DOORS.id, PIPES.id, TILES.id]);
    expect(screen.getByTestId("wp-filter-count")).toHaveTextContent(
      vi("filter.count", { count: 3 }),
    );
    expect(screen.getByTestId("wp-filter-count")).toHaveTextContent("3 việc");
    expect(
      within(screen.getByTestId("wp-filter-bar")).getByText(
        vi("status.unrated"),
      ),
    ).toBeTruthy();
    expect(selected(`wp-day-${TODAY}`)).toBe(false);
    expect(screen.getByTestId("wp-all-week").props.accessibilityState).toEqual({
      checked: true,
    });
    // The summary still counts the whole week, and the owner's chip is as it was.
    expect(screen.getByTestId("wp-task-total")).toHaveTextContent("4");
    expect(screen.getByTestId("wp-count-achieved")).toHaveTextContent(
      containing("1"),
    );
    expect(screen.getByTestId("wp-owner-chip-count")).toHaveTextContent("1");

    // Another rating replaces the first.
    await fireEvent.press(screen.getByTestId("wp-count-achieved"));
    expect(selected("wp-count-unrated")).toBe(false);
    expect(shown()).toEqual([PAINT.id]);
    expect(screen.getByTestId("wp-filter-count")).toHaveTextContent("1 việc");

    await fireEvent.press(screen.getByTestId("wp-count-achieved"));
    expect(shown()).toEqual(ON_TODAY);
    expect(selected(`wp-day-${TODAY}`)).toBe(true);
    expect(screen.queryByTestId("wp-filter-bar")).toBeNull();
    // Nothing was sent or read again: the choice only lives on the screen.
    expect(callsTo(mockGet, LIST)).toHaveLength(1);
    expect(mockPatch).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it("says so when nothing matches, and 'Bỏ lọc' brings the day back", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId("wp-count-skipped"));

    expect(shown()).toEqual([]);
    expect(screen.getByTestId("wp-filter-count")).toHaveTextContent("0 việc");
    expect(screen.getByTestId("wp-filter-empty")).toHaveTextContent(
      containing(vi("filter.empty")),
    );
    // Not the "no task this week" box, nor the "no task this day" one.
    expect(screen.queryByTestId("wp-empty")).toBeNull();
    expect(screen.queryByTestId("wp-day-empty")).toBeNull();

    const clear = screen.getByTestId("wp-filter-clear");
    expect(clear).toHaveTextContent("Bỏ lọc");
    await fireEvent.press(clear);
    expect(shown()).toEqual(ON_TODAY);
    expect(screen.queryByTestId("wp-filter-empty")).toBeNull();
    expect(selected("wp-count-skipped")).toBe(false);
  });

  it("keeps the whole week listed when it was, once the choice is taken off", async () => {
    await openWeekPlan({ week: true });

    await fireEvent.press(screen.getByTestId("wp-count-achieved"));
    expect(shown()).toEqual([PAINT.id]);
    await fireEvent.press(screen.getByTestId("wp-filter-clear"));
    expect(shown()).toEqual(SITE);

    // A day tapped while a choice is on is that day, with nothing narrowed.
    await fireEvent.press(screen.getByTestId("wp-count-achieved"));
    await fireEvent.press(screen.getByTestId(`wp-day-${WED}`));
    expect(shown()).toEqual([DOORS.id, PAINT.id]);
    expect(selected("wp-count-achieved")).toBe(false);
    expect(screen.queryByTestId("wp-filter-bar")).toBeNull();
  });

  it("shows only the late tasks from the late chip", async () => {
    await openWeekPlan();
    const late = screen.getByTestId("wp-count-delayed");
    expect(late.props.accessibilityRole).toBe("button");

    await fireEvent.press(late);

    expect(selected("wp-count-delayed")).toBe(true);
    expect(shown()).toEqual([DOORS.id]);
    expect(
      within(screen.getByTestId("wp-filter-bar")).getByText(vi("filter.late")),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId("wp-count-delayed"));
    expect(shown()).toEqual(ON_TODAY);
  });

  it("keeps the tasks of a unit from its chip, and adds it to a rating", async () => {
    await openWeekPlan();

    await fireEvent.press(screen.getByTestId("wp-unit-row-m²"));

    expect(selected("wp-unit-row-m²")).toBe(true);
    expect(selected("wp-unit-row-m")).toBe(false);
    // Square metres, not metres.
    expect(shown()).toEqual([PAINT.id, TILES.id]);
    expect(
      within(screen.getByTestId("wp-filter-bar")).getByText(
        vi("filter.unit", { unit: "m²" }),
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("wp-count-unrated"));
    expect(shown()).toEqual([TILES.id]);
    await fireEvent.press(screen.getByTestId("wp-count-not_achieved"));
    expect(shown()).toEqual([]);
    expect(screen.getByTestId("wp-filter-empty")).toBeTruthy();
  });

  it("keeps the summary to one row of chips that scrolls sideways", async () => {
    await openWeekPlan();

    const chips = screen.getByTestId("wp-summary-chips");
    expect(chips.props.horizontal).toBe(true);
    for (const testID of [
      "wp-task-total",
      "wp-count-achieved",
      "wp-count-unrated",
      "wp-count-delayed",
      "wp-count-stars",
      "wp-unit-row-cửa",
      "wp-unit-row-m²",
    ]) {
      expect(within(chips).getByTestId(testID)).toBeTruthy();
    }
    expect(screen.getByTestId("wp-unit-row-cửa")).toHaveTextContent("3/5cửa");
    // The days are not in it any more: they have their own strip, under it.
    expect(within(chips).queryByTestId(`wp-day-${TODAY}`)).toBeNull();
  });

  it("gives every figure of the summary a touch target of 44 pt or more", async () => {
    await openWeekPlan();

    for (const testID of [
      "wp-count-achieved",
      "wp-count-unrated",
      "wp-count-delayed",
      "wp-unit-row-cửa",
      `wp-day-${MON}`,
    ]) {
      const node = screen.getByTestId(testID);
      expect(node.props.accessibilityRole).toBe("button");
      expect(
        StyleSheet.flatten(node.props.style).minHeight,
      ).toBeGreaterThanOrEqual(44);
    }
    await fireEvent.press(screen.getByTestId("wp-count-achieved"));
    expect(
      StyleSheet.flatten(screen.getByTestId("wp-filter-clear").props.style)
        .minHeight,
    ).toBeGreaterThanOrEqual(44);
  });

  it("forgets the choice on another week", async () => {
    await openWeekPlan();
    await fireEvent.press(screen.getByTestId("wp-count-achieved"));
    expect(shown()).toEqual([PAINT.id]);

    await fireEvent.press(screen.getByTestId("wp-next-week"));
    expect(await screen.findByTestId(`wp-task-${CLEANUP.id}`)).toBeTruthy();
    expect(screen.queryByTestId("wp-filter-bar")).toBeNull();
    await fireEvent.press(screen.getByTestId("wp-back-to-this-week"));
    expect(await screen.findByTestId(`wp-task-${PIPES.id}`)).toBeTruthy();
    expect(shown()).toEqual(ON_TODAY);
    expect(selected("wp-count-achieved")).toBe(false);
  });

  it("lets a member, who only reads, narrow what they read", async () => {
    mockPersona = persona("manager", {
      deny: ["project:manage_labor", "project:view_pay"],
    });
    mockWorkers = [];
    mockEntries = [];
    await renderWithProviders(
      <ToastProvider>
        <LaborTab />
      </ToastProvider>,
    );
    await screen.findByTestId("wp-summary");
    expect(screen.getByTestId("wp-read-only")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("wp-count-achieved"));
    expect(shown()).toEqual([PAINT.id]);
    await fireEvent.press(screen.getByTestId("wp-filter-clear"));
    expect(shown()).toEqual(ON_TODAY);
    // A member swipes and reads a task's sheet too.
    await fireEvent.press(screen.getByTestId(`wp-day-${WED}`));
    expect(shown()).toEqual([DOORS.id, PAINT.id]);
    expect(mockPatch).not.toHaveBeenCalled();
  });
});

describe("weekly plan · a first screen that shows the tasks", () => {
  it("pins the week bar alone: the week, its summary and the days, as the page's third child", async () => {
    await openWeekPlan();

    const page = screen.getByTestId("labor-scroll");
    expect(page.props.stickyHeaderIndices).toEqual(WEEK_PLAN_BAR_STICKY);
    expect(WEEK_PLAN_BAR_STICKY).toEqual([2]);
    // Title, segments, the bar, the plan: in that order, straight under the scroller.
    const order = [
      "labor-title",
      "labor-tab-weekPlan",
      "labor-week-bar",
      "labor-week-plan",
    ].map((testID) => screen.getByTestId(testID));
    const all = within(page).getAllByTestId(
      /^(labor-title|labor-tab-weekPlan|labor-week-bar|labor-week-plan)$/,
    );
    expect(all).toEqual(order);

    const bar = within(screen.getByTestId("labor-week-bar"));
    for (const testID of [
      "wp-prev-week",
      "wp-week-number",
      "wp-next-week",
      "wp-save-state",
      "wp-summary",
      "wp-day-strip",
      `wp-day-${TODAY}`,
    ])
      expect(bar.getByTestId(testID)).toBeTruthy();
    // Nothing of it is drawn a second time in the plan, which scrolls under it.
    const plan = within(screen.getByTestId("labor-week-plan"));
    for (const testID of ["wp-bar", "wp-prev-week", "wp-day-strip"])
      expect(plan.queryByTestId(testID)).toBeNull();
    // The day's line, its buttons and the cards scroll away.
    for (const testID of ["wp-list-title", "wp-all-week", "wp-new-task"])
      expect(bar.queryByTestId(testID)).toBeNull();
    // It covers the page from edge to edge, so the cards do not show through it.
    const frame = flat("labor-week-bar");
    expect(frame.marginHorizontal).toBe(-16);
    expect(frame.paddingHorizontal).toBe(16);
    expect(frame.backgroundColor).toBeTruthy();
  });

  it("puts the week's arrows and the summary on one row that scrolls sideways", async () => {
    await openWeekPlan();

    const row = screen.getByTestId("wp-summary-chips");
    expect(row.props.horizontal).toBe(true);
    const inRow = within(row)
      .getAllByTestId(
        /^(wp-prev-week|wp-week|wp-next-week|wp-save-state|wp-task-total|wp-count-achieved)$/,
      )
      .map((node) => node.props.testID);
    expect(inRow).toEqual([
      "wp-prev-week",
      "wp-week",
      "wp-next-week",
      "wp-save-state",
      "wp-task-total",
      "wp-count-achieved",
    ]);
    for (const testID of ["wp-prev-week", "wp-next-week"]) {
      expect(flat(testID).minWidth).toBeGreaterThanOrEqual(44);
      expect(flat(testID).minHeight).toBeGreaterThanOrEqual(44);
    }
    // The mark of the save keeps its size, so the chips after it do not move while it runs.
    expect(flat("wp-save-state")).toMatchObject({ width: 26, height: 26 });
    // No second title for the week: "Tuần này" is not written beside it any more.
    expect(screen.queryByTestId("wp-this-week")).toBeNull();
    expect(within(row).queryByText(vi("thisWeek"))).toBeNull();

    // Another week: the way back is in the same row.
    await fireEvent.press(screen.getByTestId("wp-next-week"));
    expect(
      within(screen.getByTestId("wp-summary-chips")).getByTestId(
        "wp-back-to-this-week",
      ),
    ).toHaveTextContent(vi("backToThisWeek"));
    expect(
      screen.getByTestId("wp-week").props.accessibilityLabel,
    ).not.toContain(vi("thisWeek"));
  });

  it("drops the month's line of the title on the plan, and brings it back on the other segments", async () => {
    await openWeekPlan();
    const sub = i18n.t("labor.headerSub", {
      count: WORKERS.filter((worker) => worker.is_active).length,
      month: formatMonth(TODAY.slice(0, 7)),
    });

    expect(screen.getByTestId("labor-title")).toBeTruthy();
    expect(screen.queryByText(sub)).toBeNull();
    await fireEvent.press(screen.getByTestId("labor-tab-calendar"));
    expect(await screen.findByText(sub)).toBeTruthy();
    // The bar goes with the plan.
    expect(screen.queryByTestId("labor-week-bar")).toBeNull();
    expect(
      screen.getByTestId("labor-scroll").props.stickyHeaderIndices,
    ).toBeUndefined();
  });

  it("keeps the day's line short: its two buttons wrap together, and a label too long wraps inside its button", async () => {
    await openWeekPlan();

    const actions = within(screen.getByTestId("wp-list-actions"));
    expect(actions.getByTestId("wp-all-week")).toBeTruthy();
    expect(actions.getByTestId("wp-new-task")).toBeTruthy();
    expect(flat("wp-list-actions").maxWidth).toBe("100%");
    for (const testID of ["wp-all-week", "wp-new-task"]) {
      expect(flat(testID).flexShrink).toBe(1);
      expect(flat(testID).minHeight).toBeGreaterThanOrEqual(44);
      expect(flat(testID).height).toBeUndefined();
    }
    // Another day: the same line, without "Hôm nay".
    await fireEvent.press(screen.getByTestId(`wp-day-${WED}`));
    expect(screen.queryByTestId("wp-list-today")).toBeNull();
  });

  it("folds the reason once the rating is saved, and opens it again on a tap", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    await fireEvent.press(screen.getByTestId(`wp-rate-${PIPES.id}-acceptable`));
    await fireEvent.press(
      await screen.findByTestId(`wp-rate-why-${PIPES.id}-other`),
    );
    await fireEvent.changeText(
      await screen.findByTestId(`wp-rate-other-${PIPES.id}`),
      "Thiếu máy cắt",
    );
    await fireEvent.press(screen.getByTestId(`wp-rate-save-${PIPES.id}`));

    // Saved: no form left open, one line that says the reason.
    await waitFor(() =>
      expect(screen.queryByTestId(`wp-rate-reason-${PIPES.id}`)).toBeNull(),
    );
    expect(screen.queryByTestId(`wp-rate-save-${PIPES.id}`)).toBeNull();
    const line = screen.getByTestId(`wp-rate-summary-${PIPES.id}`);
    expect(line).toHaveTextContent(
      `${vi("rating.reason")}: ${vi("reason.other")} · Thiếu máy cắt`,
    );
    expect(line.props.accessibilityState).toEqual({ expanded: false });
    expect(
      flat(`wp-rate-summary-${PIPES.id}`).minHeight,
    ).toBeGreaterThanOrEqual(44);

    // A tap opens it; another reason is saved at once and folds it again.
    await fireEvent.press(line);
    expect(screen.getByTestId(`wp-rate-reason-${PIPES.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-rate-summary-${PIPES.id}`)).toBeNull();
    await fireEvent.press(
      screen.getByTestId(`wp-rate-why-${PIPES.id}-weather`),
    );
    await waitFor(() =>
      expect(bodiesOf(mockPatch, ITEM).at(-1)).toEqual({
        reason_code: "weather",
      }),
    );
    expect(screen.queryByTestId(`wp-rate-reason-${PIPES.id}`)).toBeNull();
    expect(screen.getByTestId(`wp-rate-summary-${PIPES.id}`)).toHaveTextContent(
      containing(vi("reason.weather")),
    );

    // The note is typed in the open form, and folds it when it is left.
    await fireEvent.press(screen.getByTestId(`wp-rate-summary-${PIPES.id}`));
    await fireEvent(screen.getByTestId(`wp-rate-note-${PIPES.id}`), "blur");
    expect(screen.queryByTestId(`wp-rate-reason-${PIPES.id}`)).toBeNull();
  });

  it("gives today's row the same shape as any other day, and room under the sheet's last row", async () => {
    await openWeekPlan();
    await openTask(PIPES);

    const days = screen
      .getAllByTestId(new RegExp(`^wp-cell-day-${PIPES.id}-`))
      .map((node) => String(node.props.testID));
    expect(days).toContain(`wp-cell-day-${PIPES.id}-${TODAY}`);
    expect(days.length).toBeGreaterThan(1);
    // The day's name takes the room the stepper leaves: "Hôm nay" wraps under it instead of
    // pushing the stepper to a second line.
    for (const testID of days) {
      const style = flat(testID);
      expect(style.flexGrow).toBe(1);
      expect(style.flexShrink).toBe(1);
      expect(style.flexBasis).toBe(0);
      expect(style.minWidth).toBe(96);
    }
    expect(flat(`wp-detail-${PIPES.id}`).paddingBottom).toBe(
      DETAIL_BOTTOM_ROOM,
    );
    expect(DETAIL_BOTTOM_ROOM).toBeGreaterThanOrEqual(24);
  });
});
