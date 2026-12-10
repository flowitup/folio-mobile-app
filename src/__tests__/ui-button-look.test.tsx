/**
 * S3-MOB-2: the app button as design spec §2.1 draws it (L1, L8, T-38) and R2 / J2-035
 * ("Đăng" instead of "Đăng nhập" / "Đăng xuất" on Android).
 *
 * Jest cannot reproduce Android's text measuring; what it can hold is the layout that makes
 * the bug harmless: the label spans the button instead of a box sized to its own text, it may
 * wrap, and nothing has a fixed height. Whether the label is whole on a device is listed for
 * the Mac (Android, VI, OTP screen and Cài đặt, 360 dp and font 150 %).
 */

import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import i18n from "@/i18n";
import { BUTTON_MIN_HEIGHT, Button } from "@/components/ui/button";
import { DARK, LIGHT } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "light";
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
}));

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

afterEach(async () => {
  mockScheme = "light";
  await i18n.changeLanguage("vi");
});

describe("button look (design spec §2.1)", () => {
  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: primary is orange with ink text, 16 / 600, radius 12, at least 48 high",
    async (scheme, tokens) => {
      mockScheme = scheme;
      await render(<Button label="Lưu" testID="btn" />);
      const box = flat(screen.getByTestId("btn"));
      expect(box).toMatchObject({
        backgroundColor: tokens.accent,
        borderRadius: 12,
        minHeight: 48,
        paddingHorizontal: 14,
      });
      // Minimum heights only (L8): a wrapped label makes the button taller.
      expect(box.height).toBeUndefined();
      expect(flat(screen.getByTestId("btn-label"))).toMatchObject({
        color: tokens.onAccent,
        fontFamily: "Inter_600SemiBold",
        fontSize: 16,
      });
    },
  );

  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: secondary is an outline with a lineStrong edge; danger uses the danger colours",
    async (scheme, tokens) => {
      mockScheme = scheme;
      await render(
        <>
          <Button label="Hủy" variant="secondary" testID="outline" />
          <Button label="Đăng xuất" variant="danger" testID="danger" />
        </>,
      );
      expect(flat(screen.getByTestId("outline"))).toMatchObject({
        backgroundColor: tokens.card,
        borderWidth: 1,
        borderColor: tokens.lineStrong,
      });
      expect(flat(screen.getByTestId("outline-label")).color).toBe(tokens.ink);
      expect(flat(screen.getByTestId("danger"))).toMatchObject({
        backgroundColor: tokens.card,
        borderColor: tokens.negative,
      });
      expect(flat(screen.getByTestId("danger-label")).color).toBe(
        tokens.negativeInk,
      );
    },
  );

  it("disabled: quiet fill and a muted label, and it takes no press", async () => {
    const onPress = jest.fn();
    await render(
      <Button label="Lưu" disabled onPress={onPress} testID="btn" />,
    );
    const button = screen.getByTestId("btn");
    expect(flat(button).backgroundColor).toBe(LIGHT.paper2);
    expect(flat(screen.getByTestId("btn-label")).color).toBe(LIGHT.muted);
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("busy: the label stays after a 16 px spinner, no second press, announced as busy", async () => {
    const onPress = jest.fn();
    await render(<Button label="Lưu" loading onPress={onPress} testID="btn" />);
    const button = screen.getByTestId("btn");
    expect(screen.getByTestId("btn-label")).toHaveTextContent("Lưu");
    expect(flat(screen.getByTestId("btn-spinner"))).toMatchObject({
      width: 16,
      height: 16,
    });
    // Not the disabled look: the colours stay while it works.
    expect(flat(button).backgroundColor).toBe(LIGHT.accent);
    expect(button.props.accessibilityState).toMatchObject({
      busy: true,
      disabled: true,
    });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("sizes: lg is the 52 sheet-footer button at 18; sm keeps the touch minimum", async () => {
    await render(
      <>
        <Button label="Đăng nhập" size="lg" testID="lg" />
        <Button label="Thử lại" size="sm" testID="sm" />
      </>,
    );
    expect(flat(screen.getByTestId("lg")).minHeight).toBe(52);
    expect(flat(screen.getByTestId("lg-label")).fontSize).toBe(18);
    // Jest runs as iOS: 44 pt there, 48 dp on Android; never the old 35 dp.
    expect(flat(screen.getByTestId("sm")).minHeight).toBe(BUTTON_MIN_HEIGHT.sm);
    expect(BUTTON_MIN_HEIGHT.sm).toBeGreaterThanOrEqual(44);
    expect(
      flat(screen.getByTestId("sm-label")).fontSize,
    ).toBeGreaterThanOrEqual(12);
  });
});

describe('R2: "Đăng nhập" and "Đăng xuất" are never cut to "Đăng"', () => {
  it.each(["vi", "fr", "en"] as const)(
    "%s: the sign-in and sign-out labels are whole, may wrap, and span the button",
    async (lang) => {
      await i18n.changeLanguage(lang);
      await render(
        <>
          <Button label={i18n.t("login.verify")} size="lg" testID="in" />
          <Button
            label={i18n.t("home.signOut")}
            variant="danger"
            testID="out"
          />
        </>,
      );
      for (const [id, key] of [
        ["in", "login.verify"],
        ["out", "home.signOut"],
      ] as const) {
        const text = screen.getByTestId(`${id}-label`);
        expect(text).toHaveTextContent(i18n.t(key));
        // No one-line clamp: a label too long for the button wraps instead of being cut.
        expect(text.props.numberOfLines).toBeUndefined();
        expect(text.props.textBreakStrategy).toBe("simple");
        // The label box spans the button, so it is laid out wider than its own text: the button
        // is a column that stretches it across, never a growing label (a growing label stretched
        // the button itself on the phone, native-rootcause.md cause 2).
        expect(flat(screen.getByTestId(id))).toMatchObject({
          flexDirection: "column",
          alignItems: "stretch",
        });
        expect(flat(text).flexGrow ?? 0).toBe(0);
        expect(flat(text).textAlign).toBe("center");
      }
    },
  );
});
