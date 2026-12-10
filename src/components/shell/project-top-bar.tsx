import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/auth/auth-context";
import { userDisplayName } from "@/lib/auth/user-display-name";
import { projectInitial } from "@/components/shell/project-switcher-sheet";
import { useShell } from "@/components/shell/shell-context";
import { Avatar } from "@/components/ui/avatar";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useNotifications } from "@/features/notes/notes-api";
import { bellCount } from "@/lib/notifications/bell-count";
import { useSelectedProject } from "@/features/projects/selected-project";
import { projectDisplayName } from "@/lib/projects/project-display-name";
import { INK_BLOCK, useTokens } from "@/theme/tokens";
import { useInkStatusBar } from "@/theme/use-ink-status-bar";

type Props = {
  /** `ink`: the 1b variant on the ink block — paper project tile, on-ink text, no bottom line. */
  tone?: "paper" | "ink";
};

/**
 * Each top-bar control is drawn at least the platform's touch minimum (`BUTTON_MIN_HEIGHT.sm`:
 * 44 pt on iOS, 48 dp on Android and the web build), so its frame is its touch area: TalkBack,
 * uiautomator and the Accessibility Inspector measure the frame, never a hit slop (wave 7,
 * item 5: help, bell and avatar were 35 dp, the switcher 35 dp high, on Android). NativeWind
 * compiles 1rem to 14 pt on the phone, so `h-10` was 35 pt there: the sizes are numbers here.
 * The three icon boxes touch each other (no gap): their 12-14 pt of padding around a 20 pt
 * icon already keeps the icons apart, and the site name keeps its width at 360 dp.
 */
export const TOP_BAR_TOUCH = BUTTON_MIN_HEIGHT.sm;

const ICON_BOX = {
  minWidth: TOP_BAR_TOUCH,
  minHeight: TOP_BAR_TOUCH,
} as const;

/** The bell's dot keeps its place on the 20 pt icon (top right) whatever the box size. */
const BELL_DOT_INSET = (TOP_BAR_TOUCH - 20) / 2;

/**
 * Top bar of the four project tabs: project switcher (28px ink square + name + "Đổi công trình ▾"),
 * help mark opening the workflow guide, bell with an accent dot when reminders are pending, 36px
 * initials avatar; each control at least `TOP_BAR_TOUCH` square (see above).
 */
export function ProjectTopBar({ tone = "paper" }: Props) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { project, isPending, isError } = useSelectedProject();
  const { openSheet } = useShell();
  const notifications = useNotifications();
  const pendingCount = bellCount(notifications.data);
  const ink = tone === "ink";
  useInkStatusBar(ink);
  // J2-018: the site's tile shows a letter, as in the switcher, not a house number.
  const tileName = project ? projectDisplayName(project) : "F";
  const tileInitial = projectInitial(tileName);

  return (
    <View
      testID="project-top-bar"
      className={`flex-row items-center gap-2 ${ink ? "bg-ink-block pl-5 pr-4" : "border-b border-line bg-paper px-3 pb-2"}`}
      style={{ paddingTop: insets.top + 8 }}
    >
      <Pressable
        testID="top-bar-switcher"
        accessibilityRole="button"
        onPress={() => openSheet("switcher")}
        className="min-w-0 flex-1 flex-row items-center gap-2.5 active:opacity-70"
        style={{ minHeight: TOP_BAR_TOUCH }}
      >
        {ink ? (
          <Avatar
            name={tileName}
            initial={tileInitial}
            size={30}
            square
            color={INK_BLOCK.text}
            textColor={INK_BLOCK.bg}
          />
        ) : (
          <Avatar name={tileName} initial={tileInitial} size={28} square />
        )}
        <View className="min-w-0 flex-1">
          {/* Wave 9 (Android round 4): one line cut "Nhà 5 – Vitr…" at 360 dp and "Montreuil – …"
              at 150 %; a long name now wraps onto a second line (still capped there), the bar
              growing by that line. The width is held by `min-w-0 flex-1`, not by the cap. */}
          <Text
            testID="project-top-bar-name"
            className={`font-sans-semibold text-[15px] ${ink ? "text-on-ink-block" : "text-ink"}`}
            numberOfLines={2}
          >
            {project
              ? projectDisplayName(project)
              : isPending
                ? "…"
                : isError
                  ? t("home.loadError")
                  : t("home.noProjects")}
          </Text>
          <View className="flex-row items-center gap-1">
            <Text
              className={`shrink font-sans text-[12px] ${ink ? "text-ink-block-muted" : "text-muted"}`}
              numberOfLines={1}
            >
              {t("shell.switchProject")}
            </Text>
            <Icon
              name="chevron-down"
              size={10}
              color={ink ? INK_BLOCK.muted : tokens.muted}
            />
          </View>
        </View>
      </Pressable>
      <View testID="project-top-bar-actions" className="flex-row items-center">
        <Pressable
          testID="top-bar-help"
          accessibilityRole="button"
          accessibilityLabel={t("help.open")}
          onPress={() => openSheet("help")}
          className="items-center justify-center active:opacity-70"
          style={ICON_BOX}
        >
          <Icon
            name="help-circle"
            size={20}
            color={ink ? INK_BLOCK.text : tokens.ink}
          />
        </Pressable>
        <Pressable
          testID="top-bar-bell"
          accessibilityRole="button"
          accessibilityLabel={t("notifications.bellLabel", {
            count: pendingCount,
          })}
          onPress={() => openSheet("notifications")}
          className="items-center justify-center active:opacity-70"
          style={ICON_BOX}
        >
          <Icon
            name="bell"
            size={20}
            color={ink ? INK_BLOCK.text : tokens.ink}
          />
          {pendingCount > 0 ? (
            <View
              testID="top-bar-bell-dot"
              className={`absolute rounded-full border-2 ${ink ? "border-ink-block bg-ink-block-accent" : "border-paper bg-accent"}`}
              style={{
                width: 10,
                height: 10,
                top: BELL_DOT_INSET + 1.5,
                right: BELL_DOT_INSET + 1.25,
              }}
            />
          ) : null}
        </Pressable>
        <Pressable
          testID="top-bar-account"
          accessibilityRole="button"
          // Named after the account it opens (not its initial), with the word "account" first.
          accessibilityLabel={
            userDisplayName(user)
              ? t("shell.accountOf", { name: userDisplayName(user) })
              : t("shell.account")
          }
          onPress={() => openSheet("account")}
          className="items-center justify-center active:opacity-70"
          style={ICON_BOX}
        >
          {ink ? (
            <Avatar
              name={userDisplayName(user)}
              size={36}
              color={INK_BLOCK.tile}
              textColor={INK_BLOCK.text}
            />
          ) : (
            <Avatar name={userDisplayName(user)} size={36} />
          )}
        </Pressable>
      </View>
    </View>
  );
}
