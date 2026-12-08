import { render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import { FloatingTabBar } from "@/components/shell/floating-tab-bar";
import { TAB_BAR } from "@/theme/tokens";
import { SAFE_AREA_METRICS, tabBarProps } from "./helpers/release-qa-fixtures";

/**
 * L0-13 (interim): in dark mode the pill takes the deep sage tint with ink marks and an ink
 * active tab (11.70:1); the sage label on the white tab read 2.43:1. Light mode is unchanged.
 */
let mockScheme: "light" | "dark" = "light";
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
}));
jest.mock("expo-router", () => ({
  usePathname: () => "/",
}));
jest.mock("@/features/labor/use-worker-mode", () => ({
  useWorkerMode: () => ({ workerMode: false, pending: false }),
}));
jest.mock("@/components/shell/shell-context", () => ({
  useShell: () => ({
    sheet: null,
    openSheet: jest.fn(),
    toggleSheet: jest.fn(),
    closeSheet: jest.fn(),
    tabBarHeight: 72,
    setTabBarHeight: jest.fn(),
  }),
}));

async function renderBar() {
  await render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <FloatingTabBar {...tabBarProps()} />
    </SafeAreaProvider>,
  );
}

const styleOf = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style);

describe.each(["light", "dark"] as const)("%s tab bar", (scheme) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  it("paints the bar, the active tab and its label from TAB_BAR", async () => {
    const colors = TAB_BAR[scheme];
    await renderBar();
    expect(styleOf("floating-tab-bar-pill").backgroundColor).toBe(colors.bar);
    // "Tổng quan" is active (route index 0); the others have no fill.
    expect(styleOf("tab-index").backgroundColor).toBe(colors.activePill);
    expect(styleOf("tab-expenses").backgroundColor).toBeUndefined();
    const label = within(screen.getByTestId("tab-index")).getByText(
      "Tổng quan",
    );
    expect(StyleSheet.flatten(label.props.style).color).toBe(colors.activeMark);
  });
});
