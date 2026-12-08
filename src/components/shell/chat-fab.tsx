import { usePathname, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useShell } from "@/components/shell/shell-context";
import { Icon } from "@/components/ui/icon";
import { useAnySheetOpen } from "@/components/ui/sheet";
import { useChatChannels, useChatEnabled } from "@/features/chat/chat-api";
import { useSelectedProject } from "@/features/projects/selected-project";
import { useTokens } from "@/theme/tokens";
import type { Tokens } from "@/theme/tokens";

/**
 * The four project tab paths; the chat button only floats over these, so every screen any role
 * gets on them reserves its room (`useChatFabReserve`).
 */
export const PROJECT_TAB_PATHS: ReadonlySet<string> = new Set([
  "/",
  "/expenses",
  "/labor",
  "/planning",
]);

/**
 * Design spec §4, option C: the button folds into a thin tab on the right edge, still one tap,
 * covering no amount. It changes the button's shape and place, so it waits for the owner's
 * card (A keep · B hide while scrolling · C edge tab · D header). OFF until the owner answers
 * C; then check on a 360 dp device that the tab clears the amounts (they end about 29 dp from
 * the edge, the tab 28 dp).
 */
export const CHAT_FAB_EDGE_TAB = false;

/** Diameter of the round button below — keep in step with its `h-[52px] w-[52px]`. */
const SIZE = 52;
/** Gap between the button and the tab bar, and the one left above it. */
const GAP = 12;

/** Option C's tab (design spec §4): 28 wide, 56 high, 8 above the bar strip. */
const EDGE_TAB_WIDTH = 28;
const EDGE_TAB_HEIGHT = 56;
const EDGE_TAB_GAP = 8;
/** 28 drawn + 20 on its left: a 48 × 56 touch area. */
const EDGE_TAB_SLOP = 20;

/**
 * Bottom padding a scroller on one of those tabs needs so its last row clears the chat
 * button. The button floats over the screen, so a row underneath it is unreachable: the
 * button is mounted after the screen and wins the touch. The edge tab (8 + 56 + 12) needs the
 * same 76.
 */
export const CHAT_FAB_RESERVE = GAP + SIZE + GAP;

/**
 * Bottom padding for a scroller on a project tab: the reserve while the chat button is shown,
 * `base` otherwise. Every tab screen's scroller uses it so its last row stays reachable.
 */
export function useChatFabReserve(base = 24): number {
  return useChatEnabled() ? Math.max(base, CHAT_FAB_RESERVE) : base;
}

/**
 * The unread count (design spec §4): `accent` fill, `onAccent` text, Inter 600 at 12, at least
 * 20 × 20. On the round button it carries a 2 px ring of the page colour, where it overlaps the
 * circle's edge; inside the edge tab it needs none.
 */
function UnreadBadge({
  label,
  tokens,
  ring,
}: {
  label: string;
  tokens: Tokens;
  ring: boolean;
}) {
  return (
    <View
      testID="chat-fab-badge"
      style={[
        {
          minWidth: 20,
          minHeight: 20,
          paddingHorizontal: ring ? 4 : 3,
          borderRadius: 999,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: tokens.accent,
        },
        ring
          ? {
              position: "absolute",
              top: -3,
              right: -3,
              borderWidth: 2,
              borderColor: tokens.paper,
            }
          : null,
      ]}
    >
      <Text
        testID="chat-fab-badge-text"
        // The edge tab is 28 wide: "9+" may grow a little with the system size, not past it.
        maxFontSizeMultiplier={ring ? undefined : 1.15}
        style={{
          fontFamily: "Inter_600SemiBold",
          fontSize: 12,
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
 * Floating chat button (design 2a): 52 px card circle bottom-right above the tab bar with the
 * total unread count as an accent pill. Rendered only when the backend enables chat, and not
 * while a shell sheet or any bottom sheet is open (L0-01): it is then neither drawn nor
 * touchable nor announced. The count is also its accessible value, so a screen reader says the
 * number the badge shows. `edgeTab` draws option C instead (off: `CHAT_FAB_EDGE_TAB`).
 */
export function ChatFab({
  edgeTab = CHAT_FAB_EDGE_TAB,
}: { edgeTab?: boolean } = {}) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const router = useRouter();
  const pathname = usePathname();
  const { tabBarHeight, sheet } = useShell();
  const sheetOpen = useAnySheetOpen();
  const { projectId } = useSelectedProject();
  const enabled = useChatEnabled();
  const onProjectTab = PROJECT_TAB_PATHS.has(pathname);
  const channels = useChatChannels(enabled && onProjectTab);

  if (!enabled || !onProjectTab || sheet !== null || sheetOpen) return null;
  const unread = (channels.data ?? []).reduce(
    (sum, channel) => sum + channel.unread_count,
    0,
  );
  const open = () =>
    router.push({
      pathname: "/chat",
      params: projectId ? { channel: `project:${projectId}` } : {},
    });
  const value = unread > 0 ? { text: String(unread) } : undefined;

  if (edgeTab) {
    return (
      <Pressable
        testID="chat-fab"
        accessibilityRole="button"
        accessibilityLabel={t("chat.open")}
        accessibilityValue={value}
        onPress={open}
        hitSlop={{ left: EDGE_TAB_SLOP }}
        // An object style, never a function: on iOS and Android NativeWind's css-interop turns a
        // function-valued `style` into `{}` (native-rootcause.md, cause 1). The pressed look
        // comes from `active:opacity-70`, as on the round button below.
        className="active:opacity-70"
        style={{
          position: "absolute",
          right: 0,
          bottom: tabBarHeight + EDGE_TAB_GAP,
          width: EDGE_TAB_WIDTH,
          minHeight: EDGE_TAB_HEIGHT,
          borderTopLeftRadius: 14,
          borderBottomLeftRadius: 14,
          borderWidth: 1,
          borderRightWidth: 0,
          borderColor: tokens.lineStrong,
          backgroundColor: tokens.card,
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
        }}
      >
        {unread > 0 ? (
          <UnreadBadge
            label={unread >= 10 ? "9+" : String(unread)}
            tokens={tokens}
            ring={false}
          />
        ) : null}
        <Icon name="message-circle" size={20} color={tokens.ink} />
      </Pressable>
    );
  }

  return (
    <Pressable
      testID="chat-fab"
      accessibilityRole="button"
      accessibilityLabel={t("chat.open")}
      accessibilityValue={value}
      onPress={open}
      className="absolute right-4 h-[52px] w-[52px] items-center justify-center rounded-full border active:opacity-70"
      style={{
        bottom: tabBarHeight + GAP,
        // `lineStrong`, not `line`: a `line` edge is 1.13:1 on the page, the circle had none.
        borderColor: tokens.lineStrong,
        backgroundColor: tokens.card,
        boxShadow: "0 10px 24px -10px rgba(26,26,26,0.35)",
      }}
    >
      <Icon name="message-circle" size={24} color={tokens.ink} />
      {unread > 0 ? (
        <UnreadBadge label={String(unread)} tokens={tokens} ring />
      ) : null}
    </Pressable>
  );
}
