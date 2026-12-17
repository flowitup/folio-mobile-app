import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import {
  EDGE_FADE_WIDTH,
  edgeFadeStyle,
} from "@/components/ui/edge-fade-scroll-view";
import { useTokens } from "@/theme/tokens";

/**
 * Wave 9: each chip's frame is at least the platform's touch minimum (44 pt iOS, 48 dp Android
 * and the web build); the 34px pill keeps its drawn size inside it (Android measured the chips
 * 34 dp tall). Object styles, never a function (css-interop). The scroller no longer caps its
 * height at the pill's (`max-h-[34px]`): it neither grows nor shrinks (`flexGrow: 0`,
 * `flexShrink: 0`; a shrinking scroller in a fixed-height column would cut the frames), so it
 * is as tall as its frames.
 */
const CHIP_ROW_TOUCH = {
  minHeight: BUTTON_MIN_HEIGHT.sm,
  justifyContent: "center",
} as const;
const CHIP_ROW_SCROLL = { flexGrow: 0, flexShrink: 0 } as const;

/**
 * 2a filter chips: 34px pills, 1px line-2 when idle, ink fill + on-ink text when active.
 * Rendered in a horizontal scroller that bleeds 16px past the screen padding.
 */
export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  testID,
  trailing,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
  trailing?: React.ReactNode;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="-mx-4"
      style={CHIP_ROW_SCROLL}
      contentContainerClassName="flex-row items-center gap-1.5 px-4"
      testID={testID}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            onPress={() => onChange(option.value)}
            accessibilityState={{ selected: active }}
            className="active:opacity-70"
            style={CHIP_ROW_TOUCH}
          >
            <View
              testID={testID ? `${testID}-${option.value}-pill` : undefined}
              className={`min-h-[34px] justify-center rounded-full border px-[13px] py-1 ${active ? "border-ink bg-ink" : "border-line-2 bg-transparent"}`}
            >
              <Text
                className={`font-sans-medium text-[13px] ${active ? "text-on-ink" : "text-ink"}`}
              >
                {option.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {trailing ? <View>{trailing}</View> : null}
    </ScrollView>
  );
}

/** The track's padding around the segments, and a segment's side padding, in points. */
const TRACK_PAD = 3;
/** `bg-ink-block-tile` (tailwind.config.js): the track on an ink block, for its edge fades. */
const INK_TRACK_COLOR = "#2c2a26";
const SEGMENT_PAD_X = 4;

