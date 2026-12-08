import { fireEvent, render, screen } from "@testing-library/react-native";

import i18n from "@/i18n";
import { DatePicker } from "@/components/ui/date-picker";
import { formatDate } from "@/lib/format/date";

/**
 * L0-15a: a date field announces its label and its value ("Ngày, 8 thg 12, 2026"), not the bare
 * date; the "✕" that clears it says what it does instead of "multiplication sign".
 */
jest.mock("@react-native-community/datetimepicker", () => () => null);

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});

afterAll(async () => {
  await i18n.changeLanguage("en");
});

describe("DatePicker accessible name (L0-15)", () => {
  it("says the label, then the date", async () => {
    await render(
      <DatePicker
        testID="due"
        label="Hạn chót"
        value="2026-12-08"
        onChange={jest.fn()}
      />,
    );
    expect(screen.getByTestId("due").props.accessibilityLabel).toBe(
      `Hạn chót, ${formatDate("2026-12-08")}`,
    );
    // The visible date is unchanged.
    expect(screen.getByText(formatDate("2026-12-08"))).toBeTruthy();
  });

  it("says the label and the placeholder while no date is set", async () => {
    await render(
      <DatePicker
        testID="due"
        label="Hạn chót"
        value={null}
        placeholder="Chưa chọn"
        onChange={jest.fn()}
      />,
    );
    expect(screen.getByLabelText("Hạn chót, Chưa chọn")).toBe(
      screen.getByTestId("due"),
    );
  });

  it("says only the label when there is neither a date nor a placeholder", async () => {
    await render(
      <DatePicker
        testID="due"
        label="Hạn chót"
        value={null}
        onChange={jest.fn()}
      />,
    );
    // Not "Hạn chót, —": the dash is drawn, not read.
    expect(screen.getByTestId("due").props.accessibilityLabel).toBe("Hạn chót");
  });

  it("names the clear button after what it clears", async () => {
    const onChange = jest.fn();
    await render(
      <DatePicker
        testID="due"
        label="Hạn chót"
        value="2026-12-08"
        onChange={onChange}
        clearable
      />,
    );
    const clear = screen.getByLabelText("Xóa ngày, Hạn chót");
    expect(clear).toBe(screen.getByTestId("due-clear"));
    expect(clear.props.accessibilityRole).toBe("button");
    await fireEvent.press(clear);
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
