import { fireEvent, render, screen } from "@testing-library/react-native";
import { ScrollView, StyleSheet } from "react-native";

import { Segmented } from "@/components/ui/chip";
import { WholeWords, wordUnits } from "@/features/labor/kpi-row";
import { LaborOverview } from "@/features/labor/labor-overview";
import i18n, { DEFAULT_LOCALE } from "@/i18n";
import {
  LABOR_MONTHLY,
  WORKERS,
  ok,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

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

  it("wraps the segments onto a second line inside the track once their whole widths do not fit (wave 9)", async () => {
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
      // 360 dp at 150 %: 86 + 107 + 100 + 104 + 4 × 8 + 6 = 435 > 328. Android round 4 saw
      // "Thanh toán" cut at the edge (411 dp) or hidden past it (360 dp) while the row scrolled.
      await measure(328, [86, 107, 100, 104]);
      const content = flat({
        props: {
          style:
            screen.getByTestId("labor-tab-scroll").props.contentContainerStyle,
        },
      });
      expect(content).toMatchObject({ flexWrap: "wrap", width: 328 });
      for (const tab of TABS) {
        expect(screen.getByText(tab.label).props.numberOfLines).toBe(1);
        expect(
          flat(screen.getByTestId(`labor-tab-${tab.value}`)),
        ).toMatchObject({ minWidth: 0, flexGrow: 1 });
      }
      // Wrapped, every segment is in the track: selecting the last one scrolls nothing.
      const at = [
        { x: 3, y: 3 },
        { x: 97, y: 3 },
        { x: 212, y: 3 },
        { x: 3, y: 51 },
      ];
      for (const [index, tab] of TABS.entries())
        await fireEvent(
          screen.getByTestId(`labor-tab-${tab.value}`),
          "layout",
          { nativeEvent: { layout: { ...at[index], width: 112, height: 48 } } },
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
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("stays on one line, nothing wrapped, while the whole widths fit the track (360 dp, font 100 %)", async () => {
    await renderTabs();
    // 360 dp at 100 %: 57 + 71 + 67 + 70 + 4 × 8 + 6 = 303 ≤ 328.
    await measure(328, [57, 71, 67, 70]);
    const content = flat({
      props: {
        style:
          screen.getByTestId("labor-tab-scroll").props.contentContainerStyle,
      },
    });
    expect(content.flexWrap).toBeUndefined();
    expect(content.width).toBeUndefined();
  });
});

describe("KPI labels never break inside a word (J2-033)", () => {
  it("splits a label into words, and a word after its hyphen", () => {
    expect(wordUnits("Jours-ouvriers")).toEqual([
      { text: "Jours-", space: false },
      { text: "ouvriers", space: false },
    ]);
    expect(wordUnits("Sur site aujourd'hui").map((u) => u.text)).toEqual([
      "Sur",
      "site",
      "aujourd'hui",
    ]);
    expect(wordUnits("Sur site aujourd'hui").map((u) => u.space)).toEqual([
      true,
      true,
      false,
    ]);
    expect(wordUnits("Main-d'œuvre totale")).toEqual([
      { text: "Main-", space: false },
      { text: "d'œuvre", space: true },
      { text: "totale", space: false },
    ]);
    expect(wordUnits("  Ngày   công ")).toEqual([
      { text: "Ngày", space: true },
      { text: "công", space: false },
    ]);
  });

  it("draws each unit on one line, shrinking a little rather than cutting, and is read once", async () => {
    await render(
      <WholeWords
        testID="label"
        label="Jours-ouvriers"
        className="uppercase"
      />,
    );
    const label = screen.getByTestId("label");
    expect(label.props.accessible).toBe(true);
    expect(label.props.accessibilityLabel).toBe("Jours-ouvriers");
    const units = ["Jours-", "ouvriers"].map((text) => screen.getByText(text));
    for (const unit of units) {
      expect(unit.props.numberOfLines).toBe(1);
      expect(unit.props.adjustsFontSizeToFit).toBe(true);
      expect(unit.props.minimumFontScale).toBeGreaterThanOrEqual(0.7);
    }
    expect(screen.queryByText("Jours-ouvriers")).toBeNull();
  });

  describe("on the French Résumé", () => {
    beforeAll(async () => {
      await i18n.changeLanguage("fr");
    });
    afterAll(async () => {
      await i18n.changeLanguage(DEFAULT_LOCALE);
    });

    it("draws « Jours-ouvriers » as « Jours- » and « ouvriers », never « Jours-ouvrier / s »", async () => {
      mockGet.mockReset();
      mockGet.mockImplementation(async (path: string) =>
        path === "/api/v1/projects/{project_id}/labor-monthly-summary"
          ? ok(LABOR_MONTHLY)
          : ok({ rows: [] }),
      );
      await renderWithProviders(
        <LaborOverview
          projectId="p1"
          workers={WORKERS}
          payments={undefined}
          colorOf={() => "#000"}
          roleOf={() => null}
        />,
      );
      const label = await screen.findByTestId("labor-overview-days-label");
      expect(label.props.accessibilityLabel).toBe("Jours-ouvriers");
      expect(screen.getByText("Jours-")).toBeTruthy();
      expect(screen.getByText("ouvriers")).toBeTruthy();
      expect(screen.queryByText("Jours-ouvriers")).toBeNull();
    });
  });
});
