import { usePathname, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useShell } from "@/components/shell/shell-context";
import { useKeyboardShown } from "@/components/shell/use-keyboard-shown";
import { Icon } from "@/components/ui/icon";
import { useAnySheetOpen } from "@/components/ui/sheet";
import { useChatChannels, useChatEnabled } from "@/features/chat/chat-api";
import { useSelectedProject } from "@/features/projects/selected-project";
import { useTokens } from "@/theme/tokens";
import type { Tokens } from "@/theme/tokens";

/**
 * The four project tab paths; the chat tab only floats over these, so every screen any role
 * gets on them reserves its room (`useChatFabReserve`).
 */
export const PROJECT_TAB_PATHS: ReadonlySet<string> = new Set([
  "/",
  "/expenses",
  "/labor",
  "/planning",
]);

/** The tab (S4-H-6, owner's card C, D2's `design/chat-tab/chat-tab.md`): 28 wide, 56 high. */
export const CHAT_TAB_WIDTH = 28;
export const CHAT_TAB_HEIGHT = 56;
/** Gap between the tab and the top of the tab bar strip. */
export const CHAT_TAB_GAP = 8;
/**
 * 28 drawn + 20 on its left: a 48 × 56 touch area on both platforms (po.md §11.3 ruling 17).
 * Nothing above, below or to the right.
 */
export const CHAT_TAB_SLOP = 20;

/**
 * Bottom padding a scroller on one of those tabs needs so its last row clears the chat tab:
 * the tab floats over the screen and wins the touch, so a row left under it cannot be tapped.
 * 8 above the bar + the tab's 56 + 12 of air = 76, the room the round button had.
 */
export const CHAT_FAB_RESERVE = CHAT_TAB_GAP + CHAT_TAB_HEIGHT + 12;

/**
 * Bottom padding for a scroller on a project tab: the reserve while the chat tab is shown,
 * `base` otherwise. Every tab screen's scroller uses it so its last row stays reachable.
 */
export function useChatFabReserve(base = 24): number {
  return useChatEnabled() ? Math.max(base, CHAT_FAB_RESERVE) : base;
}

/** What the pill shows: 1 to 9, then "9+" (the screen reader still hears the true number). */
export function unreadBadgeLabel(unread: number): string | null {
  if (unread <= 0) return null;
  return unread >= 10 ? "9+" : String(unread);
}

/**
 * The unread pill inside the tab (D2's final table): 20 high, 20 to 24 wide, padding 0 3,
 * radius 10, `accent` fill, `onAccent` digits in Inter 600 at 12. The digits follow the system
 * text size up to ×1.15 only, so "9+" stays inside the 28-wide tab at 150 %.
 */
function UnreadPill({ label, tokens }: { label: string; tokens: Tokens }) {
  return (
    <View
      testID="chat-fab-badge"
      style={{
        minWidth: 20,
        maxWidth: 24,
        minHeight: 20,
        paddingHorizontal: 3,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: tokens.accent,
      }}
    >
      <Text
        testID="chat-fab-badge-text"
        numberOfLines={1}
        maxFontSizeMultiplier={1.15}
        style={{
          fontFamily: "Inter_600SemiBold",
          fontSize: 12,
          // 16, not 20: at ×1.15 the line is 18.4, so the pill stays 20 high at every size.
          lineHeight: 16,
          color: tokens.onAccent,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/**
 * The chat tab (S4-H-6, po.md §8.5): a thin tab flush with the right edge, 8 above the tab bar,
 * in place of the round button. One tap opens the selected site's chat; no other gesture, and
 * it never hides, fades or moves while a list scrolls. The unread count stays on it as a pill.
 *
 * Rendered only on the four project tabs when the server enables chat, and not while a shell
 * sheet, any bottom sheet or the keyboard is up (then it is neither drawn nor touchable nor
 * announced; with the keyboard it goes and comes back with the tab bar). A screen reader hears
 * "Mở trò chuyện" and, with unread messages, "{n} tin nhắn chưa đọc" (the true number). The tabs
 * layout mounts it just before the tab bar, so it is read after the screen and before the bar.
 */
export function ChatFab() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const router = useRouter();
  const pathname = usePathname();
  const { tabBarHeight, sheet } = useShell();
  const sheetOpen = useAnySheetOpen();
  const keyboardShown = useKeyboardShown();
  const { projectId } = useSelectedProject();
  const enabled = useChatEnabled();
  const onProjectTab = PROJECT_TAB_PATHS.has(pathname);
  const channels = useChatChannels(enabled && onProjectTab);

  if (!enabled || !onProjectTab || sheet !== null || sheetOpen || keyboardShown)
    return null;
  const unread = (channels.data ?? []).reduce(
    (sum, channel) => sum + channel.unread_count,
    0,
  );
  const open = () =>
    router.push({
      pathname: "/chat",
      params: projectId ? { channel: `project:${projectId}` } : {},
    });
  const badge = unreadBadgeLabel(unread);

  return (
    <Pressable
      testID="chat-fab"
      accessibilityRole="button"
      accessibilityLabel={t("chat.open")}
      accessibilityValue={
        unread > 0
          ? { text: t("chatTab.unread", { count: unread }) }
          : undefined
      }
      onPress={open}
      hitSlop={{ left: CHAT_TAB_SLOP }}
      // An object style, never a function: on iOS and Android NativeWind's css-interop turns a
      // function-valued `style` into `{}` (native-rootcause.md, cause 1). The pressed look
      // comes from `active:opacity-70`.
      className="active:opacity-70"
      style={{
        position: "absolute",
        right: 0,
        bottom: tabBarHeight + CHAT_TAB_GAP,
        width: CHAT_TAB_WIDTH,
        height: CHAT_TAB_HEIGHT,
        borderTopLeftRadius: 14,
        borderBottomLeftRadius: 14,
        // The edge on top, left and bottom; none against the screen edge.
        borderWidth: 1,
        borderRightWidth: 0,
        borderColor: tokens.lineStrong,
        backgroundColor: tokens.card,
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
      }}
    >
      {badge ? <UnreadPill label={badge} tokens={tokens} /> : null}
      <Icon name="message-circle" size={20} color={tokens.ink} />
    </Pressable>
  );
}
