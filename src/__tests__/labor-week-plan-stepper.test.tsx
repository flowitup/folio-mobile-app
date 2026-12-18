import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";

import {
  QtyStepper,
  STEPPER_REPEAT_MS,
} from "@/features/labor/week-plan/week-plan-stepper";

/**
 * The − / figure / + of a day's quantity, on its own: one step per press, a held button that
 * keeps counting, a figure typed with the decimal keypad, and never under 0.
 */
const onStep = jest.fn();
const onType = jest.fn();
const onCommit = jest.fn();

function Harness({ start }: { start: number | null }) {
  const [value, setValue] = useState<number | null>(start);
  return (
    <QtyStepper
      id="t1-2026-12-17"
      value={value}
      unit="cửa"
      onStep={(next) => {
        onStep(next);
        setValue(next);
      }}
      onType={(next) => {
        onType(next);
        setValue(next);
      }}
      onCommit={onCommit}
      label="Số lượng Thứ 5: Lắp cửa"
      decreaseLabel="Giảm số lượng Thứ 5"
      increaseLabel="Tăng số lượng Thứ 5"
    />
  );
}

const field = () => screen.getByTestId("wp-qty-t1-2026-12-17");
const plus = () => screen.getByTestId("wp-plus-t1-2026-12-17");
const minus = () => screen.getByTestId("wp-minus-t1-2026-12-17");

beforeEach(() => {
  jest.clearAllMocks();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("weekly plan · the quantity stepper", () => {
  it("moves by one on each press, with the unit beside the figure", async () => {
    await render(<Harness start={3} />);
    expect(field().props.value).toBe("3");
    expect(screen.getByText("cửa")).toBeTruthy();

    await fireEvent.press(plus());
    await fireEvent.press(plus());
    await fireEvent.press(minus());

    expect(onStep.mock.calls.map(([next]) => next)).toEqual([4, 5, 4]);
    expect(field().props.value).toBe("4");
    // A press on a button is not typing: nothing asks to save at once.
    expect(onType).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("names the field and its two buttons for a screen reader", async () => {
    await render(<Harness start={3} />);

    expect(field().props.accessibilityLabel).toBe("Số lượng Thứ 5: Lắp cửa");
    expect(plus().props).toMatchObject({
      accessibilityRole: "button",
      accessibilityLabel: "Tăng số lượng Thứ 5",
    });
    expect(minus().props).toMatchObject({
      accessibilityRole: "button",
      accessibilityLabel: "Giảm số lượng Thứ 5",
    });
  });

  it("starts an empty day at 1 on +, and has nothing to take off it", async () => {
    await render(<Harness start={null} />);
    expect(field().props.value).toBe("");
    expect(minus().props.accessibilityState).toMatchObject({ disabled: true });

    await fireEvent.press(minus());
    expect(onStep).not.toHaveBeenCalled();
    await fireEvent.press(plus());
    expect(onStep).toHaveBeenCalledWith(1);
    expect(minus().props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });

  it("stops at 0: a half goes to 0, and 0 stays", async () => {
    await render(<Harness start={0.5} />);

    await fireEvent.press(minus());
    expect(onStep.mock.calls).toEqual([[0]]);
    expect(field().props.value).toBe("0");
    expect(minus().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("keeps counting while + is held, and stops when it is let go", async () => {
    jest.useFakeTimers();
    await render(<Harness start={2} />);

    await fireEvent(plus(), "longPress");
    await act(async () => {
      jest.advanceTimersByTime(STEPPER_REPEAT_MS * 5);
    });
    expect(onStep.mock.calls.map(([next]) => next)).toEqual([3, 4, 5, 6, 7]);
    expect(field().props.value).toBe("7");

    await fireEvent(plus(), "pressOut");
    await act(async () => {
      jest.advanceTimersByTime(STEPPER_REPEAT_MS * 5);
    });
    expect(onStep).toHaveBeenCalledTimes(5);
  });

  it("counts down to 0 while − is held, then stops by itself", async () => {
    jest.useFakeTimers();
    await render(<Harness start={3} />);

    await fireEvent(minus(), "longPress");
    await act(async () => {
      jest.advanceTimersByTime(STEPPER_REPEAT_MS * 20);
    });

    expect(onStep.mock.calls.map(([next]) => next)).toEqual([2, 1, 0]);
    expect(field().props.value).toBe("0");
  });

  it("takes a figure typed with the decimal keypad, and saves when the field is left", async () => {
    await render(<Harness start={3} />);
    expect(field().props.keyboardType).toBe("decimal-pad");
    expect(field().props.selectTextOnFocus).toBe(true);

    await fireEvent.changeText(field(), "2,5");
    expect(onType).toHaveBeenLastCalledWith(2.5);
    expect(onCommit).not.toHaveBeenCalled();
    await fireEvent(field(), "blur");
    expect(onCommit).toHaveBeenCalledTimes(1);

    // + goes on from what was typed.
    await fireEvent.press(plus());
    expect(onStep).toHaveBeenLastCalledWith(3.5);
    expect(field().props.value).toBe("3,5");
  });

  it("never passes on something that is not a quantity", async () => {
    await render(<Harness start={3} />);

    await fireEvent.changeText(field(), "ba");
    expect(onType).not.toHaveBeenCalled();
    await fireEvent(field(), "blur");
    expect(field().props.value).toBe("3");
  });
});
