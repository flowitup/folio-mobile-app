import { useContext, useEffect, useRef, useState } from "react";
import type { PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useShell } from "@/components/shell/shell-context";

const SLIDE_MS = 220;
/** Room left between the status bar and the tallest panel, so the scrim still shows above it. */
const TOP_GAP = 16;

/**
 * The shell's in-place bottom panel (switcher / account / menu / reminders): scrim over the
 * content but not over the tab bar, paper panel r20 with 8px side margins sitting on top of the
 * tab bar, 36×4 grabber, 220ms ease-out slide. Tap the scrim to close.
 *
 * The panel is never taller than the room between the status bar and the tab bar: a sheet with
 * more rows than fit scrolls them in a `ShellSheetScroll` instead of cutting them off. For screen
 * readers it is modal: VoiceOver skips what is behind it (`accessibilityViewIsModal`), TalkBack
 * too (`ShellSheetBackground`), and the scrim reads "Đóng".
 */
export function ShellSheet({
  open,
  children,
  testID,
  scroll = false,
}: PropsWithChildren<{
  open: boolean;
  testID?: string;
  /** Long content (the bell): the panel caps at ~72% of the screen and scrolls as one list. */
  scroll?: boolean;
}>) {
  const { t } = useTranslation();
  const { tabBarHeight, closeSheet } = useShell();
  const { height: windowHeight } = useWindowDimensions();
  // Read without `useSafeAreaInsets`, which throws when no provider is mounted.
  const topInset = useContext(SafeAreaInsetsContext)?.top ?? 0;
  const [mounted, setMounted] = useState(open);
  // Lazily created once; kept in state (not a ref) so reading it during render is lint-clean.
  const [progress] = useState(() => new Animated.Value(open ? 1 : 0));

  useEffect(() => {
    if (open) {
      // Mounting and animating on the same tick keeps the slide-in visible.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMounted(true);
    }
    const animation = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: SLIDE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && !open) setMounted(false);
    });
    return () => animation.stop();
  }, [open, progress]);

  if (!mounted) return null;

  const maxHeight = Math.max(
    0,
    windowHeight - topInset - tabBarHeight - TOP_GAP,
  );

  // The animated layers carry only position, height cap, opacity and slide in `style`; the look
  // stays in classes on plain views inside them. NativeWind does not style an Animated.View on
  // web, where the panel used to land at the top of the screen with no scrim.
  return (
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 top-0"
      style={{ bottom: tabBarHeight }}
      testID={testID}
      // Only while open: a sheet sliding away must not hold VoiceOver from the next one.
      accessibilityViewIsModal={open}
      onAccessibilityEscape={closeSheet}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress }]}>
        <Pressable
          testID="shell-sheet-scrim"
          className="flex-1 bg-scrim"
          onPress={closeSheet}
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
        />
      </Animated.View>
      <Animated.View
        testID={testID ? `${testID}-panel` : undefined}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          maxHeight,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [420, 0],
              }),
            },
          ],
        }}
      >
        <View
          className="mx-2 shrink rounded-2.5xl bg-paper px-3.5 pb-4 pt-2"
          style={{ boxShadow: "0 -12px 40px rgba(0,0,0,0.18)" }}
        >
          <View className="mb-3.5 h-1 w-9 self-center rounded-sm bg-line-2" />
          {scroll ? (
            <ScrollView
              style={{ maxHeight: Math.round(windowHeight * 0.72) }}
              bounces={false}
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              testID={testID ? `${testID}-scroll` : undefined}
            >
              {children}
            </ScrollView>
          ) : (
            children
          )}
        </View>
      </Animated.View>
    </View>
  );
}

/**
 * The rows of a sheet that can hold more than fit (switcher, Menu): the list gives way to the
 * panel's height cap and to anything pinned under it, shows its scroll indicator (flashed on
 * open, kept drawn on Android) and bounces, so a cut row reads as "more below".
 */
export function ShellSheetScroll({
  children,
  testID,
}: PropsWithChildren<{ testID?: string }>) {
  const scroller = useRef<ScrollView>(null);
  useEffect(() => {
    // After the slide-in, once the list has its final size.
    const timer = setTimeout(
      () => scroller.current?.flashScrollIndicators(),
      SLIDE_MS,
    );
    return () => clearTimeout(timer);
  }, []);
  return (
    <ScrollView
      ref={scroller}
      testID={testID}
      style={{ flexShrink: 1 }}
      showsVerticalScrollIndicator
      persistentScrollbar
    >
      {children}
    </ScrollView>
  );
}

/**
 * What the shell sheets cover: the tab scenes and the tab bar. While a sheet is open TalkBack
 * skips it (Android has no modal flag, so the background is hidden instead), and VoiceOver too.
 */
export function ShellSheetBackground({ children }: PropsWithChildren) {
  const { sheet } = useShell();
  const covered = sheet !== null;
  return (
    <View
      className="flex-1"
      importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
      accessibilityElementsHidden={covered}
    >
      {children}
    </View>
  );
}
