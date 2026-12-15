import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import "@/i18n";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { WeekPlanProvider } from "@/features/labor/week-plan/week-plan-context";
import type { WeekPlanContextValue } from "@/features/labor/week-plan/week-plan-context";
import { TaskRow } from "@/features/labor/week-plan/week-plan-day-card";
import { WeekStrip } from "@/features/labor/week-plan/week-plan-strip";
import type { WeekPlanItem } from "@/features/labor/week-plan/week-plan-types";
import { groupByDay, weekDays } from "@/lib/labor/week-plan";

/**
 * The weekly plan at large text (Android "Font size" 150 %, iOS larger text): nothing has a
 * fixed height that would cut its label, and the six day tiles, too narrow in one row for
 * "T5 17" at that size, go on two rows.
 */
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 360,
    height: 780,
    scale: 3,
    fontScale: mockFontScale,
  }),
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));

const TODAY = "2026-12-17";
const JOB: WeekPlanItem = {
  id: "i1",
  project_id: "p1",
  date: TODAY,
  position: 0,
  planned: "Lắp cửa sổ và cửa ra vào tầng 2, kiểm tra độ kín nước",
  actual: null,
  status: "skipped",
  reason_code: null,
  reason_note: null,
  worker_ids: [],
  unplanned: false,
  carried_from: null,
  updated_at: "2026-12-17T08:00:00+00:00",
};

function context(days: string[]): WeekPlanContextValue {
  return {
    today: TODAY,
    canEdit: true,
    weekStart: days[0],
    weekNumber: 51,
    days,
    byDay: groupByDay([JOB], days),
    carriedFromWeek: () => null,
    movedToWeek: () => null,
    attendance: {},
    workersById: new Map(),
    editItem: jest.fn(),
    commitItem: jest.fn(),
    addItem: jest.fn(async () => null),
    openSheet: jest.fn(),
  };
}

const flat = (testID: string) =>
  (StyleSheet.flatten(screen.getByTestId(testID).props.style as never) ??
    {}) as Record<string, unknown>;

/** The tiles' row was measured: 330 dp wide inside the card. */
async function measureTiles(day: string) {
  const row = screen.getByTestId(`wp-tile-${day}`).parent;
  await fireEvent(row!, "layout", {
    nativeEvent: { layout: { width: 330, height: 60, x: 0, y: 0 } },
  });
}

afterEach(() => {
  mockFontScale = 1;
});

describe("weekly plan at large text", () => {
  it.each([
    // [text size, Sunday shown, tiles per row]
    [1, false, 6],
    [1, true, 7],
    [1.5, false, 3],
    [1.5, true, 4],
    [2, false, 3],
  ])(
    "at %s× with Sunday %s puts %s day tiles on a row",
    async (fontScale, sunday, perRow) => {
      mockFontScale = fontScale;
      const days = weekDays("2026-12-14", sunday);
      await render(
        <WeekPlanProvider value={context(days)}>
          <WeekStrip onGoToDay={jest.fn()} />
        </WeekPlanProvider>,
      );
      await measureTiles(days[0]);

      const gap = 6;
      const width = flat(`wp-tile-${days[0]}`).width as number;
      // `perRow` tiles and their gaps fit the row, one more would not.
      expect(width * perRow + gap * (perRow - 1)).toBeLessThanOrEqual(330);
      expect(width * (perRow + 1) + gap * perRow).toBeGreaterThan(330);
      for (const day of days) {
        const style = flat(`wp-tile-${day}`);
        expect(style.width).toBe(width);
        // Tall enough to tap, free to grow with the text.
        expect(style.minHeight).toBe(BUTTON_MIN_HEIGHT.sm);
        expect(style.height).toBeUndefined();
      }
    },
  );

  it("lets a job's line and its result buttons grow with the text", async () => {
    mockFontScale = 1.5;
    await render(
      <WeekPlanProvider value={context(weekDays("2026-12-14"))}>
        <TaskRow item={JOB} editing />
      </WeekPlanProvider>,
    );

    // The planned text wraps on as many lines as it needs.
    expect(
      screen.getByTestId("wp-row-planned-i1").props.numberOfLines,
    ).toBeUndefined();
    for (const result of ["done", "partial", "skipped"]) {
      const style = flat(`wp-status-i1-${result}`);
      expect(style.minHeight).toBeGreaterThanOrEqual(BUTTON_MIN_HEIGHT.sm);
      expect(style.height).toBeUndefined();
    }
    // The reasons are chips that wrap, each a touch target.
    for (const reason of ["materials", "weather", "other"]) {
      const style = flat(`wp-reason-i1-${reason}`);
      expect(style.height).toBeUndefined();
    }
    expect(flat("wp-row-more-i1")).toMatchObject({
      minWidth: BUTTON_MIN_HEIGHT.sm,
      minHeight: BUTTON_MIN_HEIGHT.sm,
    });
  });
});
