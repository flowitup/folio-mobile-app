/**
 * Wave 7, item 8 (Tech Lead 17:25Z, answer B): the "Tháng 12" pill did nothing when tapped on
 * the iPhone, because the app has no month chooser. The month is plain text and no longer looks
 * like a button: the outline and the fill sit on each round arrow, none around the month.
 */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/month-picker";

describe.each([
  ["paper", true],
  ["ink", true],
  ["paper", false],
] as const)("MonthPicker, tone %s, compact %s", (tone, compact) => {
  it("draws the month as plain text with no outline around it", async () => {
    const onChange = jest.fn();
    await render(
      <MonthPicker
        testID="mp"
        value="2026-12"
        onChange={onChange}
        tone={tone}
        compact={compact}
        prevLabel="Tháng trước"
        nextLabel="Tháng sau"
      />,
    );
    const group = screen.getByTestId("mp");
    expect(group.props.className).not.toMatch(
      /\bborder\b|\brounded-full\b|\bbg-card\b/,
    );
    const label = screen.getByTestId("mp-label");
    expect(label.props.onPress).toBeUndefined();
    expect(label.props.accessibilityRole).toBeUndefined();
    expect(label.props.hitSlop).toBeUndefined();
    if (compact) expect(group.props.className).not.toMatch(/justify-between/);
    else expect(group.props.className).toMatch(/\bjustify-between\b/);
  });

  it("outlines each arrow as a round touch-size button that steps the month", async () => {
    const onChange = jest.fn();
    await render(
      <MonthPicker
        testID="mp"
        value="2026-12"
        onChange={onChange}
        tone={tone}
        compact={compact}
        prevLabel="Tháng trước"
        nextLabel="Tháng sau"
      />,
    );
    for (const id of ["mp-prev", "mp-next"]) {
      const arrow = screen.getByTestId(id);
      expect(arrow.props.accessibilityRole).toBe("button");
      expect(arrow.props.className).toMatch(/\brounded-full\b/);
      expect(arrow.props.className).toMatch(/\bborder\b/);
      expect(arrow.props.className).toMatch(
        tone === "ink"
          ? /\bborder-ink-block-line\b/
          : /\bborder-line\b.*\bbg-card\b/,
      );
      // An object style (never a function: css-interop drops those on iOS and Android).
      expect(typeof arrow.props.style).not.toBe("function");
      expect(StyleSheet.flatten(arrow.props.style)).toMatchObject({
        minWidth: BUTTON_MIN_HEIGHT.sm,
        minHeight: BUTTON_MIN_HEIGHT.sm,
      });
    }
    await fireEvent.press(screen.getByTestId("mp-prev"));
    await fireEvent.press(screen.getByTestId("mp-next"));
    expect(onChange.mock.calls).toEqual([["2026-11"], ["2027-01"]]);
  });
});
