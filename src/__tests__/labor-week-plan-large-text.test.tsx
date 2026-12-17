import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { WeekPlanProvider } from "@/features/labor/week-plan/week-plan-context";
import type { WeekPlanContextValue } from "@/features/labor/week-plan/week-plan-context";
import { OwnerRow } from "@/features/labor/week-plan/week-plan-owner-row";
import { WeekSummary } from "@/features/labor/week-plan/week-plan-summary";
import { TaskCard } from "@/features/labor/week-plan/week-plan-task-card";
import type { WeekPlanItem } from "@/features/labor/week-plan/week-plan-types";
import { NO_WEEK_FILTER, weekDays } from "@/lib/labor/week-plan";

/**
 * The weekly plan at large text (Android "Font size" 150 %, iOS larger text): nothing has a
 * fixed height that would cut its label, the day cells of a task and the day tiles of the
 * summary go from three to two on a row, and every control stays a touch target.
 */
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));

const MON = "2026-12-14";
const TODAY = "2026-12-17";
const DAYS = weekDays(MON);

const entry = (date: string, qty_actual: number | null) => ({
  id: `e-${date}`,
  date,
  qty_actual,
  reason_code: null,
  reason_note: null,
  note: null,
});

const JOB: WeekPlanItem = {
  id: "t1",
  project_id: "p1",
  title: "Lắp cửa sổ và cửa ra vào tầng 2, kiểm tra độ kín nước",
  kind: "site",
  group: "doors",
  start_date: MON,
  planned_days: 2,
  qty_planned: 5,
  unit: "cửa",
  worker_ids: [],
  status: "not_achieved",
  reason_code: "materials",
  reason_note: null,
  position: 0,
  entries: [
    entry(MON, 1),
    entry("2026-12-15", 1),
    entry("2026-12-16", 1),
    entry(TODAY, null),
  ],
  updated_at: "2026-12-17T08:00:00+00:00",
};
const ERRAND: WeekPlanItem = {
  ...JOB,
  id: "o1",
  kind: "owner",
  title: "Đi stock đồ ở kho xa, mang theo hoá đơn và phiếu xuất kho",
  status: "unrated",
  reason_code: null,
  entries: [entry(TODAY, null)],
};

function context(canEdit = true): WeekPlanContextValue {
  return {
    today: TODAY,
    canEdit,
    weekStart: MON,
    weekNumber: 51,
    days: DAYS,
    siteTasks: [JOB],
    ownerTasks: [ERRAND],
    attendance: {},
    filter: NO_WEEK_FILTER,
    toggleFilter: jest.fn(),
    clearFilter: jest.fn(),
    workersById: new Map(),
    editItem: jest.fn(),
    logEntry: jest.fn(),
    commit: jest.fn(),
    openForm: jest.fn(),
    addDay: jest.fn(),
    removeDay: jest.fn(),
    deleteItem: jest.fn(),
  };
}

/** The owner's day picker opens a sheet, which reads the safe area. */
const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const inApp = (children: ReactNode, canEdit = true) => (
  <SafeAreaProvider initialMetrics={INSETS}>
    <WeekPlanProvider value={context(canEdit)}>{children}</WeekPlanProvider>
  </SafeAreaProvider>
);

const flat = (testID: string) =>
  (StyleSheet.flatten(screen.getByTestId(testID).props.style as never) ??
    {}) as Record<string, unknown>;

afterEach(() => {
  mockFontScale = 1;
});