/**
 * 2a segmented control: paper-2 track r12 p3, card thumb r10 with a 1px shadow.
 * J2-004: every segment is drawn at least the platform's touch minimum (44 pt iOS, 48 dp
 * Android and the web build), as a minimum and never a fixed height.
 * J2-032 / J2-033: a label is never cut and never broken inside a word: it stays on one line.
 * The segments share the track equally while every label fits its share (as drawn); otherwise
 * each keeps its label's width and the rest of the track is shared out. Wave 9: when even that
 * does not fit (font 150 %, Larger Text, a long French word), the segments wrap onto a second
 * line inside the track instead of scrolling sideways, so no tab is cut at the edge or hidden
 * past it (Android round 4: "Thanh toán" cut at 411 dp, only three tabs at 360 dp).
 *
 * `overflow="scroll"` (the labor tab's five segments, iOS test of the weekly plan): a row that
 * does not fit stays on ONE line and scrolls sideways instead of wrapping onto a second line.
 * The edge where segments are cut fades into the track, so the row reads as "more this way"
 * and never as a clipped label; the chosen segment is always scrolled into view.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testID,
  size = "md",
  tone = "paper",
  overflow = "wrap",
  accessibilityLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
  /** md = r12 track (labor); sm = r9 track (billing). Both at least the touch minimum. */
  size?: "md" | "sm";
  /**
   * "ink": on the ink block of a tab screen (Chi phí: "Sổ chi" | "Biểu đồ"). A tile track, a
   * light thumb with ink text (15.9:1), the other label in the block's muted tone (6.6:1).
   */
  tone?: "paper" | "ink";
  /** What a row too wide for its track does: a second line (default), or one scrolling line. */
  overflow?: "wrap" | "scroll";
  /** Names the group for a screen reader. */
  accessibilityLabel?: string;
}) {
  const tokens = useTokens();
  const ink = tone === "ink";
  const track = size === "md" ? "rounded-xl" : "rounded-[9px]";
  const thumb = size === "md" ? "rounded-[10px]" : "rounded-[7px]";
  const scroll = useRef<ScrollView>(null);
  const layouts = useRef(new Map<string, { x: number; width: number }>());
  const offset = useRef(0);
  const [trackWidth, setTrackWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  // Which edges cut the row (scroll mode): state only changes when an edge does.
  const [cut, setCut] = useState({ left: false, right: false });
  const [labelWidths, setLabelWidths] = useState<Record<string, number>>({});
  // Each segment's equal share of the track; 0 until the track is laid out.
  const share =
    trackWidth > 0
      ? Math.floor((trackWidth - 2 * TRACK_PAD) / Math.max(1, options.length))
      : 0;
  const equal = options.every(
    (option) => (labelWidths[option.value] ?? 0) + 2 * SEGMENT_PAD_X <= share,
  );
  // Wave 9: every label measured, and their whole widths side by side are wider than the track.
  const wrap =
    overflow === "wrap" &&
    trackWidth > 0 &&
    options.every((option) => labelWidths[option.value] !== undefined) &&
    options.reduce(
      (sum, option) =>
        sum + (labelWidths[option.value] ?? 0) + 2 * SEGMENT_PAD_X,
      2 * TRACK_PAD,
    ) > trackWidth;

  const reveal = useCallback(() => {
    const item = layouts.current.get(value);
    if (!item || trackWidth <= 0 || wrap) return;
    const left = item.x - TRACK_PAD;
    const right = item.x + item.width + TRACK_PAD;
    if (left < offset.current)
      scroll.current?.scrollTo({ x: Math.max(0, left), animated: true });
    else if (right > offset.current + trackWidth)
      scroll.current?.scrollTo({ x: right - trackWidth, animated: true });
  }, [value, trackWidth, wrap]);
  useEffect(() => reveal(), [reveal]);

  const markCut = useCallback(() => {
    if (overflow !== "scroll") return;
    const left = offset.current > 1;
    const right = contentWidth - offset.current - trackWidth > 1;
    setCut((current) =>
      current.left === left && current.right === right
        ? current
        : { left, right },
    );
  }, [overflow, contentWidth, trackWidth]);
  useEffect(() => markCut(), [markCut]);

  return (
    <View
      className={`overflow-hidden ${ink ? "bg-ink-block-tile" : "bg-paper-2"} ${track}`}
      testID={testID}
      accessibilityRole={accessibilityLabel ? "tablist" : undefined}
      accessibilityLabel={accessibilityLabel}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      <ScrollView
        ref={scroll}
        horizontal
        testID={testID ? `${testID}-scroll` : undefined}
        showsHorizontalScrollIndicator={false}
        // No bounce or glow while everything fits; a tap selects even with the keyboard up.
        alwaysBounceHorizontal={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.x;
          markCut();
        }}
        onContentSizeChange={(width) => setContentWidth(width)}
        contentContainerStyle={
          wrap
            ? {
                flexGrow: 1,
                padding: TRACK_PAD,
                flexWrap: "wrap",
                width: trackWidth,
              }
            : { flexGrow: 1, padding: TRACK_PAD }
        }
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              testID={testID ? `${testID}-${option.value}` : undefined}
              onPress={() => onChange(option.value)}
              onLayout={(event) => {
                layouts.current.set(option.value, event.nativeEvent.layout);
                if (active) reveal();
              }}
              accessibilityRole={accessibilityLabel ? "tab" : undefined}
              accessibilityState={{ selected: active }}
              className={`items-center justify-center ${thumb} ${active ? (ink ? "bg-on-ink-block" : "bg-card") : ""}`}
              style={[
                {
                  minHeight: BUTTON_MIN_HEIGHT.sm,
                  minWidth: equal ? share : 0,
                  paddingHorizontal: SEGMENT_PAD_X,
                  flexGrow: 1,
                },
                active ? { boxShadow: "0 1px 2px rgba(26,26,26,0.08)" } : null,
              ]}
            >
              <Text
                numberOfLines={1}
                onLayout={(event) => {
                  const width = event.nativeEvent.layout.width;
                  setLabelWidths((current) =>
                    current[option.value] === width
                      ? current
                      : { ...current, [option.value]: width },
                  );
                }}
                className={`font-sans-medium text-[13px] ${
                  ink
                    ? active
                      ? "text-ink-block"
                      : "text-ink-block-muted"
                    : active
                      ? "text-ink"
                      : "text-muted"
                }`}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {overflow === "scroll"
        ? (["left", "right"] as const).map((side) =>
            cut[side] ? (
              <View
                key={side}
                testID={testID ? `${testID}-fade-${side}` : undefined}
                pointerEvents="none"
                className="absolute bottom-0 top-0"
                style={[
                  { width: EDGE_FADE_WIDTH, [side]: 0 },
                  edgeFadeStyle(side, ink ? INK_TRACK_COLOR : tokens.paper2),
                ]}
              />
            ) : null,
          )
        : null}
    </View>
  );
}
