/**
 * T-45 (D2-013, D2-025): with the keyboard open on "Chi phí mới", the sage tab bar stayed
 * mounted under it and tinted it, every return key was the generic "⏎" and moved nowhere, and
 * the long form had no keyboard insets. The pill now hides while the keyboard is up (its space is
 * kept), the shared Input names its return key ("next" when a field follows, "done" otherwise),
 * the expense form walks its text fields in order, and its scroll view makes room for the
 * keyboard on iOS.
 */

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState, Keyboard, StyleSheet, TextInput } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import { FloatingTabBar } from "@/components/shell/floating-tab-bar";
import { Input, Textarea, useFocusChain } from "@/components/ui/input";
import { InvoiceForm } from "@/features/invoices/invoice-form";
import {
  SAFE_AREA_METRICS,
  renderWithProviders,
  tabBarProps,
} from "./helpers/release-qa-fixtures";

jest.mock("expo-router", () => ({
  usePathname: () => "/",
}));
jest.mock("@/features/labor/use-worker-mode", () => ({
  useWorkerMode: () => ({ workerMode: false, pending: false }),
}));
jest.mock("@/components/shell/shell-context", () => ({
  useShell: () => ({
    sheet: null,
    openSheet: jest.fn(),
    toggleSheet: jest.fn(),
    closeSheet: jest.fn(),
    tabBarHeight: 72,
    setTabBarHeight: jest.fn(),
  }),
}));
jest.mock("@react-native-community/datetimepicker", () => "DateTimePicker");
jest.mock("@/features/projects/use-project-can", () => ({
  useProjectCan: () => true,
}));
jest.mock("@/features/invoices/invoices-api", () => ({
  useInvoices: () => ({ data: { invoices: [] } }),
  usePaymentMethods: () => ({ data: [] }),
  useWorkers: () => ({ data: [] }),
}));

type KeyboardListener = Parameters<typeof Keyboard.addListener>[1];
type KeyboardEvent = Parameters<KeyboardListener>[0];

/** Keyboard listeners the components registered, by event name. */
let listeners: Record<string, KeyboardListener[]> = {};
let keyboardUp = false;
/** App-state listeners ("change"): the tab bar asks the keyboard again when the app is back. */
let appStateListeners: ((status: string) => void)[] = [];

beforeEach(() => {
  listeners = {};
  keyboardUp = false;
  appStateListeners = [];
  jest.spyOn(Keyboard, "addListener").mockImplementation((event, listener) => {
    (listeners[event] ??= []).push(listener);
    return { remove: jest.fn() } as unknown as ReturnType<
      typeof Keyboard.addListener
    >;
  });
  jest.spyOn(Keyboard, "isVisible").mockImplementation(() => keyboardUp);
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_event, listener) => {
      appStateListeners.push(listener as (status: string) => void);
      return { remove: jest.fn() } as unknown as ReturnType<
        typeof AppState.addEventListener
      >;
    });
});
afterEach(() => jest.restoreAllMocks());

/** A 336 pt keyboard at the bottom of an iPhone 13. */
const KEYBOARD = {
  duration: 250,
  easing: "keyboard",
  startCoordinates: { screenX: 0, screenY: 844, width: 390, height: 336 },
  endCoordinates: { screenX: 0, screenY: 508, width: 390, height: 336 },
} as unknown as KeyboardEvent;

async function emit(event: string) {
  await act(async () => {
    for (const listener of listeners[event] ?? []) listener(KEYBOARD);
  });
}

async function appBecomes(status: "active" | "background" | "inactive") {
  await act(async () => {
    for (const listener of appStateListeners) listener(status);
  });
}

async function renderTabBar() {
  await render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <FloatingTabBar {...tabBarProps()} />
    </SafeAreaProvider>,
  );
}

/** Hidden elements are left out of queries by default; reach them on purpose. */
const ANY = { includeHiddenElements: true };

function expectPillHidden(hidden: boolean) {
  const pill = screen.getByTestId("floating-tab-bar-pill", ANY);
  expect(StyleSheet.flatten(pill.props.style).opacity).toBe(hidden ? 0 : 1);
  expect(pill.props.pointerEvents).toBe(hidden ? "none" : "auto");
  expect(pill.props.accessibilityElementsHidden).toBe(hidden);
  expect(pill.props.importantForAccessibility).toBe(
    hidden ? "no-hide-descendants" : "auto",
  );
  for (const tab of ["index", "expenses", "labor", "planning", "menu"]) {
    const item = screen.getByTestId(`tab-${tab}`, ANY);
    if (hidden) expect(item).not.toBeVisible();
    else expect(item).toBeVisible();
    // A screen reader does not reach a tab it cannot see.
    expect(screen.queryByTestId(`tab-${tab}`) === null).toBe(hidden);
  }
}

