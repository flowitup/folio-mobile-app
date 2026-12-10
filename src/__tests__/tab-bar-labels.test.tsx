/**
 * C5 = A, L32, J2-016 (S3-MOB-2): the green floating bar shows a label under every item, not
 * only under the active one — five items, four in worker mode (no Menu) — in Vietnamese, French
 * and English. Items take their label's width plus an equal share of the free space (no more
 * `flex: 2.8` for the active item). At 360 dp the strip's side padding is 12 and the labels do
 * not follow the system text size; from 380 dp they follow it up to 115 % (design spec §3.2).
 *
 * Jest cannot measure pixels: whether "Main-d'œuvre" fits at 360 dp and at font 150 % is a
 * device check (Android 360 dp, iPhone, font scale 150 %), listed in the lane report.
 */

import { render, screen, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import {
  FloatingTabBar,
  TAB_BAR_HEIGHT,
  tabBarSidePadding,
  tabLabelMaxScale,
} from "@/components/shell/floating-tab-bar";
import { TAB_BAR } from "@/theme/tokens";
import { SAFE_AREA_METRICS, tabBarProps } from "./helpers/release-qa-fixtures";

let mockScheme: "light" | "dark" = "light";
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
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
let mockWindowWidth = 360;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: mockWindowWidth,
    height: 780,
    scale: 3,
    fontScale: 1.5,
  }),
}));

const LABELS = {
  vi: ["Tổng quan", "Chi phí", "Nhân công", "Kế hoạch", "Menu"],
  fr: ["Aperçu", "Dépenses", "Main-d'œuvre", "Planning", "Menu"],
  en: ["Overview", "Expenses", "Labor", "Planning", "Menu"],
} as const;
const WORKER_LABELS = {
  vi: ["Chấm công", "Lương", "Hồ sơ", "Kế hoạch"],
  fr: ["Présence", "Salaire", "Profil", "Planning"],
  en: ["Attendance", "Salary", "Profile", "Planning"],
} as const;
const PROJECT_KEYS = ["index", "expenses", "labor", "planning", "menu"];
const WORKER_KEYS = ["index", "expenses", "labor", "planning"];

async function renderBar(index = 0) {
  await render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <FloatingTabBar {...tabBarProps(undefined, index)} />
    </SafeAreaProvider>,
  );
}

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

/** A text node a user can see: drawn, not hidden from view, not see-through, one line. */
function expectVisibleLabel(itemKey: string, label: string) {
  const item = screen.getByTestId(`tab-${itemKey}`);
  const text = within(item).getByText(label);
  expect(text.props.testID).toBe(`tab-${itemKey}-label`);
  const style = flat(text);
  expect(style.display).not.toBe("none");
  expect(style.opacity ?? 1).not.toBe(0);
  expect(style.fontSize).toBe(12);
  expect(style.lineHeight).toBe(16);
  expect(text.props.numberOfLines).toBe(1);
  // The item's accessible name is its label.
  expect(item.props.accessibilityLabel).toBe(label);
}

afterEach(async () => {
  mockScheme = "light";
  mockWorkerMode = false;
  mockWindowWidth = 360;
  await i18n.changeLanguage("vi");
});

describe.each(["vi", "fr", "en"] as const)("tab labels in %s", (lang) => {
  beforeEach(async () => {
    await i18n.changeLanguage(lang);
  });

  it("every one of the five items has a visible label, active or not", async () => {
    await renderBar(0);
    PROJECT_KEYS.forEach((key, at) =>
      expectVisibleLabel(key, LABELS[lang][at]),
    );
    expect(screen.getAllByRole("tab")).toHaveLength(5);
  });

  it("the labels stay when another tab is active", async () => {
    await renderBar(2);
    PROJECT_KEYS.forEach((key, at) =>
      expectVisibleLabel(key, LABELS[lang][at]),
    );
    expect(
      screen.getByTestId("tab-labor").props.accessibilityState.selected,
    ).toBe(true);
    expect(
      screen.getByTestId("tab-index").props.accessibilityState.selected,
    ).toBe(false);
  });

  it("the worker bar has four labelled items and no Menu", async () => {
    mockWorkerMode = true;
    await renderBar(0);
    WORKER_KEYS.forEach((key, at) =>
      expectVisibleLabel(key, WORKER_LABELS[lang][at]),
    );
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.queryByTestId("tab-menu")).toBeNull();
  });
});

