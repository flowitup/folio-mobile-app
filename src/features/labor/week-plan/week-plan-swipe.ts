/**
 * A swipe left or right over the day's list goes to the next or the previous day. The list
 * sits in the page's scroller: a finger that goes up or down still scrolls the page, and one
 * that goes sideways is taken from the card under it, so the swipe never opens a task.
 *
 * The page's scroll always wins. A touch is judged once: as soon as the finger has gone up or
 * down by `SWIPE_FAIL_DY` it is a scroll until it lifts, however far it goes sideways after
 * that (a fast flick often starts with a hook). And a swipe that was taken is handed back the
 * moment the page asks for it, which it only does when it starts to scroll.
 */

import { useRef } from "react";
import type { GestureResponderEvent, ViewProps } from "react-native";

import { swipeDayStep } from "@/lib/labor/week-plan";

/** Sideways travel from which the finger is taken to be swiping, not pressing a card. */
export const SWIPE_CLAIM_DX = 16;
/** Travel up or down from which the touch is a scroll of the page, for good. */
export const SWIPE_FAIL_DY = 10;

type SwipeProps = Pick<
  ViewProps,
  | "onTouchStart"
  | "onMoveShouldSetResponderCapture"
  | "onResponderTerminationRequest"
  | "onResponderRelease"
  | "onResponderTerminate"
>;

/** Props for the view that holds the list. `enabled` false: nothing is listened to. */
export function useDaySwipe(
  enabled: boolean,
  onStep: (delta: 1 | -1) => void,
): SwipeProps {
  const start = useRef<{ x: number; y: number } | null>(null);
  // The touch went up or down first: it is never a swipe.
  const failed = useRef(false);
  if (!enabled) return {};
  const travel = (event: GestureResponderEvent) => {
    const from = start.current;
    if (!from) return null;
    return {
      dx: event.nativeEvent.pageX - from.x,
      dy: event.nativeEvent.pageY - from.y,
    };
  };
  return {
    onTouchStart: (event) => {
      start.current = {
        x: event.nativeEvent.pageX,
        y: event.nativeEvent.pageY,
      };
      failed.current = false;
    },
    onMoveShouldSetResponderCapture: (event) => {
      const moved = travel(event);
      if (moved === null || failed.current) return false;
      if (Math.abs(moved.dy) > SWIPE_FAIL_DY) {
        failed.current = true;
        return false;
      }
      return (
        Math.abs(moved.dx) > SWIPE_CLAIM_DX &&
        Math.abs(moved.dx) > 2 * Math.abs(moved.dy)
      );
    },
    // The page starts to scroll: it takes the finger back, and no day changes.
    onResponderTerminationRequest: () => true,
    onResponderRelease: (event) => {
      const moved = travel(event);
      start.current = null;
      const step = moved ? swipeDayStep(moved.dx, moved.dy) : 0;
      if (step !== 0) onStep(step);
    },
    onResponderTerminate: () => {
      start.current = null;
      failed.current = true;
    },
  };
}
