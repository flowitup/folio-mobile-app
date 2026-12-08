import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "@/auth/auth-context";
import { userDisplayName } from "@/lib/auth/user-display-name";
import { projectInitial } from "@/components/shell/project-switcher-sheet";
import { useShell } from "@/components/shell/shell-context";
import { Avatar } from "@/components/ui/avatar";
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
 * Extra touch area so the top-bar buttons reach 44 pt without being drawn bigger (J2-004, D2-017).
 *
 * Sizes on the phone, not on Expo web: NativeWind compiles 1rem to 14 pt on iOS and Android
 * (16 px in a browser), so `h-10`/`w-10` are 35 pt, `gap-2` is 7 pt, and the row is 36 pt
 * tall (the 36 pt avatar). A touch area stays inside the bar: 8 pt of padding above the row
 * (under the status bar), none below it on the ink bar, `pb-2` + the line below it on the paper
 * bar. Side slops share each 7 pt gap so two touch areas never overlap; the switcher keeps its
 * own width and the avatar takes its extra width in the bar's side padding.
 *
 * Result: 44 pt tall on the ink bar and 51.5 pt on the paper bar; help and bell 45.5 pt wide,
 * avatar 46 pt. 48 dp wide (Android) cannot be reached here without moving the icons apart.
 */
export const TOP_BAR_HIT_SLOP = {
  switcher: { top: 8.5, bottom: 8 },
  help: { top: 8.5, bottom: 8, left: 7, right: 3.5 },
  bell: { top: 8.5, bottom: 8, left: 3.5, right: 7 },
  avatar: { top: 8, bottom: 8, left: 0, right: 10 },
} as const;

/**
 * Top bar of the four project tabs: project switcher (28px ink square + name + "Đổi công trình ▾"),
 * `h-10` help mark opening the workflow guide, `h-10` bell with an accent dot when reminders are
 * pending, 36px initials avatar.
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
        hitSlop={TOP_BAR_HIT_SLOP.switcher}
        onPress={() => openSheet("switcher")}
        className="h-10 min-w-0 flex-1 flex-row items-center gap-2.5 active:opacity-70"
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
          <Text
            className={`font-sans-semibold text-[15px] ${ink ? "text-on-ink-block" : "text-ink"}`}
            numberOfLines={1}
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
      <Pressable
        testID="top-bar-help"
        accessibilityRole="button"
        hitSlop={TOP_BAR_HIT_SLOP.help}
        accessibilityLabel={t("help.open")}
        onPress={() => openSheet("help")}
        className="h-10 w-10 items-center justify-center active:opacity-70"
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
        hitSlop={TOP_BAR_HIT_SLOP.bell}
        accessibilityLabel={t("notifications.bellLabel", {
          count: pendingCount,
        })}
        onPress={() => openSheet("notifications")}
        className="h-10 w-10 items-center justify-center active:opacity-70"
      >
        <Icon name="bell" size={20} color={ink ? INK_BLOCK.text : tokens.ink} />
        {pendingCount > 0 ? (
          <View
            testID="top-bar-bell-dot"
            className={`absolute right-2.5 top-[9px] rounded-full border-2 ${ink ? "border-ink-block bg-ink-block-accent" : "border-paper bg-accent"}`}
            style={{ width: 10, height: 10 }}
          />
        ) : null}
      </Pressable>
      <Pressable
        testID="top-bar-account"
        accessibilityRole="button"
        hitSlop={TOP_BAR_HIT_SLOP.avatar}
        // Named after the account it opens (not its initial), with the word "account" first.
        accessibilityLabel={
          userDisplayName(user)
            ? t("shell.accountOf", { name: userDisplayName(user) })
            : t("shell.account")
        }
        onPress={() => openSheet("account")}
        className="active:opacity-70"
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
  );
}
