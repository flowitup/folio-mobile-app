import { Text, View } from "react-native";

import { readableTextOn } from "@/theme/contrast";
import { initialOf, useTokens } from "@/theme/tokens";

type Props = {
  name: string | null | undefined;
  size?: number;
  /** Fill color; defaults to the paper-2 "account" avatar with a 1px line border. */
  color?: string;
  /** Initial color when `color` is set (white, or ink on a light fill such as the orange accent). */
  textColor?: string;
  /** Square tile with the Fraunces initial (project switcher) instead of a round Inter avatar. */
  square?: boolean;
  /** The letter to draw instead of the name's first character (a site's, J2-018). */
  initial?: string;
  testID?: string;
};

/** Initials avatar: round colored circle for people, ink square with a serif initial for projects. */
export function Avatar({
  name,
  size = 36,
  color,
  textColor: textColorProp,
  square = false,
  initial,
  testID,
}: Props) {
  const tokens = useTokens();
  const fill = color ?? (square ? tokens.ink : tokens.paper2);
  const textColor =
    textColorProp ??
    (color ? readableTextOn(color) : square ? tokens.onInk : tokens.ink);
  return (
    <View
      testID={testID}
      className="items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: square ? Math.round(size / 4) : size / 2,
        backgroundColor: fill,
        borderWidth: color || square ? 0 : 1,
        borderColor: tokens.line,
      }}
    >
      <Text
        className={square ? "font-serif" : "font-sans-semibold"}
        style={{
          color: textColor,
          fontSize: square ? Math.round(size * 0.52) : Math.round(size * 0.38),
        }}
      >
        {initial ?? initialOf(name)}
      </Text>
    </View>
  );
}
