import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

import i18n from "@/i18n";
import {
  CalendarSheet,
  monthWeeks,
  weekdayInitials,
} from "@/components/ui/calendar-sheet";
import { DatePicker } from "@/components/ui/date-picker";
import { toIsoDate } from "@/lib/format/date";

/**
 * R5 (S3-MOB-3): the Android system date dialog speaks the phone's language, never the app's,
 * and the picker library reads `locale` on iOS only. Android (and the web build) therefore opens
 * the app's own calendar (design spec fallback): month title in the UI language, weeks from
 * Monday, 44 x 44 days, today ringed, the picked day filled; "Hủy" changes nothing, "Chọn" sets
 * the day. iOS keeps its spinner with the app's `locale`.
 */
const mockNativePicker: Record<string, unknown>[] = [];
jest.mock(
  "@react-native-community/datetimepicker",
  () =>
    function DateTimePicker(props: Record<string, unknown>) {
      mockNativePicker.push(props);
      return null;
    },
);

beforeEach(async () => {
  mockNativePicker.length = 0;
  await i18n.changeLanguage("vi");
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await i18n.changeLanguage("en");
});

describe("calendar grid", () => {
  it("lays December 2026 out from Monday, 1 December on a Tuesday", () => {
    const weeks = monthWeeks("2026-12");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(weeks[4].slice(0, 4)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
    ]);
    expect(weeks[4].slice(4)).toEqual([null, null, null]);
    // A month that starts on a Monday has no empty lead cell.
    expect(monthWeeks("2027-02")[0][0]).toBe("2027-02-01");
  });

  it("names the weekdays from Monday in the UI language", () => {
    expect(weekdayInitials("vi-VN")).toEqual([
      "T2",
      "T3",
      "T4",
      "T5",
      "T6",
      "T7",
      "CN",
    ]);
    expect(weekdayInitials("fr-FR")[0]).toBe("L");
    expect(weekdayInitials("en-GB")[6]).toBe("S");
  });
});

describe("CalendarSheet", () => {
  it("titles the month in Vietnamese and moves only on Chọn", async () => {
    const onChoose = jest.fn();
    const onCancel = jest.fn();
    await render(
      <CalendarSheet
        initial="2026-12-08"
        onChoose={onChoose}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByTestId("calendar-month")).toHaveTextContent(
      "Tháng 12 năm 2026",
    );
    expect(screen.getByText("Chọn")).toBeTruthy();
    expect(screen.getByText("Hủy")).toBeTruthy();
    expect(
      screen.getByTestId("calendar-day-2026-12-08").props.accessibilityState,
    ).toMatchObject({ selected: true });

    await fireEvent.press(screen.getByTestId("calendar-day-2026-12-15"));
    expect(onChoose).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("calendar-day-2026-12-15").props.accessibilityState,
    ).toMatchObject({ selected: true });

    await fireEvent.press(screen.getByTestId("calendar-next"));
    expect(screen.getByTestId("calendar-month")).toHaveTextContent(
      "Tháng 1 năm 2027",
    );
    await fireEvent.press(screen.getByTestId("calendar-choose"));
    expect(onChoose).toHaveBeenCalledWith("2026-12-15");

    await fireEvent.press(screen.getByTestId("calendar-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("draws 44 x 44 days, rings today and fills the picked day with ink", async () => {
    const today = toIsoDate(new Date());
    await render(
      <CalendarSheet
        initial="2000-01-15"
        onChoose={jest.fn()}
        onCancel={jest.fn()}
      />,
    );
    const picked = screen.getByTestId("calendar-day-2000-01-15");
    expect(picked.props.className).toContain("h-[44px] w-[44px]");
    expect(picked.props.className).toContain("bg-ink");
    // Today is in another month here: go to it and look for the ring.
    await render(
      <CalendarSheet
        testID="now"
        initial={today === "2000-01-15" ? "2000-01-16" : today}
        onChoose={jest.fn()}
        onCancel={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId(`now-day-${shiftDay(today)}`));
    expect(screen.getByTestId(`now-day-${today}`).props.className).toContain(
      "border-line-strong",
    );
  });

  it("dims the days and the arrows past the bounds", async () => {
    const onChoose = jest.fn();
    await render(
      <CalendarSheet
        initial="2026-11-30"
        minimumDate="2026-12-05"
        maximumDate="2026-12-20"
        onChoose={onChoose}
        onCancel={jest.fn()}
      />,
    );
    // An initial day before the bound opens on the bound itself.
    expect(screen.getByTestId("calendar-month")).toHaveTextContent(
      "Tháng 12 năm 2026",
    );
    expect(
      screen.getByTestId("calendar-day-2026-12-04").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(
      screen.getByTestId("calendar-day-2026-12-21").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(
      screen.getByTestId("calendar-prev").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(
      screen.getByTestId("calendar-next").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByTestId("calendar-choose"));
    expect(onChoose).toHaveBeenCalledWith("2026-12-05");
  });

  it("speaks French and English too", async () => {
    await i18n.changeLanguage("fr");
    await render(
      <CalendarSheet
        initial="2026-12-08"
        onChoose={jest.fn()}
        onCancel={jest.fn()}
      />,
    );
    expect(screen.getByTestId("calendar-month")).toHaveTextContent(
      "Décembre 2026",
    );
    expect(screen.getByText("Choisir")).toBeTruthy();
    expect(screen.getByLabelText("Mois précédent")).toBeTruthy();
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    await render(
      <CalendarSheet
        initial="2026-12-08"
        onChoose={jest.fn()}
        onCancel={jest.fn()}
      />,
    );
    expect(screen.getByText("Choose")).toBeTruthy();
    expect(screen.getByLabelText("Next month")).toBeTruthy();
  });
});

describe("DatePicker per platform", () => {
  it("opens the app's calendar on Android and sets the day on Chọn", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const onChange = jest.fn();
    await render(
      <DatePicker
        testID="day"
        label="Ngày"
        value="2026-12-08"
        onChange={onChange}
      />,
    );
    await fireEvent.press(screen.getByTestId("day"));
    expect(screen.getByTestId("day-calendar-month")).toHaveTextContent(
      "Tháng 12 năm 2026",
    );
    expect(mockNativePicker).toHaveLength(0);

    await fireEvent.press(screen.getByTestId("day-calendar-day-2026-12-24"));
    await fireEvent.press(screen.getByTestId("day-calendar-choose"));
    expect(onChange).toHaveBeenCalledWith("2026-12-24");
    expect(screen.queryByTestId("day-calendar")).toBeNull();
  });

  it("closes on Hủy without changing the day", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const onChange = jest.fn();
    await render(
      <DatePicker testID="day" label="Ngày" value={null} onChange={onChange} />,
    );
    await fireEvent.press(screen.getByTestId("day"));
    await fireEvent.press(screen.getByTestId("day-calendar-cancel"));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByTestId("day-calendar")).toBeNull();
  });

  it("keeps the iOS spinner, in the app's language", async () => {
    expect(Platform.OS).toBe("ios");
    await render(
      <DatePicker
        testID="day"
        label="Ngày"
        value="2026-12-08"
        onChange={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId("day"));
    expect(screen.queryByTestId("day-calendar")).toBeNull();
    expect(mockNativePicker[mockNativePicker.length - 1]).toMatchObject({
      display: "spinner",
      locale: "vi-VN",
    });
  });
});

/** The day after `iso` in the same month, else the day before (to move the pick off today). */
function shiftDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const next = new Date(y, m - 1, d + 1);
  const other = next.getMonth() === m - 1 ? next : new Date(y, m - 1, d - 1);
  return toIsoDate(other);
}
