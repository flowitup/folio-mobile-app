import { usePathname } from "expo-router";
import type { Tabs } from "expo-router";
import { useColorScheme } from "nativewind";
import { useEffect, useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import {
  AppState,
  Keyboard,
  Pressable,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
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
  expenses: "receipt-euro",
  labor: "users",
  planning: "square-kanban",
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
  planning: "square-kanban",
};
const WORKER_TAB_LABEL_KEYS: Record<(typeof WORKER_TABS)[number], string> = {
  index: "tabs.attendance",
  expenses: "tabs.salary",
  labor: "tabs.profile",
  planning: "tabs.planning",
};

/**
 * Geometry of the bar (design spec §3.1, C5 = A): a 60-high pill (6 + 48 + 6), 48-high items
 * with the icon above the label, side padding of the paper strip 16, 12 under 375 dp, 8 under
 * 340 dp (360 dp leaves 324 dp inside the bar; the French labels need 312).
 */
export const TAB_BAR_HEIGHT = 60;
export const TAB_ITEM_HEIGHT = 48;

export function tabBarSidePadding(windowWidth: number): number {
  if (windowWidth < 340) return 8;
  if (windowWidth < 375) return 12;
  return 16;
}

/**
 * How far the tab labels follow the system text size (§3.2): not at all under 380 dp, up to
 * 115 % from 380 dp. Icons do not scale and the bar stays 60 high, so the chat button and the
 * end-of-list reserves do not move. iOS users get the large content viewer on each item.
 */
export function tabLabelMaxScale(windowWidth: number): number {
  return windowWidth < 380 ? 1 : 1.15;
}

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
 * The green floating tab bar (C5 = A, L32): every item shows its icon and, under it, its label
 * (workers: four items, no Menu). Each item takes its label's width plus an equal share of the
 * free space, so the bar no longer jumps when the tab changes. The active item sits on a light
 * pill. The Menu item toggles the Menu sheet instead of navigating and stays lit while the sheet
 * is open or a hidden (Menu-reached) screen is showing. Colours: `TAB_BAR` (§1.2).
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
  const { width: windowWidth } = useWindowDimensions();
  const labelMaxScale = tabLabelMaxScale(windowWidth);
  const { sheet, toggleSheet, closeSheet, setTabBarHeight } = useShell();
  const { workerMode } = useWorkerMode();
  const pathname = usePathname();
  const keyboardShown = useKeyboardShown();
  // The item under the finger, for the pressed tint. Not a `style` function: css-interop drops
  // those on the phone (native-rootcause.md, cause 1), which had packed the items to the left
  // and taken the active pill away.
  const [pressedKey, setPressedKey] = useState<string | null>(null);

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

  // The dark bar carries a 1 px edge: the padding gives that pixel back so items stay 48 high.
  const edge = colors.edge;
  const barPadding = edge ? 5 : 6;

  return (
    <View
      testID="floating-tab-bar"
      onLayout={(event) => setTabBarHeight(event.nativeEvent.layout.height)}
      className="bg-paper pt-2"
      style={{
        paddingHorizontal: tabBarSidePadding(windowWidth),
        paddingBottom: Math.max(10, Math.min(insets.bottom, 30)),
      }}
    >
      <View
        testID="floating-tab-bar-pill"
        pointerEvents={keyboardShown ? "none" : "auto"}
        accessibilityElementsHidden={keyboardShown}
        importantForAccessibility={
          keyboardShown ? "no-hide-descendants" : "auto"
        }
        style={{
          flexDirection: "row",
          height: TAB_BAR_HEIGHT,
          padding: barPadding,
          borderRadius: TAB_BAR_HEIGHT / 2,
          backgroundColor: colors.bar,
          ...(edge ? { borderWidth: 1, borderColor: edge } : null),
          ...(colors.shadow ? { boxShadow: colors.shadow } : null),
          opacity: keyboardShown ? 0 : 1,
        }}
      >
        {items.map((item) => {
          const label = t(labelOf(item.key));
          const mark = item.active ? colors.activeMark : colors.mark;
          return (
            <Pressable
              key={item.key}
              testID={`tab-${item.key}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: item.active }}
              accessibilityLabel={label}
              // iOS: a long press shows the label large, since the label does not grow past
              // 115 % with the system text size (§3.2).
              accessibilityShowsLargeContentViewer
              accessibilityLargeContentTitle={label}
              onPress={item.onPress}
              onPressIn={() => setPressedKey(item.key)}
              onPressOut={() =>
                setPressedKey((current) =>
                  current === item.key ? null : current,
                )
              }
              style={{
                // Width follows the label; the free space is shared equally, so the gaps
                // between labels are equal. Shrinking only happens if the labels ever outgrow
                // the bar, where the label then steps its size down (adjustsFontSizeToFit)
                // instead of being cut.
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: "auto",
                minWidth: TAB_ITEM_HEIGHT,
                height: TAB_ITEM_HEIGHT,
                borderRadius: TAB_ITEM_HEIGHT / 2,
                paddingHorizontal: 4,
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
                backgroundColor: item.active
                  ? colors.activePill
                  : pressedKey === item.key
                    ? colors.pressed
                    : undefined,
              }}
            >
              <Icon name={iconOf(item.key)} size={22} color={mark} />
              <Text
                testID={`tab-${item.key}-label`}
                numberOfLines={1}
                maxFontSizeMultiplier={labelMaxScale}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                // Explicit 12 / 16: the `text-xs` class is 10.5 on a phone (rem = 14 there).
                style={{
                  fontFamily: item.active
                    ? "Inter_600SemiBold"
                    : "Inter_500Medium",
                  fontSize: 12,
                  lineHeight: 16,
                  color: mark,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
