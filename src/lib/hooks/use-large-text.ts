import { useWindowDimensions } from "react-native";

/**
 * Wave 9: the text-size multiplier from which a row of title and amount side by side no longer
 * leaves the title room for a whole word. Android "Font size" 150 % is 1.5; iOS Larger Text is
 * at least 1.35 from the first accessibility size on (xxxLarge, the largest ordinary size, is
 * about 1.24 and keeps the side-by-side row).
 */
export const LARGE_TEXT_SCALE = 1.3;

/**
 * True while the phone's text size is at least `LARGE_TEXT_SCALE`. Re-renders when the user
 * changes it (React Native's window dimensions carry the font scale).
 */
export function useLargeText(): boolean {
  return useWindowDimensions().fontScale >= LARGE_TEXT_SCALE;
}
