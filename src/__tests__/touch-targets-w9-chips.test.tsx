import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { ChipRow } from "@/components/ui/chip";

/**
 * Wave 9 (Android round 4, uiautomator bounds): the filter chips of Chi phí, of Nhân công ›
 * Tổng hợp ("Tất cả / 2026") and of Kho were 34 dp tall. Each chip's frame is now at least the
 * platform's touch minimum (`BUTTON_MIN_HEIGHT.sm`: 44 pt iOS, 48 dp Android and the web
 * build), never through a hit slop; the 34px pill keeps its drawn size inside the frame.
 */
const MIN = BUTTON_MIN_HEIGHT.sm;

function flat(testID: string) {
  const node = screen.getByTestId(testID);
  expect(typeof node.props.style).not.toBe("function");
  return { node, style: StyleSheet.flatten(node.props.style) ?? {} };
}

describe("ChipRow (wave 9 touch frames)", () => {
  const options = [
    { value: "all", label: "Tất cả" },
    { value: "2026", label: "2026" },
  ] as const;

  it("draws each chip's frame at the touch minimum and keeps the 34px pill inside it", async () => {
    await render(
      <ChipRow
        testID="scope"
        options={[...options]}
        value="all"
        onChange={() => {}}
      />,
    );
    for (const { value } of options) {
      const { node, style } = flat(`scope-${value}`);
      expect(style).toMatchObject({ minHeight: MIN, justifyContent: "center" });
      expect(node.props.className ?? "").not.toMatch(/h-\[34px\]/);
      expect(node.props.hitSlop).toBeUndefined();
      expect(screen.getByTestId(`scope-${value}-pill`).props.className).toMatch(
        /\bh-\[34px\] justify-center rounded-full border px-\[13px\]/,
      );
    }
    expect(screen.getByTestId("scope-all-pill").props.className).toMatch(
      /\bborder-ink bg-ink\b/,
    );
    expect(screen.getByTestId("scope-2026-pill").props.className).toMatch(
      /\bborder-line-2 bg-transparent\b/,
    );
  });

  it("lets the scroller be as tall as its frames (no 34px cap) and still selects", async () => {
    const onChange = jest.fn();
    await render(
      <ChipRow
        testID="scope"
        options={[...options]}
        value="all"
        onChange={onChange}
      />,
    );
    const { node, style } = flat("scope");
    expect(node.props.className ?? "").not.toMatch(/max-h-/);
    expect(style.flexGrow).toBe(0);
    expect(style.flexShrink).toBe(0);
    expect(screen.getByTestId("scope-2026").props.accessibilityState).toEqual({
      selected: false,
    });
    await fireEvent.press(screen.getByTestId("scope-2026"));
    expect(onChange).toHaveBeenCalledWith("2026");
  });
});
