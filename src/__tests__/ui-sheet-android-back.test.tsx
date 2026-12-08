import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { act, render } from "@testing-library/react-native";
import { createRef } from "react";
import type { ReactElement, RefObject } from "react";
import { BackHandler, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Metrics } from "react-native-safe-area-context";

import { Sheet } from "@/components/ui/sheet";

// D2-002 (T-27): Android's system Back must close an open form sheet (the log-day sheet,
// a note, a Select's options) instead of reaching the screen behind it.

// The shared bottom-sheet mock never reports opening or closing. This stand-in does it the
// way gorhom does: `onAnimate` as the slide-in starts, `onChange` once it settles, then
// `onChange(-1)` and `onDismiss` once it has closed.
type MockModalProps = {
  children?: unknown;
  onAnimate?: (from: number, to: number) => void;
  onChange?: (index: number) => void;
  onDismiss?: () => void;
  enablePanDownToClose?: boolean;
  backdropComponent?: (props: { style?: unknown }) => ReactElement<{
    pressBehavior?: unknown;
  }>;
};
// The props the sheet last gave gorhom's modal.
let mockModalProps: MockModalProps = {};
jest.mock("@gorhom/bottom-sheet", () => {
  const { Component } = jest.requireActual<typeof import("react")>("react");
  class MockBottomSheetModal extends Component<MockModalProps> {
    present() {
      this.props.onAnimate?.(-1, 0);
      this.props.onChange?.(0);
    }
    dismiss() {
      this.props.onChange?.(-1);
      this.props.onDismiss?.();
    }
    render() {
      mockModalProps = this.props;
      return this.props.children as never;
    }
  }
  return {
    BottomSheetModal: MockBottomSheetModal,
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ({ children }: { children: unknown }) => children,
  };
});

const SAFE_AREA_METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

type BackPress = Parameters<typeof BackHandler.addEventListener>[1];
let handlers: BackPress[] = [];

beforeEach(() => {
  handlers = [];
  jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, handler) => {
      handlers.push(handler);
      return {
        remove: () => {
          handlers = handlers.filter((candidate) => candidate !== handler);
        },
      };
    });
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** What Android does on Back: newest handler first, until one says it handled it. */
async function pressBack(): Promise<boolean> {
  let handled = false;
  await act(async () => {
    for (const handler of [...handlers].reverse()) {
      if (handler({ type: "hardwareBackPress", timeStamp: 0 })) {
        handled = true;
        return;
      }
    }
  });
  return handled;
}

type Modal = RefObject<BottomSheetModal | null>;

async function mount(sheets: { ref: Modal; onDismiss?: () => void }[]) {
  return render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      {sheets.map(({ ref, onDismiss }, index) => (
        <Sheet
          key={index}
          ref={ref}
          title={`Sheet ${index}`}
          onDismiss={onDismiss}
        >
          <Text>body</Text>
        </Sheet>
      ))}
    </SafeAreaProvider>,
  );
}

const present = (ref: Modal) => act(async () => ref.current?.present());

describe("Android Back and the shared Sheet (T-27)", () => {
  it("leaves Back alone while the sheet is closed", async () => {
    const ref = createRef<BottomSheetModal>();
    await mount([{ ref }]);

    expect(BackHandler.addEventListener).not.toHaveBeenCalled();
    expect(await pressBack()).toBe(false);
  });

  it("closes the open sheet on Back and stops there", async () => {
    const ref = createRef<BottomSheetModal>();
    const onDismiss = jest.fn();
    await mount([{ ref, onDismiss }]);

    await present(ref);
    expect(BackHandler.addEventListener).toHaveBeenCalledWith(
      "hardwareBackPress",
      expect.any(Function),
    );
    expect(handlers).toHaveLength(1);
    const dismiss = jest.spyOn(ref.current!, "dismiss");

    // true: the screen behind (tab history, the route) never sees this Back.
    expect(await pressBack()).toBe(true);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(handlers).toHaveLength(0);
    expect(await pressBack()).toBe(false);
  });

  it("removes the handler when the sheet is closed another way", async () => {
    const ref = createRef<BottomSheetModal>();
    await mount([{ ref }]);

    await present(ref);
    expect(handlers).toHaveLength(1);
    // A swipe, the backdrop or the form's own save all end in a dismiss.
    await act(async () => ref.current?.dismiss());

    expect(handlers).toHaveLength(0);
    expect(await pressBack()).toBe(false);
  });

  it("closes the sheet on top first (a Select opened from a form)", async () => {
    const form = createRef<BottomSheetModal>();
    const select = createRef<BottomSheetModal>();
    await mount([{ ref: form }, { ref: select }]);

    await present(form);
    await present(select);
    const closeForm = jest.spyOn(form.current!, "dismiss");
    const closeSelect = jest.spyOn(select.current!, "dismiss");

    expect(await pressBack()).toBe(true);
    expect(closeSelect).toHaveBeenCalledTimes(1);
    expect(closeForm).not.toHaveBeenCalled();

    expect(await pressBack()).toBe(true);
    expect(closeForm).toHaveBeenCalledTimes(1);
    expect(handlers).toHaveLength(0);
  });

  it("a locked sheet stays open: Back is spent, no swipe down, the backdrop does nothing", async () => {
    const ref = createRef<BottomSheetModal>();
    const onDismiss = jest.fn();
    const sheet = (locked: boolean) => (
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <Sheet ref={ref} title="Pay" locked={locked} onDismiss={onDismiss}>
          <Text>body</Text>
        </Sheet>
      </SafeAreaProvider>
    );
    const view = await render(sheet(false));
    await present(ref);
    const dismiss = jest.spyOn(ref.current!, "dismiss");
    const backdropPress = () =>
      mockModalProps.backdropComponent?.({}).props.pressBehavior;
    expect(mockModalProps.enablePanDownToClose).toBe(true);
    expect(backdropPress()).toBe("close");

    await view.rerender(sheet(true));
    expect(mockModalProps.enablePanDownToClose).toBe(false);
    expect(backdropPress()).toBe("none");
    // Spent, so the screen behind never sees it, and the sheet stays open.
    expect(await pressBack()).toBe(true);
    expect(dismiss).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();

    // Unlocked: the same handler (not subscribed again) closes it as before.
    await view.rerender(sheet(false));
    expect(handlers).toHaveLength(1);
    expect(mockModalProps.enablePanDownToClose).toBe(true);
    expect(await pressBack()).toBe(true);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("removes the handler when an open sheet unmounts", async () => {
    const ref = createRef<BottomSheetModal>();
    const view = await mount([{ ref }]);

    await present(ref);
    expect(handlers).toHaveLength(1);
    await view.unmount();

    expect(handlers).toHaveLength(0);
  });
});
