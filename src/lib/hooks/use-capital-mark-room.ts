import { useWindowDimensions } from "react-native";

/**
 * A Vietnamese capital with two marks above it (Ể, Ầ, Ổ, Ấ, Ắ …) rises above the font's ascent:
 * in Inter its top is 1.105 em above the baseline, 0.136 em over the ascent (0.969 em). iOS draws
 * a Text only inside its own box, which starts at the ascent, so the top mark was cut: the home
 * hero's label read "CÒN LẠI ĐÊ CHI" (Mac round 5, check 1). Mac round 6 saw it whole with this
 * room, at the default and at the largest text size.
 *
 * An uppercase label that holds such a capital takes 0.2 em of room above its line, with the text
 * size, and gives it back with a negative margin: nothing moves on any platform and iOS draws the
 * marks. Android (font padding) and the web drew them already.
 */
export const CAPITAL_MARK_ROOM_EM = 0.2;

/** The room above a label of `fontSize` px at the text size `fontScale`, given back below. */
export function capitalMarkRoom(fontSize: number, fontScale: number) {
  const room = Math.ceil(
    fontSize * CAPITAL_MARK_ROOM_EM * Math.max(1, fontScale),
  );
  return { paddingTop: room, marginTop: -room };
}

/** `capitalMarkRoom` at the phone's text size; re-renders when the user changes it. */
export function useCapitalMarkRoom(fontSize: number) {
  return capitalMarkRoom(fontSize, useWindowDimensions().fontScale);
}
