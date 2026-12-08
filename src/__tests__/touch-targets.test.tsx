import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import {
  ProjectTopBar,
  TOP_BAR_TOUCH,
} from "@/components/shell/project-top-bar";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { ShellProvider } from "@/components/shell/shell-context";
import { NeedsActionCard } from "@/features/dashboard/needs-action-card";

import { SAFE_AREA_METRICS } from "./helpers/release-qa-fixtures";

/**
 * Touch targets reach the platform minimum on the top bar and the home "Cần xử lý" rows (J2-004,
 * D2-017). Each top-bar control is drawn at least BUTTON_MIN_HEIGHT.sm (44 pt iOS, 48 dp
 * Android), with no hit slop (wave 7, item 5); each home row is at least 44 pt tall.
 *
 * Geometry is the phone's, not Expo web's: NativeWind compiles 1rem to 14 pt on iOS and Android
 * (`inlineRem`, default 14), so `h-10` is 35 pt and `gap-2` 7 pt there. Hit slop only exists on
 * the phone (react-native-web's Pressable ignores it).
 */
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/",
  useFocusEffect: (cb: () => undefined | (() => void)) => {
    cb();
  },
}));

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: { id: "u1", email: "chef@example.com", companies: [] },
  }),
}));

jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({
    projectId: "p1",
    project: { id: "p1", name: "Villa Les Oliviers", my_permissions: [] },
    projects: [],
    isPending: false,
    isError: false,
    refetch: jest.fn(),
    select: jest.fn(),
  }),
}));

jest.mock("@/features/notes/notes-api", () => ({
  useNotifications: () => ({ data: { items: [], attendance_pending: [] } }),
  useDismissNotification: () => ({ mutate: jest.fn(), isPending: false }),
  useMarkActivityRead: () => ({ mutate: jest.fn() }),
}));

type Tone = "paper" | "ink";

const IOS_MIN = 44;

async function renderBar(tone: Tone) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  await render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <QueryClientProvider client={queryClient}>
        <ShellProvider>
          <ProjectTopBar tone={tone} />
        </ShellProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});

afterAll(async () => {
  await i18n.changeLanguage("en");
});

describe.each(["paper", "ink"] as const)("%s top bar", (tone) => {
  it("draws each control at least the platform's touch minimum, never through a hit slop", async () => {
    await renderBar(tone);
    // Wave 7, item 5: Android measured 35 dp (h-10 is 35 pt on the phone, 1rem = 14 pt).
    expect(TOP_BAR_TOUCH).toBe(BUTTON_MIN_HEIGHT.sm);
    expect(TOP_BAR_TOUCH).toBeGreaterThanOrEqual(IOS_MIN);
    const switcher = screen.getByTestId("top-bar-switcher");
    expect(StyleSheet.flatten(switcher.props.style)).toMatchObject({
      minHeight: TOP_BAR_TOUCH,
    });
    expect(switcher.props.className).not.toMatch(/\bh-10\b/);
    for (const testID of ["top-bar-help", "top-bar-bell", "top-bar-account"]) {
      const node = screen.getByTestId(testID);
      expect(StyleSheet.flatten(node.props.style)).toMatchObject({
        minWidth: TOP_BAR_TOUCH,
        minHeight: TOP_BAR_TOUCH,
      });
      expect(node.props.className ?? "").not.toMatch(/\b[hw]-10\b/);
      // The frame is the touch area: TalkBack and uiautomator measure it.
      expect(node.props.hitSlop).toBeUndefined();
    }
    expect(switcher.props.hitSlop).toBeUndefined();
  });

  it("keeps the three icon boxes side by side, with no gap between them", async () => {
    await renderBar(tone);
    const actions = screen.getByTestId("project-top-bar-actions");
    expect(actions.props.className).toMatch(/\bflex-row\b/);
    expect(actions.props.className).not.toMatch(/\bgap-/);
  });
});

it("is 48 dp on Android and 44 pt on iOS (BUTTON_MIN_HEIGHT.sm)", () => {
  jest.isolateModules(() => {
    jest.doMock("react-native/Libraries/Utilities/Platform", () => {
      const actual = jest.requireActual(
        "react-native/Libraries/Utilities/Platform",
      );
      return {
        ...actual,
        __esModule: true,
        default: { ...(actual.default ?? actual), OS: "android" },
        OS: "android",
      };
    });
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const android = require("@/components/ui/button");
    expect(android.BUTTON_MIN_HEIGHT.sm).toBe(48);
  });
  expect(BUTTON_MIN_HEIGHT.sm).toBe(44);
});

describe('home "Cần xử lý" rows', () => {
  it("draws every row that opens a list at least 44 pt tall on every platform", async () => {
    await render(
      <NeedsActionCard
        laborUnpaid={7887.5}
        companyRefund={{ count: 2, total: 120 }}
        bankRefund={{ count: 3, total: 450 }}
        onPayLabor={jest.fn()}
        onOpenCompanyRefunds={jest.fn()}
        onOpenBankRefunds={jest.fn()}
      />,
    );
    for (const testID of [
      "overview-labor-unpaid",
      "overview-pending-refunds",
      "overview-bank-refunds",
    ]) {
      const className = screen.getByTestId(testID).props.className as string;
      // In px: a rem class (`min-h-11`) would be 38.5 pt on the phone.
      const minHeight = /\bmin-h-\[(\d+)px\]/.exec(className);
      expect(minHeight).not.toBeNull();
      expect(Number(minHeight?.[1])).toBeGreaterThanOrEqual(44);
    }
  });
});
