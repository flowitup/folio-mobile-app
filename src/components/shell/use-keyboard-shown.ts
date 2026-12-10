import { useEffect, useState } from "react";
import { AppState, Keyboard } from "react-native";

/**
 * Whether the on-screen keyboard is up. iOS says so before it slides in (`will…`), Android only
 * once it is there (`did…`); listening to both covers each platform without a check.
 *
 * A hide event can go missing while the app is in the background (the keyboard leaves with it),
 * which would leave the tab bar hidden for good: when the app is active again, ask the keyboard.
 *
 * The floating tab bar and the chat tab both read it, so the tab goes and comes back with the
 * bar (S4-H-6, po.md §8.5 "Keyboard").
 */
export function useKeyboardShown(): boolean {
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
