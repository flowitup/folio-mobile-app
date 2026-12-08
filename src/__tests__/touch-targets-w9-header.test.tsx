import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { ScreenHeader, backArrowFrame } from "@/components/ui/screen-header";
import "@/i18n";

/**
 * Wave 9 (Android round 4, uiautomator bounds): the back arrow of the global screens (Lương,
 * Cài đặt, billing, …) was 35 dp with a hit slop. Its frame is now the platform's touch minimum
 * (`BUTTON_MIN_HEIGHT.sm`), and the growth goes into negative margins so the chevron, the title
 * and the bar's height stay where they were (the frame takes 35 pt of the row, as before).
 */
const MIN = BUTTON_MIN_HEIGHT.sm;
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    back: mockBack,
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe("ScreenHeader back arrow (wave 9)", () => {
  it("draws the frame at the touch minimum, no hit slop, and keeps its 35 pt slot", async () => {
    await render(<ScreenHeader title="Lương" back />);
    const node = screen.getByTestId("header-back");
    expect(typeof node.props.style).not.toBe("function");
    const style = StyleSheet.flatten(node.props.style);
    expect(style).toMatchObject({ width: MIN, height: MIN });
    expect(node.props.hitSlop).toBeUndefined();
    expect(node.props.className ?? "").not.toMatch(/\bh-10\b|\bw-10\b/);
    // The slot in the row is what `-ml-1.5 h-10 w-10` took on the phone: 35 − 5.25 pt across,
    // 35 pt down, so the title and the bar's height do not move.
    const grow = -(style.marginVertical as number);
    expect(MIN - 2 * grow).toBe(35);
    expect(
      (style.marginLeft as number) + MIN + (style.marginRight as number),
    ).toBeCloseTo(35 - 5.25);
    // Never left of the screen: the bar's pl-3 is 10.5 pt on the phone.
    expect(10.5 + (style.marginLeft as number)).toBeGreaterThanOrEqual(0);
    await fireEvent.press(node);
    expect(mockBack).toHaveBeenCalled();
  });
});

describe("backArrowFrame (TL wave 9, MUST-FIX 2)", () => {
  it.each([
    ["iOS", 44, 14],
    ["Android", 48, 14],
    ["web build", 48, 16],
  ])(
    "%s: the frame starts inside the bar and the title keeps its place",
    (_platform, touch, rem) => {
      const frame = backArrowFrame(touch, rem);
      expect(frame).toMatchObject({ width: touch, height: touch });
      // Inside the bar's left padding (pl-3), never past the screen's edge.
      expect(0.75 * rem + frame.marginLeft).toBeGreaterThanOrEqual(0);
      // Takes in the row what `-ml-1.5 w-10` took: the title does not move.
      expect(frame.marginLeft + touch + frame.marginRight).toBeCloseTo(
        2.5 * rem - 0.375 * rem,
      );
      // Takes 2.5 rem of the bar's height, as `h-10` did.
      expect(touch + 2 * frame.marginVertical).toBeCloseTo(2.5 * rem);
    },
  );

  it("Android: the left margin stops at the bar's padding (−10.5), the rest goes right (−7.75)", () => {
    const frame = backArrowFrame(48, 14);
    expect(frame.marginLeft).toBeCloseTo(-10.5);
    expect(frame.marginRight).toBeCloseTo(-7.75);
  });
});