describe("weekly plan at large text", () => {
  it.each([
    // [text size, cells and tiles per row]
    [1, 3],
    [1.2, 3],
    [1.5, 2],
    [2, 2],
  ])("at %s× puts %s day cells on a row", async (scale, perRow) => {
    mockFontScale = scale;
    await render(
      inApp(
        <>
          <WeekSummary />
          <TaskCard item={JOB} />
        </>,
      ),
    );
    // The card is closed until it is tapped.
    await fireEvent.press(screen.getByTestId(`wp-task-toggle-${JOB.id}`));

    const share = `${100 / perRow}%`;
    for (const day of JOB.entries.map((row) => row.date)) {
      const slot = flat(`wp-cell-slot-${JOB.id}-${day}`);
      expect(slot.width).toBe(share);
      expect(slot.height).toBeUndefined();
      expect(flat(`wp-cell-${JOB.id}-${day}`).height).toBeUndefined();
    }
    // The days stay on one line and grow with the text.
    for (const day of DAYS) {
      expect(flat(`wp-day-${day}`).height).toBeUndefined();
    }
  });

  it("lets a task's title, its rating buttons and its reasons grow with the text", async () => {
    mockFontScale = 1.5;
    await render(
      inApp(
        <>
          <TaskCard item={JOB} />
        </>,
      ),
    );
    // The card is closed until it is tapped.
    await fireEvent.press(screen.getByTestId(`wp-task-toggle-${JOB.id}`));

    // The title wraps on as many lines as it needs.
    expect(
      screen.getByTestId(`wp-task-title-${JOB.id}`).props.numberOfLines,
    ).toBeUndefined();
    // Four ratings, two per row, each at least a touch target and free to grow.
    for (const rating of [
      "achieved",
      "acceptable",
      "not_achieved",
      "skipped",
    ]) {
      const style = flat(`wp-rate-${JOB.id}-${rating}`);
      expect(style.minHeight).toBeGreaterThanOrEqual(BUTTON_MIN_HEIGHT.sm);
      expect(style.height).toBeUndefined();
      expect(style.flexBasis).toBe("45%");
      expect(style.flexGrow).toBe(1);
    }
    // The chosen rating is marked by more than its colour: a thicker edge.
    expect(flat(`wp-rate-${JOB.id}-not_achieved`).borderWidth).toBe(2);
    expect(flat(`wp-rate-${JOB.id}-achieved`).borderWidth).toBe(1);
    // The reasons are chips that wrap, each a touch target.
    for (const reason of ["materials", "weather", "other"]) {
      const style = flat(`wp-rate-why-${JOB.id}-${reason}`);
      expect(style.minHeight).toBeGreaterThanOrEqual(BUTTON_MIN_HEIGHT.sm);
      expect(style.height).toBeUndefined();
    }
    expect(flat(`wp-task-edit-${JOB.id}`)).toMatchObject({
      minWidth: BUTTON_MIN_HEIGHT.sm,
      minHeight: BUTTON_MIN_HEIGHT.sm,
    });
    expect(flat(`wp-add-day-${JOB.id}`).minHeight).toBe(BUTTON_MIN_HEIGHT.sm);
    expect(flat(`wp-why-${JOB.id}-${TODAY}`).minHeight).toBe(
      BUTTON_MIN_HEIGHT.sm,
    );
  });

  it("keeps the owner's row tappable and its title on as many lines as it needs", async () => {
    mockFontScale = 1.5;
    await render(
      inApp(
        <>
          <OwnerRow onAdd={jest.fn(async () => null)} />
        </>,
      ),
    );

    expect(
      screen.getByTestId(`wp-owner-title-${ERRAND.id}`).props.numberOfLines,
    ).toBeUndefined();
    const check = flat(`wp-owner-check-${ERRAND.id}`);
    expect(check.minHeight).toBe(BUTTON_MIN_HEIGHT.sm);
    expect(check.height).toBeUndefined();
    expect(flat(`wp-owner-delete-${ERRAND.id}`)).toMatchObject({
      minWidth: BUTTON_MIN_HEIGHT.sm,
      minHeight: BUTTON_MIN_HEIGHT.sm,
    });
  });

  it("shows a reader the rating as a mark, with no button to press", async () => {
    await render(
      inApp(
        <>
          <TaskCard item={JOB} />
          <OwnerRow onAdd={jest.fn(async () => null)} />
        </>,
        false,
      ),
    );

    expect(screen.getByTestId(`wp-status-${JOB.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-rate-${JOB.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-owner-check-${ERRAND.id}`)).toBeNull();
    expect(screen.queryByTestId("wp-owner-input")).toBeNull();
  });
});