describe("floating tab bar and the keyboard", () => {
  it("hides the pill on keyboardDidShow and brings it back on keyboardDidHide", async () => {
    await renderTabBar();
    expectPillHidden(false);

    await emit("keyboardDidShow");
    expectPillHidden(true);
    // The bar keeps its place: the screen above does not grow under the keyboard.
    expect(screen.getByTestId("floating-tab-bar")).toBeTruthy();

    await emit("keyboardDidHide");
    expectPillHidden(false);
  });

  it("hides it as soon as iOS announces the keyboard", async () => {
    await renderTabBar();
    await emit("keyboardWillShow");
    expectPillHidden(true);
    await emit("keyboardWillHide");
    expectPillHidden(false);
  });

  it("starts hidden when it mounts with the keyboard already up", async () => {
    keyboardUp = true;
    await renderTabBar();
    expectPillHidden(true);
  });

  it("asks the keyboard again when the app is active, so a missed hide event cannot keep the bar hidden", async () => {
    await renderTabBar();
    await emit("keyboardDidShow");
    expectPillHidden(true);

    // The app went to the background with the keyboard up; the keyboard left, its hide event never came.
    keyboardUp = false;
    await appBecomes("background");
    expectPillHidden(true);
    await appBecomes("active");
    expectPillHidden(false);

    // Back with the keyboard still up: the bar stays hidden.
    await emit("keyboardDidShow");
    keyboardUp = true;
    await appBecomes("active");
    expectPillHidden(true);
  });
});

describe("shared Input return key", () => {
  it("forwards the returnKeyType a screen sets", async () => {
    await render(
      <Input testID="field" label="Search" returnKeyType="search" />,
    );
    expect(screen.getByTestId("field").props.returnKeyType).toBe("search");
  });

  it("reads 'done' on a one-line field and leaves a multiline one alone", async () => {
    await render(
      <>
        <Input testID="one-line" label="Name" />
        <Textarea testID="notes" label="Notes" />
      </>,
    );
    expect(screen.getByTestId("one-line").props.returnKeyType).toBe("done");
    expect(screen.getByTestId("notes").props.returnKeyType).toBeUndefined();
  });

  it("reads 'next', keeps the keyboard up and moves on when a field follows", async () => {
    // The mock's `focus` is one jest.fn on the prototype: its contexts say which field got it.
    const focus = jest.spyOn(TextInput.prototype, "focus");
    focus.mockClear();
    const submitted = jest.fn();
    function Form() {
      const chain = useFocusChain();
      return (
        <>
          <Input
            testID="first"
            label="First"
            ref={chain.field("first")}
            onNext={() => chain.focus("second")}
            onSubmitEditing={submitted}
          />
          <Input testID="second" label="Second" ref={chain.field("second")} />
        </>
      );
    }
    await render(<Form />);
    const first = screen.getByTestId("first");
    expect(first.props.returnKeyType).toBe("next");
    expect(first.props.submitBehavior).toBe("submit");
    expect(screen.getByTestId("second").props.returnKeyType).toBe("done");

    await fireEvent(first, "submitEditing", { nativeEvent: { text: "" } });
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.contexts[0]).toHaveProperty("props.testID", "second");
  });
});

describe("expense form return key order", () => {
  it("walks recipient → address → line → notes, and its scroll view makes room for the keyboard", async () => {
    // The mock's `focus` is one jest.fn on the prototype: its contexts say which field got it.
    const focus = jest.spyOn(TextInput.prototype, "focus");
    focus.mockClear();
    await renderWithProviders(
      <InvoiceForm
        projectId="p1"
        companyId={null}
        initialType="materials_services"
        submitting={false}
        onSubmit={jest.fn()}
      />,
    );
    const order = [
      "invoice-recipient",
      "invoice-recipient-address",
      "invoice-item-0-description",
      "invoice-item-0-quantity",
      "invoice-item-0-price",
      "invoice-item-0-vat",
      "invoice-notes",
    ];
    for (const [step, testID] of order.slice(0, -1).entries()) {
      const field = screen.getByTestId(testID);
      expect(field.props.returnKeyType).toBe("next");
      await fireEvent(field, "submitEditing", { nativeEvent: { text: "" } });
      expect(focus.mock.contexts[step]).toHaveProperty(
        "props.testID",
        order[step + 1],
      );
    }
    expect(
      screen.getByTestId("invoice-notes").props.returnKeyType,
    ).toBeUndefined();

    const scroller = screen.getByTestId("invoice-recipient").parent;
    let node = scroller;
    while (node && node.props.automaticallyAdjustKeyboardInsets === undefined)
      node = node.parent;
    expect(node?.props.automaticallyAdjustKeyboardInsets).toBe(true);
    expect(node?.props.keyboardShouldPersistTaps).toBe("handled");
  });
});
