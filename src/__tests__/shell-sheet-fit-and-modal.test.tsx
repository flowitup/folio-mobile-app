/**
 * The shell sheets (switcher, Menu, account, bell, help) cut their rows off: the switcher showed
 * 5 of 11 sites in a fixed 340 px list with "+ Công trình mới" right under a half-cut row, and
 * the Menu stopped at 62 % of the screen with no scroll cue. They were not modal for screen
 * readers either: the scrim was an unnamed button and VoiceOver walked on into the screen behind.
 *
 * `fireEvent` is awaited throughout: on React Native Testing Library 14 it resolves
 * asynchronously.
 */

import {
  act,
  fireEvent,
  isHiddenFromAccessibility,
  render,
  screen,
} from "@testing-library/react-native";
import { useEffect } from "react";
import {
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
} from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Metrics } from "react-native-safe-area-context";

import { ShellProvider, useShell } from "@/components/shell/shell-context";
import {
  ShellSheet,
  ShellSheetBackground,
  ShellSheetScroll,
} from "@/components/shell/shell-sheet";
import i18n from "@/i18n";

jest.mock("expo-router", () => ({ usePathname: () => "/" }));

/** iPhone 13: 47 pt status bar, 34 pt home indicator. */
const IPHONE_13: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const TAB_BAR = 98;

function Opener() {
  const { sheet, openSheet, setTabBarHeight } = useShell();
  // What the floating tab bar reports from its onLayout.
  useEffect(() => setTabBarHeight(TAB_BAR), [setTabBarHeight]);
  return (
    <Pressable testID="open" onPress={() => openSheet("menu")}>
      <Text testID="state">{sheet ?? "none"}</Text>
    </Pressable>
  );
}

function Sheet() {
  const { sheet } = useShell();
  return (
    <ShellSheet open={sheet === "menu"} testID="probe-sheet">
      <Text>Inside the sheet</Text>
    </ShellSheet>
  );
}

async function renderShell() {
  await render(
    <SafeAreaProvider initialMetrics={IPHONE_13}>
      <ShellProvider>
        <ShellSheetBackground>
          <Opener />
          <Text>Behind the sheet</Text>
        </ShellSheetBackground>
        <Sheet />
      </ShellProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.press(screen.getByTestId("open"));
}

describe("shell sheet", () => {
  afterEach(async () => {
    await i18n.changeLanguage("vi");
  });

  it("names the scrim, so a screen reader announces how to close the sheet", async () => {
    await i18n.changeLanguage("vi");
    await renderShell();

    expect(
      screen.getByTestId("shell-sheet-scrim").props.accessibilityLabel,
    ).toBe("Đóng");

    await i18n.changeLanguage("en");
    expect(screen.getByLabelText("Close")).toBeTruthy();
  });

  it("is never taller than the room between the status bar and the tab bar", async () => {
    await renderShell();

    const { height } = Dimensions.get("window");
    const panel = StyleSheet.flatten(
      screen.getByTestId("probe-sheet-panel").props.style,
    );
    // Window − status bar − tab bar (it already holds the home indicator) − 16 pt of scrim.
    expect(panel.maxHeight).toBe(height - 47 - TAB_BAR - 16);
    // Anchored on the tab bar, not wherever the layout put it.
    expect(panel).toMatchObject({ position: "absolute", bottom: 0 });
  });

  it("keeps VoiceOver and TalkBack inside the open sheet", async () => {
    await renderShell();

    const sheet = screen.getByTestId("probe-sheet");
    expect(sheet.props.accessibilityViewIsModal).toBe(true);
    expect(screen.getByText("Inside the sheet")).toBeTruthy();
    const behind = screen.getByText("Behind the sheet", {
      includeHiddenElements: true,
    });
    expect(isHiddenFromAccessibility(behind)).toBe(true);

    await fireEvent.press(screen.getByTestId("shell-sheet-scrim"));
    expect(
      screen.getByTestId("state", { includeHiddenElements: true }),
    ).toHaveTextContent("none");
    expect(isHiddenFromAccessibility(behind)).toBe(false);
  });

  it("closes on the VoiceOver escape gesture, like the scrim", async () => {
    await renderShell();

    await fireEvent(screen.getByTestId("probe-sheet"), "accessibilityEscape");
    expect(
      screen.getByTestId("state", { includeHiddenElements: true }),
    ).toHaveTextContent("none");
  });
});

describe("ShellSheetScroll", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("gives way to the panel cap, shows its indicator and bounces", async () => {
    jest.useFakeTimers();
    const flash = jest.spyOn(
      ScrollView.prototype as unknown as { flashScrollIndicators: () => void },
      "flashScrollIndicators",
    );
    await render(
      <ShellSheetScroll testID="rows">
        <Text>row</Text>
      </ShellSheetScroll>,
    );

    const rows = screen.getByTestId("rows");
    expect(StyleSheet.flatten(rows.props.style).flexShrink).toBe(1);
    expect(rows.props.showsVerticalScrollIndicator).toBe(true);
    expect(rows.props.persistentScrollbar).toBe(true);
    expect(rows.props.bounces).not.toBe(false);

    // Flashed once the slide-in is over, so a list longer than the panel says so.
    expect(flash).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(220);
    });
    expect(flash).toHaveBeenCalledTimes(1);
  });
});
