import { Children, useState } from "react";
import type { ReactNode } from "react";
import { Platform, Text, View, useWindowDimensions } from "react-native";

import { kpiColumns } from "@/lib/dashboard/fit-figure";

const GAP = 8;

type Props = {
  children: ReactNode;
  /** Narrowest card that still shows its widest figure whole. */
  minCardWidth: number;
  testID?: string;
};

/**
 * A row of KPI cards that becomes two columns when three no longer fit their figures
 * (a 360 px phone, large text): the third card then spans the row below. When two do not fit
 * either, each card takes the whole row. `minCardWidth` is measured at the default text size;
 * the phone draws every figure `fontScale` times wider, so the row compares at that scale (F1).
 */
export function KpiRow({ children, minCardWidth, testID }: Props) {
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const items = Children.toArray(children).filter(Boolean);
  const columns = kpiColumns(
    items.length,
    width,
    GAP,
    minCardWidth * Math.max(1, fontScale),
  );
  const basis =
    columns < items.length
      ? columns === 1
        ? width
        : (width - GAP) / 2
      : undefined;
  return (
    <View
      testID={testID}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      className="flex-row flex-wrap"
      style={{ gap: GAP }}
    >
      {items.map((child, index) => (
        <View
          key={index}
          style={
            basis === undefined
              ? { flex: 1 }
              : { flexBasis: basis, flexGrow: 1 }
          }
        >
          {child}
        </View>
      ))}
    </View>
  );
}

/** Room between two words of a `WholeWords` label (about a space at 10.5 pt). */
const WORD_GAP = 3;

/**
 * The units a label may break between: its words, and inside a word the parts after a hyphen,
 * the hyphen kept on the left ("Jours-ouvriers" → "Jours-" | "ouvriers"). `space` marks a unit
 * followed by a space in the label.
 */
export function wordUnits(label: string): { text: string; space: boolean }[] {
  const words = label.trim().split(/\s+/).filter(Boolean);
  return words.flatMap((word, wordIndex) => {
    const parts = word.match(/[^-]*-|[^-]+/g) ?? [word];
    return parts.map((text, partIndex) => ({
      text,
      space: partIndex === parts.length - 1 && wordIndex < words.length - 1,
    }));
  });
}

/**
 * A KPI label that never breaks inside a word (J2-033: Android drew "JOURS-OUVRIER / S"): each
 * unit of `wordUnits` stays on one line and the label wraps only between units. A unit wider
 * than the card shrinks a little (iOS, Android) rather than being cut. VoiceOver and TalkBack
 * read the label once, as written; the web build reads its words in order (no `aria-label` on a
 * plain `div`, which axe rejects).
 */
export function WholeWords({
  label,
  className,
  testID,
}: {
  label: string;
  className?: string;
  testID?: string;
}) {
  const readOnce =
    Platform.OS === "web"
      ? undefined
      : { accessible: true, accessibilityLabel: label };
  return (
    <View testID={testID} {...readOnce} className="flex-row flex-wrap">
      {wordUnits(label).map((unit, index) => (
        <Text
          key={index}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          className={className}
          style={unit.space ? { marginRight: WORD_GAP } : undefined}
        >
          {unit.text}
        </Text>
      ))}
    </View>
  );
}
