/**
 * A swipe left or right over the day's list goes to the next or the previous day. The list
 * sits in the page's scroller: a finger that goes up or down still scrolls the page, and one
 * that goes sideways is taken from the card under it, so the swipe never opens a task.
 */

import { useRef } from "react";
import type { GestureResponderEvent, ViewProps } from "react-native";

import { swipeDayStep } from "@/lib/labor/week-plan";

/** Sideways travel from which the finger is taken to be swiping, not pressing a card. */
const CLAIM_DX = 12;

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
    },
    onMoveShouldSetResponderCapture: (event) => {
      const moved = travel(event);
      return (
        moved !== null &&
        Math.abs(moved.dx) > CLAIM_DX &&
        Math.abs(moved.dx) > 2 * Math.abs(moved.dy)
      );
    },
    // Once the finger swipes, the page does not take it back to scroll.
    onResponderTerminationRequest: () => false,
    onResponderRelease: (event) => {
      const moved = travel(event);
      start.current = null;
      const step = moved ? swipeDayStep(moved.dx, moved.dy) : 0;
      if (step !== 0) onStep(step);
    },
    onResponderTerminate: () => {
      start.current = null;
    },
  };
}
