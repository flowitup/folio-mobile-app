/**
 * Wave 7, native regression 2, second cause (native-rootcause.md, cause 2): React Native's own
 * layout engine. jest-expo has no layout engine, so the device behaviour is proven by a run of
 * React Native 0.86's Yoga (dev/mobile-a-evidence/w7/yoga-sim.cpp); this file pins the shape the
 * button must keep on the phone, with css-interop's wrappers on as on a device.
 */
import "react-native-css-interop/dist/runtime/components";

import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { Button } from "@/components/ui/button";

const flat = (testID: string) =>
  (StyleSheet.flatten(screen.getByTestId(testID).props.style as never) ??
    {}) as Record<string, unknown>;

/**
 * The second native cause, React Native's own layout engine: Yoga runs with every erratum on
 * (YogaLayoutableShadowNode.cpp, `YGErrataAll`), including StretchFlexBasis. A child with
 * `flexGrow` inside a box measured "fit-content" then stretches that box to all the room there
 * is. The button label had `flexGrow: 1` (R2, so that it spans the button): a button without a
 * width in a row took the whole row (Ghi chú "+"), and a `flex: 1` button's label was measured
 * one character per line on Android (the ~380 dp "Trả cả tháng" buttons). The proof is a run of
 * React Native's Yoga itself (lane report, wave 7); here, the shape the button must keep.
 */
describe("Button on the phone", () => {
  it("lays its label across the button in a column, with no flexGrow to stretch a row", async () => {
    await render(<Button testID="b" label="Đăng xuất" />);
    expect(flat("b")).toMatchObject({
      flexDirection: "column",
      alignItems: "stretch",
      justifyContent: "center",
    });
    const label = flat("b-label");
    expect(label.flexGrow ?? 0).toBe(0);
    expect(label.textAlign).toBe("center");
  });

  it("busy: the spinner and the label side by side, still without flexGrow", async () => {
    await render(<Button testID="b" label="Đang lưu" loading />);
    expect(flat("b")).toMatchObject({
      flexDirection: "row",
      alignItems: "center",
    });
    expect(flat("b-label").flexGrow ?? 0).toBe(0);
  });
});
