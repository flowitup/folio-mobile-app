/**
 * S4-H-6 (owner's card C, po.md §8.5, D2's `design/chat-tab/chat-tab.md`): the chat button is a
 * thin tab flush with the right edge, 28 × 56, 8 above the tab bar, `surface` fill with a
 * `lineStrong` edge on top, left and bottom, `ink` icon; touched 48 × 56 (20 on its left, both
 * platforms, ruling 17). The unread count stays on it as an `accent` pill with `onAccent`
 * digits, "9+" from 10, none at 0. A screen reader hears "Mở trò chuyện" and "{n} tin nhắn
 * chưa đọc" (the true number). There is no round button any more and no setting to bring it
 * back.
 */

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState, Keyboard, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import {
  CHAT_FAB_RESERVE,
  CHAT_TAB_HEIGHT,
  CHAT_TAB_WIDTH,
  ChatFab,
  unreadBadgeLabel,
} from "@/components/shell/chat-fab";
import { DARK, LIGHT } from "@/theme/tokens";
import { SAFE_AREA_METRICS } from "./helpers/release-qa-fixtures";

let mockScheme: "light" | "dark" = "light";
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
}));

const mockPush = jest.fn();
let mockPath = "/expenses";
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPath,
}));

const TAB_BAR_STRIP = 72;
let mockShellSheet: string | null = null;
jest.mock("@/components/shell/shell-context", () => ({
  useShell: () => ({ sheet: mockShellSheet, tabBarHeight: 72 }),
}));

jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({ projectId: "p1" }),
}));

let mockUnread: number[] = [];
let mockChatOn = true;
jest.mock("@/features/chat/chat-api", () => ({
  useChatEnabled: () => mockChatOn,
  useChatChannels: () => ({
    data: mockUnread.map((unread_count, at) => ({
      key: `project:p${at}`,
      unread_count,
    })),
  }),
}));

type KeyboardListener = Parameters<typeof Keyboard.addListener>[1];
type KeyboardEvent = Parameters<KeyboardListener>[0];
/** Keyboard listeners the tab registered, by event name. */
let listeners: Record<string, KeyboardListener[]> = {};
let keyboardUp = false;

beforeEach(() => {
  listeners = {};
  keyboardUp = false;
  jest.spyOn(Keyboard, "addListener").mockImplementation((event, listener) => {
    (listeners[event] ??= []).push(listener);
    return { remove: jest.fn() } as unknown as ReturnType<
      typeof Keyboard.addListener
    >;
  });
  jest.spyOn(Keyboard, "isVisible").mockImplementation(() => keyboardUp);
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation(
      () =>
        ({ remove: jest.fn() }) as unknown as ReturnType<
          typeof AppState.addEventListener
        >,
    );
});

afterEach(async () => {
  jest.restoreAllMocks();
  mockScheme = "light";
  mockUnread = [];
  mockChatOn = true;
  mockPath = "/expenses";
  mockShellSheet = null;
  mockPush.mockClear();
  await act(async () => {
    await i18n.changeLanguage("vi");
  });
});

async function emit(event: string) {
  await act(async () => {
    for (const listener of listeners[event] ?? [])
      listener({} as unknown as KeyboardEvent);
  });
}

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

async function renderTab() {
  await render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <ChatFab />
    </SafeAreaProvider>,
  );
}

/** Neither drawn nor in the tree a screen reader walks: not even a hidden copy. */
function queryTab() {
  return screen.queryByTestId("chat-fab", { includeHiddenElements: true });
}

