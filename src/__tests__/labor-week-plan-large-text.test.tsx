import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { WeekPlanProvider } from "@/features/labor/week-plan/week-plan-context";
import type { WeekPlanContextValue } from "@/features/labor/week-plan/week-plan-context";
import { DayStrip } from "@/features/labor/week-plan/week-plan-day-strip";
import { OwnerList } from "@/features/labor/week-plan/week-plan-owner";
import { STEPPER_BUTTON } from "@/features/labor/week-plan/week-plan-stepper";
import {
  CARD_TITLE_LINES,
  TaskCard,
} from "@/features/labor/week-plan/week-plan-task-card";
import { TaskDetail } from "@/features/labor/week-plan/week-plan-task-detail";
import type { WeekPlanItem } from "@/features/labor/week-plan/week-plan-types";
import { NO_WEEK_FILTER, weekDays } from "@/lib/labor/week-plan";

/**
 * The weekly plan at large text (Android "Font size" 150 %, iOS larger text): nothing has a
 * fixed height that would cut its label, a card's name wraps, the day strip keeps its tiles
 * wide enough and scrolls sideways, and every control stays a touch target.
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
    focusDay: TODAY,
    filter: NO_WEEK_FILTER,
    toggleFilter: jest.fn(),
    workersById: new Map(),
    editItem: jest.fn(),
    logEntry: jest.fn(),
    commit: jest.fn(),
    openTask: jest.fn(),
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
    // [text size, least width of a day tile]
    [1, BUTTON_MIN_HEIGHT.sm],
    [1.5, Math.round(BUTTON_MIN_HEIGHT.sm * 1.5)],
    [2, BUTTON_MIN_HEIGHT.sm * 2],
  ])(
    "at %s× keeps a day tile at least %s wide, on a strip that scrolls",
    async (scale, minWidth) => {
      mockFontScale = scale;
      await render(inApp(<DayStrip selected={TODAY} onSelect={jest.fn()} />));

      expect(screen.getByTestId("wp-day-strip").props.horizontal).toBe(true);
      for (const day of DAYS) {
        const tile = flat(`wp-day-${day}`);
        expect(tile.minWidth).toBe(minWidth);
        expect(tile.minHeight).toBe(BUTTON_MIN_HEIGHT.sm);
        // Free to grow with the text, and to share the width left over.
        expect(tile.height).toBeUndefined();
        expect(tile.width).toBeUndefined();
        expect(tile.flexGrow).toBe(1);
      }
    },
  );

  it("lets a card's name wrap on two lines, with no fixed height anywhere on the card", async () => {
    mockFontScale = 1.5;
    await render(inApp(<TaskCard item={JOB} />));

    // Two lines at most on the card (the sheet shows the name whole), and the screen reader
    // still hears all of it.
    expect(
      screen.getByTestId(`wp-task-title-${JOB.id}`).props.numberOfLines,
    ).toBe(CARD_TITLE_LINES);
    expect(
      screen.getByTestId(`wp-task-${JOB.id}`).props.accessibilityLabel,
    ).toContain(JOB.title);
    expect(flat(`wp-task-${JOB.id}`).height).toBeUndefined();
    expect(flat(`wp-delay-${JOB.id}`).height).toBeUndefined();
    expect(
      screen.getByTestId(`wp-logged-${JOB.id}`).props.numberOfLines,
    ).toBeUndefined();
  });

  it("lets the sheet's rating buttons and reasons grow, and widens the stepper's figure", async () => {
    mockFontScale = 1.5;
    await render(inApp(<TaskDetail item={JOB} onClose={jest.fn()} />));

    expect(
      screen.getByTestId(`wp-detail-title-${JOB.id}`).props.numberOfLines,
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
    // A task rated before shows its reason on one line; a tap opens the reasons.
    expect(screen.queryByTestId(`wp-rate-reason-${JOB.id}`)).toBeNull();
    const line = flat(`wp-rate-summary-${JOB.id}`);
    expect(line.minHeight).toBeGreaterThanOrEqual(BUTTON_MIN_HEIGHT.sm);
    expect(line.height).toBeUndefined();
    await fireEvent.press(screen.getByTestId(`wp-rate-summary-${JOB.id}`));
    // The reasons are chips that wrap, each a touch target.
    for (const reason of ["materials", "weather", "other"]) {
      const style = flat(`wp-rate-why-${JOB.id}-${reason}`);
      expect(style.minHeight).toBeGreaterThanOrEqual(BUTTON_MIN_HEIGHT.sm);
      expect(style.height).toBeUndefined();
    }
    // A day's row: no fixed height, − and + stay big, the figure's box grows with the text.
    expect(flat(`wp-cell-${JOB.id}-${TODAY}`).height).toBeUndefined();
    for (const side of ["minus", "plus"])
      expect(flat(`wp-${side}-${JOB.id}-${TODAY}`)).toMatchObject({
        width: STEPPER_BUTTON,
        height: STEPPER_BUTTON,
      });
    expect(STEPPER_BUTTON).toBeGreaterThanOrEqual(BUTTON_MIN_HEIGHT.sm);
    expect(
      screen.getByTestId(`wp-qty-${JOB.id}-${TODAY}`).props.keyboardType,
    ).toBe("decimal-pad");
    for (const testID of [
      `wp-why-${JOB.id}-${TODAY}`,
      `wp-remove-day-${JOB.id}-${TODAY}`,
      `wp-add-day-${JOB.id}`,
      `wp-task-edit-${JOB.id}`,
      `wp-task-delete-${JOB.id}`,
    ])
      expect(flat(testID).minHeight).toBe(BUTTON_MIN_HEIGHT.sm);
  });

  it("keeps the owner's checklist tappable and its titles on as many lines as they need", async () => {
    mockFontScale = 1.5;
    await render(inApp(<OwnerList onAdd={jest.fn(async () => null)} />));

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
          <TaskDetail item={JOB} onClose={jest.fn()} />
          <OwnerList onAdd={jest.fn(async () => null)} />
        </>,
        false,
      ),
    );

    expect(screen.getByTestId(`wp-status-${JOB.id}`)).toBeTruthy();
    expect(screen.getByTestId(`wp-detail-status-${JOB.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`wp-rate-${JOB.id}`)).toBeNull();
    expect(screen.queryByTestId(`wp-stepper-${JOB.id}-${TODAY}`)).toBeNull();
    expect(screen.queryByTestId(`wp-owner-check-${ERRAND.id}`)).toBeNull();
    expect(screen.queryByTestId("wp-owner-input")).toBeNull();
  });
});
