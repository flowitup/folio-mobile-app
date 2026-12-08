import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import "@/i18n";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { MonthPicker } from "@/components/ui/month-picker";
import { LogDaySheet } from "@/features/labor/labor-sheets";
import type { Worker } from "@/features/labor/labor-types";
import { ok, renderWithProviders } from "./helpers/release-qa-fixtures";

/**
 * J2-004 (S3-MOB-6, S3-MOB-5): the labor header's segment tabs, "Lịch / Danh sách" and the month
 * arrows are drawn at least the platform's touch minimum (44 pt iOS, 48 dp Android), as minimum
 * sizes; in the "Chấm công" sheet the whole worker card is the tick, at least 48 high, and the
 * shift chip and the stepper reach the same minimum.
 */
const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<
    string,
    unknown
  >;
const classOf = (node: { props: { className?: unknown } }) =>
  String(node.props.className ?? "");

const TOUCH = BUTTON_MIN_HEIGHT.sm;

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockImplementation(async () => ok({ entries: [] }));
});

it("uses the platform's touch minimum: 44 pt or more", () => {
  expect(TOUCH).toBeGreaterThanOrEqual(44);
});

describe("Segmented", () => {
  it.each(["md", "sm"] as const)(
    "draws every %s segment at least the touch minimum, as a minimum height, and still switches",
    async (size) => {
      const onChange = jest.fn();
      await render(
        <Segmented
          testID="seg"
          size={size}
          value="calendar"
          onChange={onChange}
          options={[
            { value: "calendar", label: "Lịch" },
            { value: "list", label: "Danh sách" },
          ]}
        />,
      );
      for (const id of ["seg-calendar", "seg-list"]) {
        const segment = screen.getByTestId(id);
        expect(flat(segment).minHeight).toBe(TOUCH);
        expect(flat(segment).height).toBeUndefined();
        // The old fixed heights (36 and 32) are gone.
        expect(classOf(segment)).not.toMatch(/\bh-(8|9)\b/);
      }
      await fireEvent.press(screen.getByTestId("seg-list"));
      expect(onChange).toHaveBeenCalledWith("list");
    },
  );
});

describe("MonthPicker", () => {
  it("draws both arrows at least the touch minimum, wide and tall, and still steps the month", async () => {
    const onChange = jest.fn();
    await render(
      <MonthPicker
        testID="mp"
        value="2026-12"
        onChange={onChange}
        compact
        prevLabel="Tháng trước"
        nextLabel="Tháng sau"
      />,
    );
    for (const id of ["mp-prev", "mp-next"]) {
      const arrow = screen.getByTestId(id);
      expect(flat(arrow)).toMatchObject({ minWidth: TOUCH, minHeight: TOUCH });
      expect(classOf(arrow)).not.toMatch(/\b[hw]-8\b/);
    }
    await fireEvent.press(screen.getByTestId("mp-next"));
    expect(onChange).toHaveBeenLastCalledWith("2027-01");
    await fireEvent.press(screen.getByTestId("mp-prev"));
    expect(onChange).toHaveBeenLastCalledWith("2026-11");
  });
});

describe("the Chấm công sheet", () => {
  const worker: Worker = {
    id: "w-khanh",
    project_id: "p1",
    name: "Nguyễn Văn Khánh",
    phone: null,
    daily_rate: 150,
    is_active: true,
    created_at: "2026-09-01T08:00:00Z",
  };

  async function renderSheet() {
    const onSubmit = jest.fn();
    await renderWithProviders(
      <LogDaySheet
        projectId="p1"
        date="2026-12-08"
        workers={[worker]}
        loggedWorkerIds={new Set()}
        lastDayEntries={[]}
        submitting={false}
        onSubmit={onSubmit}
      />,
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    return onSubmit;
  }

  it("makes the whole worker card the tick: a 48-high checkbox across the card, named after the worker", async () => {
    await renderSheet();
    const card = screen.getByTestId("log-card-w-khanh");
    // The card has no padding of its own: the tick's row carries it, so a tap anywhere on the
    // card lands on the tick.
    expect(classOf(card)).not.toMatch(/\bp-4\b/);
    const tile = screen.getByTestId("log-tile-w-khanh");
    expect(classOf(tile)).toMatch(/\bmin-h-\[48px\]/);
    expect(classOf(tile)).toMatch(/\bflex-1\b/);
    expect(classOf(tile)).toMatch(/\bpl-4\b/);
    expect(classOf(tile)).toMatch(/\bpy-4\b/);
    expect(tile.props.accessibilityRole).toBe("checkbox");
    expect(tile.props.accessibilityLabel).toBe("Nguyễn Văn Khánh");
    expect(tile.props.accessibilityState).toMatchObject({ checked: false });
    // `aria-checked` (for the web build, where react-native-web ignores `accessibilityState`) is
    // folded into this same state by React Native's Pressable, so the state is read here only.

    await fireEvent.press(tile);
    expect(
      screen.getByTestId("log-tile-w-khanh").props.accessibilityState,
    ).toMatchObject({ checked: true });
    // Ticked, the row grows by the chip's margins: the tick fills it, the chip keeps 8 clear.
    expect(classOf(screen.getByTestId("log-tile-w-khanh"))).toMatch(
      /\bself-stretch\b/,
    );
    expect(classOf(screen.getByTestId("log-shift-w-khanh"))).toMatch(
      /\bmy-2\b/,
    );
    expect(screen.getByTestId("log-day-submit")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("log-tile-w-khanh"));
    expect(
      screen.getByTestId("log-tile-w-khanh").props.accessibilityState,
    ).toMatchObject({ checked: false });
  });

  it("gives the shift chip and the stepper the touch minimum once the worker is ticked", async () => {
    const onSubmit = await renderSheet();
    await fireEvent.press(screen.getByTestId("log-tile-w-khanh"));
    expect(flat(screen.getByTestId("log-shift-w-khanh")).minHeight).toBe(TOUCH);
    for (const id of ["log-supp-minus-w-khanh", "log-supp-plus-w-khanh"]) {
      const step = screen.getByTestId(id);
      expect(flat(step)).toMatchObject({ minWidth: TOUCH, minHeight: TOUCH });
      expect(classOf(step)).not.toMatch(/\b[hw]-11\b/);
    }
    // Same payload as before: one full day, +1 h.
    await fireEvent.press(screen.getByTestId("log-supp-plus-w-khanh"));
    await fireEvent.press(screen.getByTestId("log-day-submit"));
    expect(onSubmit).toHaveBeenCalledWith([
      { worker_id: "w-khanh", shift_type: "full", supplement_hours: 1 },
    ]);
  });
});
