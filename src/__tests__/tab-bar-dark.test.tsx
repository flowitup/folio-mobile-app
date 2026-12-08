import { render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import { FloatingTabBar } from "@/components/shell/floating-tab-bar";
import { TAB_BAR } from "@/theme/tokens";
import { SAFE_AREA_METRICS, tabBarProps } from "./helpers/release-qa-fixtures";

/**
 * L0-13, then S3-MOB-2 (design spec §1.2): the bar, the active pill and the active label take
 * their colours from TAB_BAR in each scheme — dark is #2f3d27 with #dfe9d6 marks and a
 * #1f2e17 label on the active pill (the sage label on a white tab read 2.43:1).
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
