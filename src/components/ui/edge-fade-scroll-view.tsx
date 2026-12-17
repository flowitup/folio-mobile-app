import type { PropsWithChildren } from "react";
import { useRef, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import type { ViewStyle } from "react-native";

/**
 * Width of the fade drawn over a cut edge: wider than the gap between two tabs, so the last
 * visible label fades even when the cut falls between two of them.
 */
export const EDGE_FADE_WIDTH = 40;

type Props = PropsWithChildren<{
  /** Classes of the frame around the scroller (margins, bottom line…). */
  className?: string;
  /** Classes of the scroller itself. */
  scrollClassName?: string;
  contentContainerClassName?: string;
  /** Background the row sits on: the fades blend into it. */
  fadeColor: string;
  testID?: string;
}>;

/** `#rrggbb` → `rgba(r, g, b, alpha)`; other colour strings are returned as they are. */
function withAlpha(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return color;
  const [r, g, b] = [0, 2, 4].map((at) =>
    parseInt(match[1].slice(at, at + 2), 16),
  );
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** The gradient of one edge fade: transparent on the inside, `color` at the edge. */
export function edgeFadeStyle(
  side: "left" | "right",
  color: string,
): ViewStyle {
  const gradient = `linear-gradient(${side === "right" ? "90deg" : "270deg"}, ${withAlpha(color, 0)} 0%, ${color} 100%)`;
  // RN 0.86 draws CSS gradients through `experimental_backgroundImage`; the browser build takes
  // the CSS property itself.
  return Platform.OS === "web"
    ? ({ backgroundImage: gradient } as ViewStyle)
    : { experimental_backgroundImage: gradient };
}

/**
 * Horizontal scroller (tabs, chips) that fades the edge where its content is cut, so a row that
 * does not fit the screen shows that it scrolls instead of ending on a clipped label. No fade
 * when everything fits; the left one appears once the row is scrolled.
 *
 * Sizes and the scroll offset are kept outside state; only the two "cut" flags are state, so a
 * scroll re-renders the row only when an edge changes, not on every scroll event.
 */
export function EdgeFadeScrollView({
  className,
  scrollClassName,
  contentContainerClassName,
  fadeColor,
  testID,
  children,
}: Props) {
  const geometry = useRef({ width: 0, contentWidth: 0, offset: 0 });
  const [cutLeft, setCutLeft] = useState(false);
  const [cutRight, setCutRight] = useState(false);
  const measure = (next: Partial<typeof geometry.current>) => {
    const { width, contentWidth, offset } = Object.assign(
      geometry.current,
      next,
    );
    setCutLeft(offset > 1);
    setCutRight(contentWidth - offset - width > 1);
  };

  return (
    <View className={className}>
      <ScrollView
        testID={testID}
        horizontal
        showsHorizontalScrollIndicator={false}
        className={scrollClassName}
        contentContainerClassName={contentContainerClassName}
        onLayout={(event) => measure({ width: event.nativeEvent.layout.width })}
        onContentSizeChange={(w) => measure({ contentWidth: w })}
        onScroll={(event) =>
          measure({ offset: event.nativeEvent.contentOffset.x })
        }
        scrollEventThrottle={32}
      >
        {children}
      </ScrollView>
      {(["left", "right"] as const).map((side) =>
        (side === "left" ? cutLeft : cutRight) ? (
          <View
            key={side}
            testID={testID ? `${testID}-fade-${side}` : undefined}
            pointerEvents="none"
            className="absolute bottom-0 top-0"
            style={[
              { width: EDGE_FADE_WIDTH, [side]: 0 },
              edgeFadeStyle(side, fadeColor),
            ]}
          />
        ) : null,
      )}
    </View>
  );
}
