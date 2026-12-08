import { useEffect } from "react";
import { Text } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { ChipRow } from "@/components/ui/chip";
import { FontScaleRelayout } from "@/components/ui/font-scale-relayout";
import { OverviewHero } from "@/features/dashboard/overview-hero";
import {
  LaborDayCard,
  PaymentsPanel,
  WorkersPanel,
  type PaymentRow,
} from "@/features/labor/labor-panels";
import type { BudgetMetrics } from "@/lib/dashboard/overview-metrics";

/**
 * S4-H-4 (J2-040): iOS "Larger Text" at accessibility extra large (React Native's multiplier
 * 2.643) on home, Nhân công and Lương.
 * - A size change while the app is open left every line at the height measured at the old size
 *   (top halves only): the screens mount again when the size changes (FontScaleRelayout).
 * - Home's hero: the figures, the ring and the three quick actions stack from the large-text
 *   threshold; the ring grows with its percentage.
 * - Nhân công's buttons and filter pills keep their old height as a minimum and grow with their
 *   label instead of cutting it.
 * At the default size nothing changes (same classes, same ring).
 */
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}));

let mockSheetOpen = false;
jest.mock("@/components/ui/sheet", () => ({
  ...jest.requireActual("@/components/ui/sheet"),
  useAnySheetOpen: () => mockSheetOpen,
}));

const AX_XL = 2.643;

function classesOf(testID: string): string[] {
  const className = screen.getByTestId(testID).props.className as string;
  return className.split(/\s+/).filter(Boolean);
}

function flatStyle(testID: string): Record<string, unknown> {
  const style = screen.getByTestId(testID).props.style as unknown;
  return Object.assign(
    {},
    ...(Array.isArray(style) ? style.flat(Infinity) : [style]),
  ) as Record<string, unknown>;
}

const BUDGET: BudgetMetrics = {
  hasDenominator: true,
  usesBudget: true,
  denominator: 42650,
  left: 26665,
  pct: 37.5,
} as unknown as BudgetMetrics;

async function renderHero() {
  await render(
    <OverviewHero
      budget={BUDGET}
      spentTotal={15985}
      spentByCredits={15985}
      spentPersonal={0}
      bankRemaining={null}
      onOpenClientPayments={() => {}}
      onAddInvoice={() => {}}
      onAddRelease={() => {}}
      onPayLabor={() => {}}
    />,
  );
}

afterEach(() => {
  mockFontScale = 1;
  mockSheetOpen = false;
});

describe("FontScaleRelayout (a size change while the app is open)", () => {
  function Probe({ onMount }: { onMount: () => void }) {
    useEffect(() => {
      onMount();
    }, [onMount]);
    return <Text testID="probe">probe</Text>;
  }

  it("mounts its screen again when the text size changes, and only then", async () => {
    const onMount = jest.fn();
    // A new element each time, as when the window dimensions' listener renders the screen again.
    const tree = () => (
      <FontScaleRelayout>
        <Probe onMount={onMount} />
      </FontScaleRelayout>
    );
    const view = await render(tree());
    expect(onMount).toHaveBeenCalledTimes(1);

    // Same size: a re-render keeps every view (nothing measured again, nothing lost).
    await view.rerender(tree());
    expect(onMount).toHaveBeenCalledTimes(1);

    // The user sets Larger Text and comes back: every text is new, measured at the new size.
    mockFontScale = AX_XL;
    await view.rerender(tree());
    expect(onMount).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("probe")).toBeTruthy();

    // And back to the default size.
    mockFontScale = 1;
    await view.rerender(tree());
    expect(onMount).toHaveBeenCalledTimes(3);
  });

  it("keeps an open sheet (and what was typed in it) until the last sheet closes (TL should-fix 1)", async () => {
    const onMount = jest.fn();
    const tree = () => (
      <FontScaleRelayout>
        <Probe onMount={onMount} />
      </FontScaleRelayout>
    );
    const view = await render(tree());
    expect(onMount).toHaveBeenCalledTimes(1);

    // Lương's pay sheet is open with an amount typed; the size changes: nothing mounts again.
    mockSheetOpen = true;
    mockFontScale = AX_XL;
    await view.rerender(tree());
    await view.rerender(tree());
    expect(onMount).toHaveBeenCalledTimes(1);

    // The sheet closes: the screen takes the new size, once.
    mockSheetOpen = false;
    await view.rerender(tree());
    expect(onMount).toHaveBeenCalledTimes(2);
    await view.rerender(tree());
    expect(onMount).toHaveBeenCalledTimes(2);
  });
});

