import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { ScreenHeader } from "@/components/ui/screen-header";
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
    // The slot in the row is what `h-10 w-10` took on the phone: 35 pt, so nothing moves.
    const grow = -(style.marginVertical as number);
    expect(MIN - 2 * grow).toBe(35);
    expect(MIN + (style.marginRight as number) - grow).toBe(35);
    // The chevron stays where `-ml-1.5` (5.25 pt) put it.
    expect((style.marginLeft as number) + grow).toBeCloseTo(-5.25);
    await fireEvent.press(node);
    expect(mockBack).toHaveBeenCalled();
  });
});
