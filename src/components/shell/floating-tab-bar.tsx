import { usePathname } from "expo-router";
import type { Tabs } from "expo-router";
import { useColorScheme } from "nativewind";
import { useEffect, useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Keyboard, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useShell } from "@/components/shell/shell-context";
import { sectionTabOfPath } from "@/components/shell/tabs-config";
import { useWorkerMode } from "@/features/labor/use-worker-mode";
import { Icon } from "@/components/ui/icon";
import type { IconName } from "@/components/ui/icon";
import { TAB_BAR } from "@/theme/tokens";
import { interceptLeave } from "@/lib/navigation/leave-guard";

/** The four project tabs, in tab-bar order; every other route in the navigator is a hidden Menu screen. */
export const PROJECT_TABS = ["index", "expenses", "labor", "planning"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];
/** Worker mode: the same navigator, but four routes (own attendance / own salary / own profile / planning) and no Menu. */
export const WORKER_TABS = ["index", "expenses", "labor", "planning"] as const;

/** Props expo-router hands to a custom `tabBar` (react-navigation BottomTabBarProps). */
type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const TAB_ICONS: Record<ProjectTab | "menu", IconName> = {
  index: "home",
  expenses: "file-text",
  labor: "users",
  planning: "calendar",
  menu: "grid",
};

const TAB_LABEL_KEYS: Record<ProjectTab | "menu", string> = {
  index: "tabs.overview",
  expenses: "tabs.expenses",
  labor: "tabs.labor",
  planning: "tabs.planning",
  menu: "tabs.menu",
};

const WORKER_TAB_ICONS: Record<(typeof WORKER_TABS)[number], IconName> = {
  index: "calendar",
  expenses: "credit-card",
  labor: "user",
  planning: "check-square",
};
const WORKER_TAB_LABEL_KEYS: Record<(typeof WORKER_TABS)[number], string> = {
  index: "tabs.attendance",
  expenses: "tabs.salary",
  labor: "tabs.profile",
  planning: "tabs.planning",
};

/**
 * Whether the on-screen keyboard is up. iOS says so before it slides in (`will…`), Android only
 * once it is there (`did…`); listening to both covers each platform without a check.
 *
 * A hide event can go missing while the app is in the background (the keyboard leaves with it),
 * which would leave the tab bar hidden for good: when the app is active again, ask the keyboard.
 */
function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = () => setShown(true);
    const hide = () => setShown(false);
    const subscriptions = [
      Keyboard.addListener("keyboardWillShow", show),
      Keyboard.addListener("keyboardDidShow", show),
      Keyboard.addListener("keyboardWillHide", hide),
      Keyboard.addListener("keyboardDidHide", hide),
      AppState.addEventListener("change", (status) => {
        if (status === "active") setShown(Keyboard.isVisible());
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return shown;
}

/**
 * 2a floating tab bar: positive pill, 48px items, active item white with icon + 12/600 label
 * (flex 2.8 vs 1, room for 'Main-d'œuvre'). The Menu item toggles the Menu sheet instead of navigating and stays active
 * while the sheet is open or a hidden (Menu-reached) screen is showing. In dark mode the pill is
 * the deep sage tint with ink marks and an ink active tab (`TAB_BAR`, L0-13).
 *
 * While the keyboard is up the pill is hidden (invisible, untouchable, out of the screen-reader
 * order): on iOS the sage bar showed through the keyboard and tinted it. Its space is kept, so
 * the screen above does not change size under a scroll view that has just made room for the
 * keyboard.
 */
export function FloatingTabBar({ state, navigation }: TabBarProps) {
  const { t } = useTranslation();
  const colors =
    TAB_BAR[useColorScheme().colorScheme === "dark" ? "dark" : "light"];
  const insets = useSafeAreaInsets();
  const { sheet, toggleSheet, closeSheet, setTabBarHeight } = useShell();
  const { workerMode } = useWorkerMode();
  const pathname = usePathname();
  const keyboardShown = useKeyboardShown();

  const currentRoute = state.routes[state.index];
  const currentName = currentRoute?.name ?? "index";
  const tabs: readonly ProjectTab[] = workerMode ? WORKER_TABS : PROJECT_TABS;
  // A project section keeps its tab lit: read the section from the path, which is known on the
  // first render after a push or a deep link (the nested stack state is not).
  const sectionTab =
    currentName === "projects/[id]" ? sectionTabOfPath(pathname) : null;
  const litTab = (tabs as readonly string[]).includes(currentName)
    ? currentName
    : sectionTab;
  const onProjectTab = litTab !== null;
  const menuActive = sheet === "menu" || !onProjectTab;
  const iconOf = (key: ProjectTab | "menu"): IconName =>
    workerMode && key in WORKER_TAB_ICONS
      ? WORKER_TAB_ICONS[key as keyof typeof WORKER_TAB_ICONS]
      : TAB_ICONS[key];
  const labelOf = (key: ProjectTab | "menu"): string =>
    workerMode && key in WORKER_TAB_LABEL_KEYS
      ? WORKER_TAB_LABEL_KEYS[key as keyof typeof WORKER_TAB_LABEL_KEYS]
      : TAB_LABEL_KEYS[key];

  const items: {
    key: ProjectTab | "menu";
    active: boolean;
    onPress: () => void;
  }[] = [
    ...tabs.map((name) => ({
      key: name,
      active: litTab === name && sheet !== "menu",
      onPress: () => {
        closeSheet();
        const route = state.routes.find((r) => r.name === name);
        if (!route) return;
        const go = () => {
          const event = navigation.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (!event.defaultPrevented) navigation.navigate(name);
        };
        // A screen holding unsaved input (new expense) may ask first.
        if (!interceptLeave(go)) go();
      },
    })),
    // Workers have nothing behind the Menu (no library, no project sections).
    ...(workerMode
      ? []
      : [
          {
            key: "menu" as const,
            active: menuActive,
            onPress: () => toggleSheet("menu"),
          },
        ]),
  ];

  return (
    <View
      testID="floating-tab-bar"
      onLayout={(event) => setTabBarHeight(event.nativeEvent.layout.height)}
      className="bg-paper px-4 pt-2"
      style={{ paddingBottom: Math.max(10, Math.min(insets.bottom, 30)) }}
    >
      <View
        testID="floating-tab-bar-pill"
        pointerEvents={keyboardShown ? "none" : "auto"}
        accessibilityElementsHidden={keyboardShown}
        importantForAccessibility={
          keyboardShown ? "no-hide-descendants" : "auto"
        }
        className="flex-row rounded-full p-1.5"
        style={{
          backgroundColor: colors.bar,
          boxShadow: "0 14px 30px -12px rgba(90,122,74,0.6)",
          opacity: keyboardShown ? 0 : 1,
        }}
      >
        {items.map((item) => (
          <Pressable
            key={item.key}
            testID={`tab-${item.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: item.active }}
            accessibilityLabel={t(labelOf(item.key))}
            onPress={item.onPress}
            className="h-12 min-w-0 flex-row items-center justify-center gap-1.5 rounded-full px-1.5"
            style={{
              flex: item.active ? 2.8 : 1,
              backgroundColor: item.active ? colors.activePill : undefined,
            }}
          >
            <Icon
              name={iconOf(item.key)}
              size={22}
              color={item.active ? colors.activeMark : colors.mark}
            />
            {item.active ? (
              <Text
                className="font-sans-semibold text-xs"
                style={{ color: colors.activeMark }}
                numberOfLines={1}
              >
                {t(labelOf(item.key))}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}
