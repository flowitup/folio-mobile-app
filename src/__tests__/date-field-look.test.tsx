import { render, screen } from "@testing-library/react-native";

import { DatePicker } from "@/components/ui/date-picker";

/**
 * S3-MOB-3 (L5, L8): the date field is drawn as the other fields: its label in sentence case
 * at 13 / 500 (no 11 px capitals), the field at least 48 high with the 3:1 `lineStrong` edge and
 * radius 12, and a clear button the size of a touch target.
 */
jest.mock("@react-native-community/datetimepicker", () => () => null);

describe("DatePicker look (L5, L8)", () => {
  it("writes the label in sentence case, 13 px, as the text fields do", async () => {
    await render(
      <DatePicker
        testID="day"
        label="Ngày chụp"
        value="2026-12-08"
        onChange={jest.fn()}
      />,
    );
    const label = screen.getByText("Ngày chụp");
    expect(label.props.className).toContain("text-[13px]");
    expect(label.props.className).not.toContain("uppercase");
    expect(label.props.className).not.toContain("text-[11px]");
  });

  it("draws the field like an input and the clear button at 48", async () => {
    await render(
      <DatePicker
        testID="day"
        label="Ngày chụp"
        value="2026-12-08"
        clearable
        onChange={jest.fn()}
      />,
    );
    const field = screen.getByTestId("day");
    expect(field.props.className).toContain("min-h-[48px]");
    expect(field.props.className).toContain("border-line-strong");
    expect(field.props.className).toContain("rounded-[12px]");
    expect(field.props.className).not.toContain("h-12");
    const clear = screen.getByTestId("day-clear");
    expect(clear.props.className).toContain("min-h-[48px]");
    expect(clear.props.className).toContain("min-w-[48px]");
  });
});
