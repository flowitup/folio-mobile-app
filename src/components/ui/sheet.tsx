import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import type { BottomSheetBackdropProps } from "@gorhom/bottom-sheet";
import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { PropsWithChildren } from "react";
import { BackHandler, Keyboard, Platform, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTokens } from "@/theme/tokens";

const DEFAULT_SNAP_POINTS = ["50%", "90%"];

/**
 * How many sheets are open right now, for what floats over the screen (the chat button) and
 * must step aside while one is: a sheet is presented in a portal above the screen, so the
 * screen itself cannot tell.
 */
let openSheets = 0;
const openSheetListeners = new Set<() => void>();

function countOpenSheet(delta: 1 | -1) {
  openSheets += delta;
  openSheetListeners.forEach((listener) => listener());
}

function subscribeOpenSheets(listener: () => void) {
  openSheetListeners.add(listener);
  return () => {
    openSheetListeners.delete(listener);
  };
}

/** True while any `Sheet` is open: from the moment it starts to slide in until it has closed. */
export function useAnySheetOpen(): boolean {
  return useSyncExternalStore(
    subscribeOpenSheets,
    () => openSheets > 0,
    () => false,
  );
}

type Props = PropsWithChildren<{
  title?: string;
  snapPoints?: (string | number)[];
  /** Called once the sheet has closed, however it was closed (swipe, backdrop, dismiss()). */
  onDismiss?: () => void;
  /**
   * While true the user cannot close the sheet: no swipe down, no backdrop tap, and Android
   * Back is spent without closing it. For a sheet whose request is still running, so its
   * answer (or its failure) is still shown in it. `dismiss()` from code still closes it.
   */
  locked?: boolean;
  /**
   * iOS: the scroller makes room for the keyboard and brings the field being typed in above
   * it. For a sheet with fields down its whole height (a task's days). Android already gets
   * that room from `useKeyboardOverlap`.
   */
  avoidKeyboard?: boolean;
}>;

/**
 * Height the keyboard hides at the bottom of a sheet, so its scroller can leave room and
 * the submit button stays reachable.
 *
 * Android only. The manifest already asks for `adjustResize`, but the app is edge-to-edge,
 * where the system stops resizing the window — so the sheet keeps its full height and the
 * keyboard simply covers the bottom of it, with nothing to scroll. On iOS gorhom's own
 * `keyboardBehavior: "interactive"` lifts the sheet, and adding padding there would scroll
 * past the content instead.
 */
export function useKeyboardOverlap(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const shown = Keyboard.addListener("keyboardDidShow", (event) =>
      setHeight(event.endCoordinates.height),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return height;
}

/**
 * Bottom sheet modal wrapper (paper panel, r20, line-2 grabber). Open with `ref.current?.present()`.
 *
 * While it is open, Android's system Back closes it, as on any Android dialog, instead of
 * reaching the screen behind it. Back handlers run newest first, so a sheet opened over
 * another one (a Select in a form) is the one that closes.
 */
export const Sheet = forwardRef<BottomSheetModal, Props>(function Sheet(
  {
    title,
    snapPoints = DEFAULT_SNAP_POINTS,
    onDismiss,
    locked = false,
    avoidKeyboard = false,
    children,
  },
  ref,
) {
  const insets = useSafeAreaInsets();
  const tokens = useTokens();
  const keyboard = useKeyboardOverlap();
  const modal = useRef<BottomSheetModal | null>(null);
  const setModal = useCallback(
    (instance: BottomSheetModal | null) => {
      modal.current = instance;
      if (typeof ref === "function") ref(instance);
      else if (ref) ref.current = instance;
    },
    [ref],
  );
  // Open from the moment it starts to slide in until it has closed.
  const [open, setOpen] = useState(false);
  const handleAnimate = useCallback((_from: number, to: number) => {
    if (to >= 0) setOpen(true);
  }, []);
  const handleChange = useCallback((index: number) => setOpen(index >= 0), []);
  const handleDismiss = useCallback(() => {
    setOpen(false);
    onDismiss?.();
  }, [onDismiss]);
  useEffect(() => {
    if (!open) return;
    countOpenSheet(1);
    return () => countOpenSheet(-1);
  }, [open]);
  // Read by the Back handler without subscribing it again: a new subscription would put this
  // sheet's handler before the one of a sheet opened over it.
  const lockedRef = useRef(locked);
  useEffect(() => {
    lockedRef.current = locked;
  }, [locked]);
  useEffect(() => {
    if (!open) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (!lockedRef.current) modal.current?.dismiss();
        return true;
      },
    );
    return () => subscription.remove();
  }, [open]);
  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior={locked ? "none" : "close"}
        style={[props.style, { backgroundColor: tokens.scrim }]}
        opacity={1}
      />
    ),
    [tokens.scrim, locked],
  );

  return (
    <BottomSheetModal
      ref={setModal}
      snapPoints={snapPoints}
      onAnimate={handleAnimate}
      onChange={handleChange}
      onDismiss={handleDismiss}
      enablePanDownToClose={!locked}
      backdropComponent={renderBackdrop}
      enableDynamicSizing={false}
      // Design spec §3.4: top radius 16, grab handle 36 × 5 in `lineStrong` at 60 %.
      backgroundStyle={{ backgroundColor: tokens.paper, borderRadius: 16 }}
      handleIndicatorStyle={{
        backgroundColor: tokens.lineStrong,
        opacity: 0.6,
        width: 36,
        height: 5,
      }}
      // A sheet opened from inside another sheet (Select in a form) stacks instead of replacing it.
      stackBehavior="push"
    >
      <BottomSheetScrollView
        testID="sheet-scroll"
        // Without this a tap while the keyboard is up is spent dismissing it, so the
        // submit button needs two presses.
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={avoidKeyboard}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 + keyboard }}
      >
        {title ? (
          <View className="border-b border-line px-4 pb-3">
            {/* Sheet titles are 18 / 600 (type step 4); `text-lg` drew 15.75 on a phone. */}
            <Text
              testID="sheet-title"
              accessibilityRole="header"
              style={{
                fontFamily: "Inter_600SemiBold",
                fontSize: 18,
                lineHeight: 24,
                color: tokens.ink,
              }}
            >
              {title}
            </Text>
          </View>
        ) : null}
        {children}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
});
