/**
 * Wave 7, the Mac's round-3 native regressions 1 (tab bar) and 2 (rows stacked into columns).
 *
 * On a phone, NativeWind's css-interop wraps View, Text, Pressable and the other core components
 * and rebuilds their `style` from `className` plus the inline `style`. A style given as a
 * function (`style={({ pressed }) => ({ … })}`) goes through `{ ...declaration }` there, which
 * makes an empty object: every rule of the function is lost, whether or not the element has a
 * className (react-native-css-interop 0.2.6, runtime/native/native-interop.js, `applyRules`).
 * react-native-web keeps the function, so Expo web looked right.
 *
 * jest-expo never saw it: css-interop registers its wrappers only outside NODE_ENV=test
 * (runtime/wrap-jsx.js). This file registers them as the phone does, then reads the style each
 * host view really receives, on the native platform jest-expo runs (iOS).
 */
import "react-native-css-interop/dist/runtime/components";

import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

import { render, screen } from "@testing-library/react-native";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import { FloatingTabBar } from "@/components/shell/floating-tab-bar";
import { OwedRow } from "@/features/labor/owed-workers";
import { TickRow } from "@/features/labor/pay-month-sheet";
import { TAB_BAR } from "@/theme/tokens";
import { SAFE_AREA_METRICS, tabBarProps } from "./helpers/release-qa-fixtures";

jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: "light" }),
}));
jest.mock("expo-router", () => ({
  usePathname: () => "/",
}));
let mockWorkerMode = false;
jest.mock("@/features/labor/use-worker-mode", () => ({
  useWorkerMode: () => ({ workerMode: mockWorkerMode, pending: false }),
}));
jest.mock("@/components/shell/shell-context", () => ({
  useShell: () => ({
    sheet: null,
    openSheet: jest.fn(),
    toggleSheet: jest.fn(),
    closeSheet: jest.fn(),
    tabBarHeight: 82,
    setTabBarHeight: jest.fn(),
  }),
}));

const flat = (testID: string) =>
  (StyleSheet.flatten(screen.getByTestId(testID).props.style as never) ??
    {}) as Record<string, unknown>;

afterEach(async () => {
  mockWorkerMode = false;
  await i18n.changeLanguage("vi");
});

describe("on the phone (css-interop as on a device)", () => {
  it("the cause: a style function loses every rule, a style object keeps them", async () => {
    expect(Platform.OS).not.toBe("web");
    await render(
      <View>
        <Pressable
          testID="as-function"
          style={() => ({ flexDirection: "row", minHeight: 56 })}
        />
        <Pressable
          testID="as-object"
          style={{ flexDirection: "row", minHeight: 56 }}
        />
      </View>,
    );
    expect(flat("as-function").flexDirection).toBeUndefined();
    expect(flat("as-object")).toMatchObject({
      flexDirection: "row",
      minHeight: 56,
    });
  });

  it("tab bar: every item takes its share, is 48 high, and the active one sits on the pill", async () => {
    await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <FloatingTabBar {...tabBarProps(undefined, 0)} />
      </SafeAreaProvider>,
    );
    for (const key of ["index", "expenses", "labor", "planning", "menu"]) {
      expect(flat(`tab-${key}`)).toMatchObject({
        flexGrow: 1,
        flexShrink: 1,
        height: 48,
        paddingHorizontal: 4,
        alignItems: "center",
        justifyContent: "center",
      });
    }
    expect(flat("tab-index").backgroundColor).toBe(TAB_BAR.light.activePill);
    expect(flat("tab-expenses").backgroundColor).toBeUndefined();
  });

  it("worker tab bar: the four items too", async () => {
    mockWorkerMode = true;
    await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <FloatingTabBar {...tabBarProps(undefined, 1)} />
      </SafeAreaProvider>,
    );
    for (const key of ["index", "expenses", "labor", "planning"]) {
      expect(flat(`tab-${key}`)).toMatchObject({ flexGrow: 1, height: 48 });
    }
    expect(flat("tab-expenses").backgroundColor).toBe(TAB_BAR.light.activePill);
  });

  it("Trả cả tháng: tick | name | amount on one line of at least 56", async () => {
    await render(
      <View>
        <TickRow
          worker={{
            worker_id: "w1",
            name: "Lucas Dubois",
            is_active: true,
            owed: "1100.00",
            overpaid: "0.00",
            unassigned_paid: "0.00",
            months: [],
          }}
          ticked
          first={false}
          onToggle={() => {}}
        />
      </View>,
    );
    expect(flat("pay-month-row-w1")).toMatchObject({
      flexDirection: "row",
      alignItems: "center",
      minHeight: 56,
      borderTopWidth: 1,
    });
  });

  it("Lương: name and months | amount | chevron on one line of at least 60", async () => {
    await render(
      <View>
        <OwedRow
          testID="owed-w1"
          name="Đinh Văn Cường"
          amount="4 202,50 €"
          caption="2 tháng chưa trả"
          first
          onPress={() => {}}
        />
      </View>,
    );
    expect(flat("owed-w1")).toMatchObject({
      flexDirection: "row",
      alignItems: "center",
      minHeight: 60,
      borderTopWidth: 0,
    });
  });
});

/**
 * Guard: no style function on any element of the app's own code. Lane MB's file below is listed
 * until MB's wave-7 commit replaces it (native-rootcause.md); remove the entry with that commit.
 */
const ALLOWED_UNTIL_MB_FIXES = new Set<string>([
  "src/components/shell/chat-fab.tsx",
]);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === "__tests__" ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

it("no element of app/ or src/ takes its style as a function", () => {
  const root = join(__dirname, "..", "..");
  const offenders = [join(root, "app"), join(root, "src")]
    .flatMap(sources)
    .map((path) => relative(root, path))
    .filter((path) =>
      /style=\{\s*\(/.test(readFileSync(join(root, path), "utf8")),
    )
    .filter((path) => !ALLOWED_UNTIL_MB_FIXES.has(path));
  expect(offenders).toEqual([]);
});
