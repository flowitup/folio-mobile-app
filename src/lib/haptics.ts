import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/**
 * One light "done" pulse when an attendance save has succeeded (S3-MOB-17, po §7.3): sent by
 * `useApiMutation` in the same moment as the success toast, which stays, and only for the four
 * attendance saves that ask for it (`haptic: "success"`). Never on a failed or refused save.
 *
 * - iPhone: the system "success" notification feedback; the phone's System Haptics switch
 *   decides, as for every app.
 * - Android: the view's "confirm" haptic, which follows the phone's touch-feedback setting and
 *   needs no vibrate permission (the Vibrator path of `notificationAsync` ignores that setting).
 * - Web (the Expo export): nothing.
 *
 * No Folio setting, no prompt. Reduce Motion does not switch it off: it is not motion (PO).
 * Fire and forget: never awaited by a save, and a refusal of the platform is swallowed.
 */
export function successPulse(): void {
  if (Platform.OS === "web") return;
  try {
    const pulse =
      Platform.OS === "android"
        ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm)
        : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void pulse.catch(() => undefined);
  } catch {
    // No haptics engine here: the toast is the confirmation.
  }
}
