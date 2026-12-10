import { fireEvent, render, screen } from "@testing-library/react-native";
import { Linking, StyleSheet } from "react-native";

import { LegalLinks } from "@/components/legal-links";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import "@/i18n";

/**
 * Wave 9 (Android round 4, uiautomator bounds): "Trợ giúp" and "Quyền riêng tư" (sign-in,
 * sign-up, onboarding, Cài đặt) were 18 dp tall with a hit slop. Each link is now a frame of at
 * least the platform's touch minimum (`BUTTON_MIN_HEIGHT.sm`), never a hit slop.
 */
const MIN = BUTTON_MIN_HEIGHT.sm;

describe("LegalLinks touch frames (wave 9)", () => {
  it("draws both links at the touch minimum and still opens them", async () => {
    const open = jest
      .spyOn(Linking, "openURL")
      .mockResolvedValue(true as never);
    await render(<LegalLinks />);
    for (const id of ["legal-support", "legal-privacy"]) {
      const node = screen.getByTestId(id);
      expect(typeof node.props.style).not.toBe("function");
      expect(StyleSheet.flatten(node.props.style)).toMatchObject({
        minHeight: MIN,
        minWidth: MIN,
        justifyContent: "center",
      });
      expect(node.props.hitSlop).toBeUndefined();
      expect(node.props.accessibilityRole).toBe("link");
    }
    await fireEvent.press(screen.getByTestId("legal-privacy"));
    expect(open).toHaveBeenCalledWith(
      expect.stringMatching(/\/legal\/privacy$/),
    );
    open.mockRestore();
  });
});
