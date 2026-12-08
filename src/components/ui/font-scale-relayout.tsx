import { Fragment, type ReactNode } from "react";
import { useWindowDimensions } from "react-native";

/**
 * S4-H-4 (J2-040, iOS "Larger Text" changed while the app is open or in the background): React
 * Native draws every text again at the new size but keeps the heights it measured at the old
 * one, so each line shows only its top half (home, Nhân công). Measured afresh, the same screen
 * is whole: the round-3 home started at that size was readable, and Lương, opened after the
 * change, was laid out at full size. So this boundary mounts its screen again when the text size
 * changes: every text is new and measured at the size of the moment. The screen's data comes
 * back from the query cache; what it held only in its own state (a scroll position, a selected
 * tab) starts again, as after a cold start. While the size stays the same the key is the same:
 * nothing is mounted again, so the default size and Android are untouched.
 */
export function FontScaleRelayout({ children }: { children: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  return <Fragment key={`font-scale-${fontScale}`}>{children}</Fragment>;
}
