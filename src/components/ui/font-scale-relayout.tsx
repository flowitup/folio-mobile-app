import { Fragment, useState, type ReactNode } from "react";
import { useWindowDimensions } from "react-native";

import { useAnySheetOpen } from "@/components/ui/sheet";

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
 *
 * TL should-fix 1 (22:14Z): a sheet open on the screen keeps what was typed in it (Lương's pay
 * sheet with an amount). While any sheet is open the screen keeps its key; it takes the new size
 * once the last sheet has closed.
 */
export function FontScaleRelayout({ children }: { children: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  const sheetOpen = useAnySheetOpen();
  const [keyScale, setKeyScale] = useState(fontScale);
  // Derived from the previous render (React's "storing information from previous renders"):
  // the new key is taken before the children render, never while a sheet is open.
  if (!sheetOpen && keyScale !== fontScale) setKeyScale(fontScale);
  const scale = sheetOpen ? keyScale : fontScale;
  return <Fragment key={`font-scale-${scale}`}>{children}</Fragment>;
}
