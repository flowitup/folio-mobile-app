/**
 * T-17 (J1-008, J2-028, D2-001): an expense opened from Chi phí, or "Chi phí mới" opened from
 * Tổng quan, lit "Menu" instead of "Chi phí". The bar read the section from the nested stack
 * state of the `projects/[id]` tab route, which does not exist yet on the first render after a
 * push (the section stack mounts later and is dropped on blur). The bar now reads the URL path,
 * which is known from the first render, whatever the way in (list, home button, deep link).
 */

import { render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import { FloatingTabBar } from "@/components/shell/floating-tab-bar";
import { sectionTabOfPath } from "@/components/shell/tabs-config";
import { SAFE_AREA_METRICS } from "./helpers/release-qa-fixtures";

let mockPathname = "/";
jest.mock("expo-router", () => ({
  usePathname: () => mockPathname,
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

const ROUTES = [
  "index",
  "expenses",
  "labor",
  "planning",
  "billing",
  "library",
  "inventory",
  "settings",
  "company",
  "projects/[id]",
];

/**
 * Tab-bar props as the navigator hands them on the first render after a push or a deep link:
 * the `projects/[id]` route is focused and carries no nested `state` yet.
 */
function firstRenderProps(focused: string) {
  return {
    state: {
      index: ROUTES.indexOf(focused),
      routes: ROUTES.map((name) => ({ key: `${name}-key`, name })),
    },
    navigation: {
      emit: jest.fn(() => ({ defaultPrevented: false })),
      navigate: jest.fn(),
    },
  } as unknown as Parameters<typeof FloatingTabBar>[0];
}

function litTabs(): string[] {
  return ["index", "expenses", "labor", "planning", "menu"].filter(
    (key) =>
      screen.getByTestId(`tab-${key}`).props.accessibilityState?.selected,
  );
}

describe("sectionTabOfPath — the tab a project section path keeps lit", () => {
  it.each([
    ["/projects/p1/invoices/new", "expenses"],
    ["/projects/p1/invoices/inv-42", "expenses"],
    ["/projects/p1/invoices/inv-42/edit", "expenses"],
    ["/projects/p1/salaries", "labor"],
    ["/projects/p1/labor", "labor"],
    ["/projects/p1/planning", "planning"],
    ["/projects/p1/invoices/new?prefill=1", "expenses"],
  ])("%s → %s", (path, tab) => {
    expect(sectionTabOfPath(path)).toBe(tab);
  });

  it.each([
    "/projects/p1",
    "/projects/p1/notes",
    "/projects/p1/chiffrage",
    "/projects/p1/documents",
    "/expenses",
    "/settings/labor-roles",
    "/",
    "",
    undefined,
  ])("leaves %s to the Menu item (null)", (path) => {
    expect(sectionTabOfPath(path)).toBeNull();
  });
});

describe("FloatingTabBar on the first render after a push or a deep link", () => {
  beforeAll(async () => {
    await i18n.changeLanguage("vi");
  });

  function renderBar(pathname: string, focused = "projects/[id]") {
    mockPathname = pathname;
    return render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <FloatingTabBar {...firstRenderProps(focused)} />
      </SafeAreaProvider>,
    );
  }

  it.each([
    ["an expense detail", "/projects/p1/invoices/inv-42", "expenses"],
    ['"Chi phí mới"', "/projects/p1/invoices/new", "expenses"],
    ["the expense edit form", "/projects/p1/invoices/inv-42/edit", "expenses"],
    ["Lương (salaries)", "/projects/p1/salaries", "labor"],
    ["the project planning", "/projects/p1/planning", "planning"],
  ])("%s lights its tab, not Menu", async (_label, path, tab) => {
    await renderBar(path);
    expect(litTabs()).toEqual([tab]);
  });

  it("a Menu section (notes) keeps Menu lit", async () => {
    await renderBar("/projects/p1/notes");
    expect(litTabs()).toEqual(["menu"]);
  });

  it("a tab root still lights itself", async () => {
    await renderBar("/expenses", "expenses");
    expect(litTabs()).toEqual(["expenses"]);
  });
});