describe("geometry (design spec §3.1, §3.2)", () => {
  it("gives every item the same flex rule: the active one gets no extra width", async () => {
    await renderBar(0);
    for (const key of PROJECT_KEYS) {
      const style = flat(screen.getByTestId(`tab-${key}`));
      expect(style).toMatchObject({
        flexGrow: 1,
        flexBasis: "auto",
        minWidth: 48,
        height: 48,
        borderRadius: 24,
        paddingHorizontal: 4,
      });
      expect(style.flex).toBeUndefined();
    }
  });

  it("draws a 60-high bar with a radius of 30", async () => {
    await renderBar(0);
    expect(flat(screen.getByTestId("floating-tab-bar-pill"))).toMatchObject({
      height: TAB_BAR_HEIGHT,
      borderRadius: 30,
    });
    expect(TAB_BAR_HEIGHT).toBe(60);
  });

  it.each([
    [320, 8, 1],
    [360, 12, 1],
    [375, 16, 1],
    [379, 16, 1],
    [380, 16, 1.15],
    [390, 16, 1.15],
    [411, 16, 1.15],
  ])(
    "at %i dp: side padding %i, labels follow the text size up to %f",
    (width, padding, scale) => {
      expect(tabBarSidePadding(width)).toBe(padding);
      expect(tabLabelMaxScale(width)).toBe(scale);
    },
  );

  it("at 360 dp the labels do not grow with the system text size (font 150 %)", async () => {
    mockWindowWidth = 360;
    await i18n.changeLanguage("fr");
    await renderBar(0);
    expect(flat(screen.getByTestId("floating-tab-bar")).paddingHorizontal).toBe(
      12,
    );
    for (const key of PROJECT_KEYS) {
      const label = screen.getByTestId(`tab-${key}-label`);
      expect(label.props.maxFontSizeMultiplier).toBe(1);
    }
    // The limit case of §3.2 is whole: one line, never a cut word.
    expect(screen.getByTestId("tab-labor-label")).toHaveTextContent(
      "Main-d'œuvre",
    );
  });

  it("from 380 dp the labels follow the text size up to 115 %", async () => {
    mockWindowWidth = 390;
    await renderBar(0);
    expect(flat(screen.getByTestId("floating-tab-bar")).paddingHorizontal).toBe(
      16,
    );
    expect(
      screen.getByTestId("tab-index-label").props.maxFontSizeMultiplier,
    ).toBe(1.15);
  });

  it("offers the iOS large content viewer with the label on every item", async () => {
    await renderBar(0);
    for (const key of PROJECT_KEYS) {
      const item = screen.getByTestId(`tab-${key}`);
      expect(item.props.accessibilityShowsLargeContentViewer).toBe(true);
      expect(item.props.accessibilityLargeContentTitle).toBe(
        item.props.accessibilityLabel,
      );
    }
  });

  it("shows no count badge on any tab", async () => {
    await renderBar(0);
    for (const key of PROJECT_KEYS) {
      const texts = within(screen.getByTestId(`tab-${key}`)).queryAllByText(
        /^\d+$/,
      );
      expect(texts).toHaveLength(0);
    }
  });
});

describe.each(["light", "dark"] as const)("%s colours", (scheme) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  it("paints inactive labels with the mark colour and the active one on its pill", async () => {
    const colors = TAB_BAR[scheme];
    await renderBar(1);
    expect(flat(screen.getByTestId("tab-index-label")).color).toBe(colors.mark);
    expect(flat(screen.getByTestId("tab-expenses-label")).color).toBe(
      colors.activeMark,
    );
    expect(flat(screen.getByTestId("tab-expenses-label")).fontFamily).toBe(
      "Inter_600SemiBold",
    );
    expect(flat(screen.getByTestId("tab-index-label")).fontFamily).toBe(
      "Inter_500Medium",
    );
    const pill = flat(screen.getByTestId("floating-tab-bar-pill"));
    // P1: inactive labels white on the light bar, #e6efdc on the dark one.
    expect(colors.mark).toBe(scheme === "dark" ? "#e6efdc" : "#ffffff");
    if (scheme === "dark") {
      // P1-final.md §3 rule 4: the 1 px edge carries the dark bar (5.26:1 on the page).
      expect(pill).toMatchObject({ borderWidth: 1, borderColor: "#71905f" });
      expect(pill.boxShadow).toBeUndefined();
    } else {
      expect(pill.borderWidth).toBeUndefined();
      expect(pill.boxShadow).toBe(TAB_BAR.light.shadow);
    }
  });
});
