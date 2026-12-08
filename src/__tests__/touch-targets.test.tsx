import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import {
  ProjectTopBar,
  TOP_BAR_HIT_SLOP,
} from "@/components/shell/project-top-bar";
import { ShellProvider } from "@/components/shell/shell-context";
import { NeedsActionCard } from "@/features/dashboard/needs-action-card";

import { SAFE_AREA_METRICS } from "./helpers/release-qa-fixtures";

/**
 * Touch targets reach 44 pt on the top bar and the home "Cần xử lý" rows (J2-004, D2-017). The
 * top-bar buttons keep their drawn size and gain a hit slop; each home row is at least 44 pt tall.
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

type Slop = { top?: number; bottom?: number; left?: number; right?: number };
type Tone = "paper" | "ink";

const REM = 14;
/** `h-10` / `w-10` buttons, the 36 pt avatar, and the row they share. */
const BUTTON = 2.5 * REM;
const AVATAR = 36;
const ROW = Math.max(BUTTON, AVATAR);
/** `gap-2` between the buttons. */
const GAP = 0.5 * REM;
/** `paddingTop: insets.top + 8`: the room above the row under the status bar. */
const ROOM_ABOVE = 8;
/** Room below the row inside the bar: ink has none, paper has `pb-2` and its 1 pt line. */
const ROOM_BELOW: Record<Tone, number> = { ink: 0, paper: 0.5 * REM + 1 };
/** Room right of the avatar: `pr-4` on ink, `px-3` on paper. */
const ROOM_RIGHT: Record<Tone, number> = { ink: REM, paper: 0.75 * REM };
const IOS_MIN = 44;
const ANDROID_MIN = 48;

/** Touch height of a button drawn `size` tall in the row, cut at the edges of the bar. */
function touchHeight(size: number, slop: Slop, tone: Tone) {
  const offset = (ROW - size) / 2;
  return (
    size +
    Math.min(slop.top ?? 0, ROOM_ABOVE + offset) +
    Math.min(slop.bottom ?? 0, ROOM_BELOW[tone] + offset)
  );
}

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
  it("keeps the layout the slops are computed for", async () => {
    await renderBar(tone);
    const bar = screen.getByTestId("project-top-bar").props.className as string;
    expect(bar).toMatch(/\bgap-2\b/);
    if (tone === "ink") {
      expect(bar).toMatch(/\bpr-4\b/);
      expect(bar).not.toMatch(/\bpb-/);
    } else {
      expect(bar).toMatch(/\bpx-3\b/);
      expect(bar).toMatch(/\bpb-2\b/);
    }
    expect(screen.getByTestId("top-bar-switcher").props.className).toMatch(
      /\bh-10\b/,
    );
    // Drawn size unchanged.
    for (const testID of ["top-bar-help", "top-bar-bell"]) {
      expect(screen.getByTestId(testID).props.className).toMatch(
        /\bh-10 w-10\b/,
      );
    }
  });

  it("gives each button a touch area of at least 44 pt", async () => {
    await renderBar(tone);
    const drawn: Record<string, { size: number; width?: number }> = {
      "top-bar-switcher": { size: BUTTON },
      "top-bar-help": { size: BUTTON, width: BUTTON },
      "top-bar-bell": { size: BUTTON, width: BUTTON },
      "top-bar-account": { size: AVATAR, width: AVATAR },
    };
    for (const [testID, { size, width }] of Object.entries(drawn)) {
      const slop = screen.getByTestId(testID).props.hitSlop as Slop;
      expect(slop).toBeDefined();
      const height = touchHeight(size, slop, tone);
      expect(height).toBeGreaterThanOrEqual(IOS_MIN);
      // The paper bar has room below the row for the Android size too.
      if (tone === "paper") expect(height).toBeGreaterThanOrEqual(ANDROID_MIN);
      if (width !== undefined) {
        expect(
          width + (slop.left ?? 0) + (slop.right ?? 0),
        ).toBeGreaterThanOrEqual(IOS_MIN);
      }
    }
  });

  it("keeps the touch areas inside the bar's side padding", () => {
    expect(TOP_BAR_HIT_SLOP.avatar.right).toBeLessThanOrEqual(ROOM_RIGHT[tone]);
  });
});

it("never lets two neighbouring touch areas overlap", () => {
  const { switcher, help, bell, avatar } = TOP_BAR_HIT_SLOP;
  expect("right" in switcher).toBe(false);
  // switcher | help
  expect(help.left).toBeLessThanOrEqual(GAP);
  // help | bell
  expect(help.right + bell.left).toBeLessThanOrEqual(GAP);
  // bell | avatar
  expect(bell.right + avatar.left).toBeLessThanOrEqual(GAP);
});

it("stays under the status bar", () => {
  for (const slop of Object.values(TOP_BAR_HIT_SLOP)) {
    expect(slop.top).toBeLessThanOrEqual(ROOM_ABOVE + (ROW - BUTTON) / 2);
  }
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
