/**
 * iOS note 1, J1-009, J2-020, J3-005 (S3-MOB-2): the chat button's look, as design spec §4
 * rules without the owner — `surface` fill with a `lineStrong` edge (a `line` edge was 1.13:1
 * on the page), `ink` icon, and the unread count as an `accent` badge with `onAccent` text,
 * Inter 600 at 12, at least 20 × 20, ringed in the page colour. A screen reader hears the count
 * as the button's value. Position, size, hiding and the end-of-list reserve stay as they were.
 *
 * Option C (a thin tab on the right edge) changes the button's shape and place: it waits for
 * the owner, so it sits behind `CHAT_FAB_EDGE_TAB`, which stays off.
 */

import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import {
  CHAT_FAB_EDGE_TAB,
  CHAT_FAB_RESERVE,
  ChatFab,
} from "@/components/shell/chat-fab";
import { DARK, LIGHT } from "@/theme/tokens";
import { SAFE_AREA_METRICS } from "./helpers/release-qa-fixtures";

let mockScheme: "light" | "dark" = "light";
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/expenses",
}));

const TAB_BAR_STRIP = 72;
jest.mock("@/components/shell/shell-context", () => ({
  useShell: () => ({ sheet: null, tabBarHeight: 72 }),
}));

jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({ projectId: "p1" }),
}));

let mockUnread: number[] = [];
jest.mock("@/features/chat/chat-api", () => ({
  useChatEnabled: () => true,
  useChatChannels: () => ({
    data: mockUnread.map((unread_count, at) => ({
      key: `project:p${at}`,
      unread_count,
    })),
  }),
}));

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

async function renderFab(edgeTab?: boolean) {
  await render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      {edgeTab === undefined ? <ChatFab /> : <ChatFab edgeTab={edgeTab} />}
    </SafeAreaProvider>,
  );
  return screen.getByTestId("chat-fab");
}

afterEach(() => {
  mockScheme = "light";
  mockUnread = [];
  mockPush.mockClear();
});

describe("chat button look (design spec §4)", () => {
  it("option C is off: the round button is what ships", async () => {
    expect(CHAT_FAB_EDGE_TAB).toBe(false);
    const fab = await renderFab();
    const style = flat(fab);
    // Place unchanged: 12 above the bar strip.
    expect(style.bottom).toBe(TAB_BAR_STRIP + 12);
    expect(style.right).not.toBe(0);
  });

  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: surface fill and a lineStrong edge, never the faint line",
    async (scheme, tokens) => {
      mockScheme = scheme;
      const style = flat(await renderFab());
      expect(style.backgroundColor).toBe(tokens.card);
      expect(style.borderColor).toBe(tokens.lineStrong);
      expect(style.borderColor).not.toBe(tokens.line);
    },
  );

  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: the unread badge is accent with onAccent text, Inter 600 at 12, at least 20 × 20, ringed in the page colour",
    async (scheme, tokens) => {
      mockScheme = scheme;
      mockUnread = [3, 2];
      await renderFab();
      const badge = flat(screen.getByTestId("chat-fab-badge"));
      expect(badge).toMatchObject({
        backgroundColor: tokens.accent,
        minWidth: 20,
        minHeight: 20,
        borderWidth: 2,
        borderColor: tokens.paper,
      });
      // Minimum sizes only: the badge grows with the system text size, never cuts the count.
      expect(badge.height).toBeUndefined();
      const text = screen.getByTestId("chat-fab-badge-text");
      expect(text).toHaveTextContent("5");
      expect(flat(text)).toMatchObject({
        fontFamily: "Inter_600SemiBold",
        fontSize: 12,
        color: tokens.onAccent,
      });
    },
  );

  it("the screen reader hears the count the badge shows, with the button's name", async () => {
    mockUnread = [4, 1];
    const fab = await renderFab();
    expect(fab.props.accessibilityLabel).toBe("Mở trò chuyện");
    expect(fab.props.accessibilityValue).toEqual({ text: "5" });
  });

  it("no unread message: no badge and no value", async () => {
    const fab = await renderFab();
    expect(screen.queryByTestId("chat-fab-badge")).toBeNull();
    expect(fab.props.accessibilityValue?.text).toBeUndefined();
  });

  it("opens the chat on the selected project's thread, as before", async () => {
    const fab = await renderFab();
    fireEvent.press(fab);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/chat",
      params: { channel: "project:p1" },
    });
  });
});

describe("option C, the edge tab (behind CHAT_FAB_EDGE_TAB)", () => {
  it("is a 28 × 56 tab on the right edge, 8 above the bar strip, inside the end-of-list reserve", async () => {
    const fab = await renderFab(true);
    const style = flat(fab);
    expect(style).toMatchObject({
      right: 0,
      width: 28,
      minHeight: 56,
      bottom: TAB_BAR_STRIP + 8,
      borderTopLeftRadius: 14,
      borderBottomLeftRadius: 14,
      borderRightWidth: 0,
      backgroundColor: LIGHT.card,
      borderColor: LIGHT.lineStrong,
    });
    // 8 + 56 + 12 above the strip: the reserve every tab scroller keeps still covers it.
    expect(
      (style.bottom as number) - TAB_BAR_STRIP + 56 + 12,
    ).toBeLessThanOrEqual(CHAT_FAB_RESERVE);
    // Touch area 48 × 56: 20 more on the left of the 28 drawn.
    expect(fab.props.hitSlop).toEqual({ left: 20 });
  });

  it.each([
    [9, "9"],
    [10, "9+"],
    [23, "9+"],
  ])(
    "%i unread: the badge inside the tab says %s, the value says the real count",
    async (count, shown) => {
      mockUnread = [count];
      const fab = await renderFab(true);
      expect(screen.getByTestId("chat-fab-badge-text")).toHaveTextContent(
        shown,
      );
      expect(fab.props.accessibilityValue).toEqual({ text: String(count) });
      // Inside the tab the badge needs no ring and does not hang outside it.
      const badge = flat(screen.getByTestId("chat-fab-badge"));
      expect(badge.position).toBeUndefined();
      expect(badge.borderWidth).toBeUndefined();
    },
  );

  it("styles the tab with an object and dims it with active:, never a style function (native-rootcause.md, cause 1)", async () => {
    const fab = await renderFab(true);
    // css-interop turns a function-valued style into {} on iOS and Android.
    expect(typeof fab.props.style).not.toBe("function");
    expect(fab.props.className).toMatch(/\bactive:opacity-70\b/);
  });

  it("still one tap to the chat", async () => {
    const fab = await renderFab(true);
    fireEvent.press(fab);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });
});
