import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { ScrollView, StyleSheet } from "react-native";

import { Segmented } from "@/components/ui/chip";

/**
 * J2-032 (Android, font 150 %): the labor tabs collided and were cut ("Tổng hợpChấm", "Nhân",
 * "Thanh"). J2-033 (French): "JOURS-OUVRIER S" broke inside the word. Labels now stay whole:
 * a segment label never wraps, the segments share the track equally only while every label
 * fits, else each keeps its label's width and the row scrolls; a KPI label wraps only between
 * words or after a hyphen.
 */
const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));
jest.mock("@/lib/query/use-refetch-on-focus", () => ({
  useRefetchOnFocus: () => undefined,
}));

const flat = (node: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<
    string,
    unknown
  >;

const TABS = [
  { value: "overview", label: "Tổng hợp" },
  { value: "calendar", label: "Chấm công" },
  { value: "workers", label: "Nhân công" },
  { value: "payments", label: "Thanh toán" },
] as const;
type Tab = (typeof TABS)[number]["value"];

async function renderTabs(value: Tab = "overview") {
  const onChange = jest.fn();
  await render(
    <Segmented<Tab>
      testID="labor-tab"
      value={value}
      onChange={onChange}
      options={[...TABS]}
    />,
  );
  return onChange;
}

const layout = (width: number) => ({
  nativeEvent: { layout: { width, height: 20, x: 0, y: 0 } },
});

async function measure(trackWidth: number, labelWidths: number[]) {
  await fireEvent(
    screen.getByTestId("labor-tab"),
    "layout",
    layout(trackWidth),
  );
  for (const [index, tab] of TABS.entries())
    await fireEvent(
      screen.getByText(tab.label),
      "layout",
      layout(labelWidths[index]),
    );
}

describe("Segmented at large font sizes (J2-032)", () => {
  it("keeps every label on one line, in a row that can scroll sideways", async () => {
    await renderTabs();
    for (const tab of TABS)
      expect(screen.getByText(tab.label).props.numberOfLines).toBe(1);
    expect(screen.getByTestId("labor-tab-scroll").props.horizontal).toBe(true);
    expect(
      screen.getByTestId("labor-tab-scroll").props.keyboardShouldPersistTaps,
    ).toBe("handled");
  });

  it("shares the track equally while every label fits its share (iPhone 13, font 100 %)", async () => {
    await renderTabs();
    // 358 pt track: (358 − 2 × 3) / 4 = 88 per segment; labels of 57 to 71 pt + 2 × 4 fit.
    await measure(358, [57, 71, 67, 70]);
    for (const tab of TABS)
      expect(flat(screen.getByTestId(`labor-tab-${tab.value}`))).toMatchObject({
        minWidth: 88,
        flexGrow: 1,
      });
  });

  it("lets each segment keep its label's whole width once one label no longer fits (font 150 %)", async () => {
    const onChange = await renderTabs();
    // 360 dp phone at 150 %: "Chấm công" needs 107 pt, more than its 80 pt share.
    await measure(328, [86, 107, 100, 104]);
    for (const tab of TABS) {
      const segment = screen.getByTestId(`labor-tab-${tab.value}`);
      expect(flat(segment).minWidth).toBe(0);
      expect(flat(segment).flexGrow).toBe(1);
      expect(screen.getByText(tab.label).props.numberOfLines).toBe(1);
    }
    await fireEvent.press(screen.getByTestId("labor-tab-payments"));
    expect(onChange).toHaveBeenCalledWith("payments");
  });

  it("brings the selected segment into view when it sits past the track's edge", async () => {
    const scrollTo = jest.fn();
    const spy = jest
      .spyOn(
        ScrollView.prototype as unknown as { scrollTo: () => void },
        "scrollTo",
      )
      .mockImplementation(scrollTo);
    try {
      const { rerender } = await render(
        <Segmented<Tab>
          testID="labor-tab"
          value="overview"
          onChange={jest.fn()}
          options={[...TABS]}
        />,
      );
      await measure(328, [86, 107, 100, 104]);
      const at = [3, 97, 212, 320];
      for (const [index, tab] of TABS.entries())
        await fireEvent(
          screen.getByTestId(`labor-tab-${tab.value}`),
          "layout",
          {
            nativeEvent: {
              layout: { x: at[index], width: 112, height: 48, y: 3 },
            },
          },
        );
      scrollTo.mockClear();
      await rerender(
        <Segmented<Tab>
          testID="labor-tab"
          value="payments"
          onChange={jest.fn()}
          options={[...TABS]}
        />,
      );
      await waitFor(() => expect(scrollTo).toHaveBeenCalled());
      // The last segment ends at 320 + 112 + 3 = 435: scrolled by 435 − 328 = 107.
      expect(scrollTo).toHaveBeenLastCalledWith({ x: 107, animated: true });
    } finally {
      spy.mockRestore();
    }
  });
});