describe("the chat tab's shape and place (D2's final build spec)", () => {
  it("is a 28 × 56 tab flush with the right edge, 8 above the bar strip, inside the end-of-list reserve", async () => {
    await renderTab();
    const style = flat(screen.getByTestId("chat-fab"));
    expect(style).toMatchObject({
      position: "absolute",
      right: 0,
      width: CHAT_TAB_WIDTH,
      height: CHAT_TAB_HEIGHT,
      bottom: TAB_BAR_STRIP + 8,
      borderTopLeftRadius: 14,
      borderBottomLeftRadius: 14,
      borderWidth: 1,
      borderRightWidth: 0,
    });
    expect([CHAT_TAB_WIDTH, CHAT_TAB_HEIGHT]).toEqual([28, 56]);
    // Never the round button: no full radius, no shadow, no 16 from the edge.
    expect(style.borderRadius).toBeUndefined();
    expect(style.boxShadow).toBeUndefined();
    // 8 + 56 + 12 above the strip: the reserve every tab scroller keeps still covers it.
    expect(CHAT_FAB_RESERVE).toBe(76);
    expect(
      (style.bottom as number) - TAB_BAR_STRIP + CHAT_TAB_HEIGHT + 12,
    ).toBeLessThanOrEqual(CHAT_FAB_RESERVE);
  });

  it("is touched 48 × 56: 20 more on its left only, nothing above, below or to the right", async () => {
    await renderTab();
    expect(screen.getByTestId("chat-fab").props.hitSlop).toEqual({ left: 20 });
  });

  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: surface fill, a lineStrong edge (never the faint line), ink icon",
    async (scheme, tokens) => {
      mockScheme = scheme;
      await renderTab();
      const style = flat(screen.getByTestId("chat-fab"));
      expect(style.backgroundColor).toBe(tokens.card);
      expect(style.borderColor).toBe(tokens.lineStrong);
      expect(style.borderColor).not.toBe(tokens.line);
    },
  );

  it("styles the tab with an object and dims it with active:, never a style function (native-rootcause.md, cause 1)", async () => {
    await renderTab();
    const tab = screen.getByTestId("chat-fab");
    expect(typeof tab.props.style).not.toBe("function");
    expect(tab.props.className).toMatch(/\bactive:opacity-70\b/);
  });
});

describe("the unread count (po.md §8.5)", () => {
  it.each([
    [[], null, undefined],
    [[4], "4", "4 tin nhắn chưa đọc"],
    [[3, 2], "5", "5 tin nhắn chưa đọc"],
    [[9], "9", "9 tin nhắn chưa đọc"],
    [[10], "9+", "10 tin nhắn chưa đọc"],
    [[12], "9+", "12 tin nhắn chưa đọc"],
  ] as const)(
    "unread %j: the pill says %s, the screen reader hears %s",
    async (unread, shown, value) => {
      mockUnread = [...unread];
      await renderTab();
      const tab = screen.getByTestId("chat-fab");
      expect(tab.props.accessibilityRole).toBe("button");
      expect(tab.props.accessibilityLabel).toBe("Mở trò chuyện");
      expect(tab.props.accessibilityValue?.text).toBe(value);
      if (shown === null) {
        expect(screen.queryByTestId("chat-fab-badge")).toBeNull();
      } else {
        expect(screen.getByTestId("chat-fab-badge-text")).toHaveTextContent(
          shown,
          { exact: true },
        );
      }
    },
  );

  it("works out the pill's words: none at 0, 1 to 9, then 9+", () => {
    expect([0, -1, 1, 9, 10, 99].map(unreadBadgeLabel)).toEqual([
      null,
      null,
      "1",
      "9",
      "9+",
      "9+",
    ]);
  });

  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: the pill is accent with onAccent digits, Inter 600 at 12, 20 high and 20 to 24 wide, padding 0 3",
    async (scheme, tokens) => {
      mockScheme = scheme;
      mockUnread = [12];
      await renderTab();
      const pill = flat(screen.getByTestId("chat-fab-badge"));
      expect(pill).toMatchObject({
        backgroundColor: tokens.accent,
        minWidth: 20,
        maxWidth: 24,
        minHeight: 20,
        paddingHorizontal: 3,
        borderRadius: 10,
      });
      // Inside the tab: no ring and nothing hanging outside it.
      expect(pill.position).toBeUndefined();
      expect(pill.borderWidth).toBeUndefined();
      const text = screen.getByTestId("chat-fab-badge-text");
      expect(flat(text)).toMatchObject({
        fontFamily: "Inter_600SemiBold",
        fontSize: 12,
        lineHeight: 16,
        color: tokens.onAccent,
      });
    },
  );

  it.each([1, 1.15, 1.3, 1.5, 2])(
    "system text ×%s: the digits grow to ×1.15 at most, one line, inside the 24 of the pill and the 27 inside the tab",
    async (fontScale) => {
      mockUnread = [12];
      await renderTab();
      const text = screen.getByTestId("chat-fab-badge-text");
      expect(text.props.maxFontSizeMultiplier).toBe(1.15);
      expect(text.props.numberOfLines).toBe(1);
      const style = flat(text);
      const drawnSize =
        (style.fontSize as number) *
        Math.min(fontScale, text.props.maxFontSizeMultiplier);
      const drawnLine =
        (style.lineHeight as number) *
        Math.min(fontScale, text.props.maxFontSizeMultiplier);
      expect(drawnSize).toBeLessThanOrEqual(13.8);
      // The line stays inside the pill's 20, so the pill keeps its height at every size.
      expect(drawnLine).toBeLessThanOrEqual(20);
      // The pill's widest is 24, inside the tab's 27 (28 less its 1 left edge).
      const pill = flat(screen.getByTestId("chat-fab-badge"));
      expect(pill.maxWidth as number).toBeLessThanOrEqual(CHAT_TAB_WIDTH - 1);
    },
  );

  it.each([
    ["fr", 1, "1 message non lu"],
    ["fr", 4, "4 messages non lus"],
    ["en", 1, "1 unread message"],
    ["en", 12, "12 unread messages"],
  ] as const)(
    "%s, %i unread: the value has its singular and plural",
    async (locale, count, value) => {
      await act(async () => {
        await i18n.changeLanguage(locale);
      });
      mockUnread = [count];
      await renderTab();
      expect(screen.getByTestId("chat-fab").props.accessibilityValue).toEqual({
        text: value,
      });
    },
  );
});

