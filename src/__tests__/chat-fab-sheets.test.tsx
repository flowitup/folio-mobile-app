import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { act, render, screen } from "@testing-library/react-native";
import { createRef } from "react";
import type { RefObject } from "react";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import { ChatFab } from "@/components/shell/chat-fab";
import { Sheet } from "@/components/ui/sheet";
import { SAFE_AREA_METRICS } from "./helpers/release-qa-fixtures";

/**
 * L0-01 d: while a bottom sheet is open, the chat button is not drawn, takes no touch and is
 * not announced. Sheets are presented in a portal above the screen, so the button used to stay
 * mounted under (or, without a backdrop, beside) a form sheet.
 */

// The shared bottom-sheet mock never reports opening or closing. This stand-in does it the way
// gorhom does: `onAnimate` as the slide-in starts, `onChange` once it settles, then
// `onChange(-1)` and `onDismiss` once it has closed.
type MockModalProps = {
  children?: unknown;
  onAnimate?: (from: number, to: number) => void;
  onChange?: (index: number) => void;
  onDismiss?: () => void;
};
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
      return this.props.children as never;
    }
  }
  return {
    BottomSheetModal: MockBottomSheetModal,
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ({ children }: { children: unknown }) => children,
  };
});

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => "/expenses",
}));

jest.mock("@/components/shell/shell-context", () => ({
  useShell: () => ({ sheet: null, tabBarHeight: 72 }),
}));

jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({ projectId: "p1" }),
}));

jest.mock("@/features/chat/chat-api", () => ({
  useChatEnabled: () => true,
  useChatChannels: () => ({ data: [] }),
}));

type Modal = RefObject<BottomSheetModal | null>;

function tree(sheets: Modal[]) {
  return (
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      {sheets.map((ref, index) => (
        <Sheet key={index} ref={ref}>
          <Text>Form {index}</Text>
        </Sheet>
      ))}
      <ChatFab />
    </SafeAreaProvider>
  );
}

/** Neither drawn nor in the tree a screen reader walks: not even a hidden copy. */
function expectBubble(shown: boolean) {
  const bubble = screen.queryByTestId("chat-fab", {
    includeHiddenElements: true,
  });
  if (shown) expect(bubble).not.toBeNull();
  else expect(bubble).toBeNull();
}

describe("chat button and bottom sheets (L0-01 d)", () => {
  it("steps aside while a sheet is open and comes back once it has closed", async () => {
    const sheet: Modal = createRef();
    await render(tree([sheet]));
    expectBubble(true);

    await act(async () => sheet.current?.present());
    expectBubble(false);

    await act(async () => sheet.current?.dismiss());
    expectBubble(true);
  });

  it("stays away until the last of two stacked sheets has closed", async () => {
    const form: Modal = createRef();
    const select: Modal = createRef();
    await render(tree([form, select]));

    await act(async () => form.current?.present());
    await act(async () => select.current?.present());
    expectBubble(false);

    await act(async () => select.current?.dismiss());
    expectBubble(false);

    await act(async () => form.current?.dismiss());
    expectBubble(true);
  });

  it("comes back when a screen unmounts with its sheet still open", async () => {
    const sheet: Modal = createRef();
    const view = await render(tree([sheet]));
    await act(async () => sheet.current?.present());
    expectBubble(false);

    await view.rerender(tree([]));
    expectBubble(true);
  });
});