describe("home hero at large text", () => {
  it("at the default size keeps the row, the 104 ring and three actions side by side", async () => {
    await renderHero();
    expect(classesOf("overview-hero-row")).toContain("flex-row");
    expect(classesOf("overview-hero-actions")).toContain("flex-row");
    for (const id of [
      "overview-add-invoice",
      "overview-add-release",
      "overview-pay-labor",
    ])
      expect(classesOf(id)).toContain("flex-1");
    expect(flatStyle("overview-ring").width).toBe(104);
  });

  it("at accessibility extra large stacks the figures, the ring and the actions", async () => {
    mockFontScale = AX_XL;
    await renderHero();
    expect(classesOf("overview-hero-row")).not.toContain("flex-row");
    expect(classesOf("overview-hero-actions")).not.toContain("flex-row");
    for (const id of [
      "overview-add-invoice",
      "overview-add-release",
      "overview-pay-labor",
    ])
      // Each action has the hero's width (no third of it), its label whole.
      expect(classesOf(id)).not.toContain("flex-1");
    // The ring grows with the percentage it holds, up to 200.
    expect(flatStyle("overview-ring").width).toBe(200);
    // Same words, same figure.
    expect(screen.getByTestId("overview-ring-pct")).toBeTruthy();
    expect(screen.getByTestId("overview-remaining")).toBeTruthy();
  });

  it("at Android 150 % the ring is 156", async () => {
    mockFontScale = 1.5;
    await renderHero();
    expect(flatStyle("overview-ring").width).toBe(156);
  });
});

describe("Nhân công: no fixed height under a label", () => {
  const FIXED = /^(h-\d+|h-\[\d+px\])$/;

  it("the day card's log button, the add-worker button and the record button keep a minimum, never a fixed height", async () => {
    await render(
      <>
        <LaborDayCard
          title="Thứ hai 7/12"
          subtitle=""
          entries={[]}
          colorOf={() => "#000"}
          roleOf={() => null}
          onEntry={() => {}}
          onLog={() => {}}
          onDetails={() => {}}
        />
        <WorkersPanel
          workers={[]}
          daysOf={() => 0}
          onWorker={() => {}}
          onAdd={() => {}}
        />
        <PaymentsPanel
          rows={[
            {
              worker: { id: "w1", name: "Lucas Dubois", is_active: true },
              color: "#000",
              owed: 700,
              paid: 0,
            } as unknown as PaymentRow,
          ]}
          onRow={() => {}}
          onRecord={() => {}}
          canRecord
        />
      </>,
    );
    for (const [id, min] of [
      ["day-log", "min-h-11"],
      ["worker-add", "min-h-[46px]"],
      ["payment-record-all", "min-h-12"],
    ] as const) {
      const classes = classesOf(id);
      expect(classes).toContain(min);
      expect(classes.filter((c) => FIXED.test(c))).toEqual([]);
    }
  });

  it("a filter pill is at least 34 high and grows with its label", async () => {
    await render(
      <ChipRow
        testID="chips"
        options={[
          { value: "all", label: "Tất cả" },
          { value: "2026", label: "2026" },
        ]}
        value="all"
        onChange={() => {}}
      />,
    );
    const classes = classesOf("chips-all-pill");
    expect(classes).toContain("min-h-[34px]");
    expect(classes.filter((c) => FIXED.test(c))).toEqual([]);
  });
});