describe("one tap, same destination", () => {
  it("opens the chat on the selected site's thread", async () => {
    await renderTab();
    await fireEvent.press(screen.getByTestId("chat-fab"));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/chat",
      params: { channel: "project:p1" },
    });
  });
});

describe("where and when it is drawn", () => {
  it.each(["/", "/expenses", "/labor", "/planning"])(
    "on the project tab %s",
    async (path) => {
      mockPath = path;
      await renderTab();
      expect(queryTab()).not.toBeNull();
    },
  );

  it.each(["/chat", "/settings", "/projects/p1/salaries"])(
    "never on %s",
    async (path) => {
      mockPath = path;
      await renderTab();
      expect(queryTab()).toBeNull();
    },
  );

  it("not when the server has chat off", async () => {
    mockChatOn = false;
    await renderTab();
    expect(queryTab()).toBeNull();
  });

  it("not while a shell sheet is open", async () => {
    mockShellSheet = "menu";
    await renderTab();
    expect(queryTab()).toBeNull();
  });

  it("goes with the keyboard and comes back with it, like the tab bar (no hide while scrolling)", async () => {
    mockUnread = [5];
    await renderTab();
    expect(queryTab()).not.toBeNull();

    await emit("keyboardDidShow");
    expect(queryTab()).toBeNull();

    await emit("keyboardDidHide");
    expect(queryTab()).not.toBeNull();
    expect(screen.getByTestId("chat-fab").props.accessibilityValue).toEqual({
      text: "5 tin nhắn chưa đọc",
    });

    // iOS says so before the keyboard slides in.
    await emit("keyboardWillShow");
    expect(queryTab()).toBeNull();
    await emit("keyboardWillHide");
    expect(queryTab()).not.toBeNull();
  });

  it("is not drawn when the screen opens with the keyboard already up", async () => {
    keyboardUp = true;
    await renderTab();
    expect(queryTab()).toBeNull();
  });
});
