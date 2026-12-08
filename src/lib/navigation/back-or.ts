import type { useRouter } from "expo-router";

type BackRouter = Pick<
  ReturnType<typeof useRouter>,
  "back" | "canGoBack" | "replace"
>;

/** Where a screen goes when it has no history: its parent list. */
export type BackFallback = Parameters<BackRouter["replace"]>[0];

/**
 * Leaves a screen after a save or a delete: back to where the user came from, or, when the
 * screen was opened by a deep link or a notification and has no history, replaced by its
 * parent list. A bare `router.back()` does nothing there, so the deleted record stayed on
 * screen with live actions.
 */
export function backOr(router: BackRouter, fallback: BackFallback): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
