import { Text } from "react-native";
import type { StyleProp, TextStyle } from "react-native";

import { splitDigitGroups } from "@/components/ui/ink-sheet-screen";

/**
 * A space the mono face draws one full digit wide is drawn at this share of the figure's size:
 * about a third of a digit, the gap a text face gives it.
 */
export const MONO_GAP_SCALE = 0.5;

const NARROW_NO_BREAK_SPACE = " ";
/** "…60", the space, "€": the space between the last digit and the unit. */
const UNIT_GAP_RE = /^(.*\d)([  ])([^\d\s].*)$/;

/**
 * Cuts an amount as formatMoney wrote it ("94 724,30 €") into the runs a mono face draws well
 * and the spaces it draws too wide. Same rule as the ink hero's figure (splitDigitGroups), plus
 * the space before the unit: JetBrains Mono gives U+00A0 a full digit's width, so "1 584,60 €"
 * read as a figure and a stray sign. U+202F between groups is not in the mono face; the phone
 * draws it from a text face, already narrow, so it stays as it is. Joined, the parts are the
 * string that came in.
 */
export function monoMoneyParts(
  text: string,
): { text: string; narrow: boolean }[] {
  const parts: { text: string; narrow: boolean }[] = [];
  for (const part of splitDigitGroups(text)) {
    if (part.gap) {
      parts.push({
        text: part.text,
        narrow: part.text !== NARROW_NO_BREAK_SPACE,
      });
      continue;
    }
    const unit = UNIT_GAP_RE.exec(part.text);
    if (!unit) {
      parts.push({ text: part.text, narrow: false });
      continue;
    }
    parts.push({ text: unit[1], narrow: false });
    parts.push({ text: unit[2], narrow: true });
    parts.push({ text: unit[3], narrow: false });
  }
  return parts;
}

type Props = {
  /** The amount, already formatted by formatMoney ("94 724,30 €"). */
  text: string;
  /** Font size of the figure; the wide spaces are drawn from it. */
  size: number;
  /** Mono family, colour, leading. */
  className?: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
};

/**
 * An amount in the mono face whose spaces are not a digit wide. The text is formatMoney's,
 * character for character, so a screen reader and a copy read the same amount.
 */
export function MonoMoney({ text, size, className, style, testID }: Props) {
  return (
    <Text
      testID={testID}
      className={className}
      style={[{ fontSize: size }, style]}
    >
      {monoMoneyParts(text).map((part, index) =>
        part.narrow ? (
          <Text
            key={index}
            testID={testID ? `${testID}-gap` : undefined}
            style={{ fontSize: size * MONO_GAP_SCALE }}
          >
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}
