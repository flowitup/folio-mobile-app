import { render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import { FloatingTabBar } from "@/components/shell/floating-tab-bar";
import { TAB_BAR } from "@/theme/tokens";
import { SAFE_AREA_METRICS, tabBarProps } from "./helpers/release-qa-fixtures";

/**
 * L0-13, S3-MOB-2 (design spec §1.2), then S3-MOB-16 (P1): the bar, the active pill and the
 * active label take their colours from TAB_BAR in each scheme — light is the deeper olive
 * #3f5e36 with a #2a4320 label on the white pill; dark is #34482b with #e6efdc marks, a #1f2e17
 * label on the active pill and the 1 px #71905f edge (P1-final.md §2, was #2f3d27 / #5d7350 /
 * #dfe9d6).
 */
const P1_BAR = {
  light: { bar: "#3f5e36", activePill: "#ffffff", activeMark: "#2a4320" },
  dark: { bar: "#34482b", activePill: "#e6efdc", activeMark: "#1f2e17" },
} as const;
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

  it("is P1's olive bar, pill and label", async () => {
    await renderBar();
    const pill = styleOf("floating-tab-bar-pill");
    expect(pill.backgroundColor).toBe(P1_BAR[scheme].bar);
    expect(styleOf("tab-index").backgroundColor).toBe(
      P1_BAR[scheme].activePill,
    );
    const label = within(screen.getByTestId("tab-index")).getByText(
      "Tổng quan",
    );
    expect(StyleSheet.flatten(label.props.style).color).toBe(
      P1_BAR[scheme].activeMark,
    );
    if (scheme === "dark") {
      expect(pill).toMatchObject({ borderWidth: 1, borderColor: "#71905f" });
    }
  });
});
