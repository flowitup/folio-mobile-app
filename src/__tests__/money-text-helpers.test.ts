import { splitDigitGroups } from "@/components/ui/ink-sheet-screen";
import { monoMoneyParts } from "@/components/ui/mono-money";
import { businessToday, capitalizeFirst } from "@/lib/format/date";

describe("capitalizeFirst", () => {
  it("upper-cases the first letter only (vi months stay 'Tháng 9 năm 2026')", () => {
    expect(capitalizeFirst("tháng 9 năm 2026")).toBe("Tháng 9 năm 2026");
    expect(capitalizeFirst("septembre 2026")).toBe("Septembre 2026");
    expect(capitalizeFirst("")).toBe("");
  });
});

describe("splitDigitGroups", () => {
  it("isolates the spaces between digit groups so they can be drawn narrow", () => {
    // fr-FR groups with U+202F and puts U+00A0 before the euro sign.
    const parts = splitDigitGroups("11 420 €");
    expect(parts).toEqual([
      { text: "11", gap: false },
      { text: " ", gap: true },
      { text: "420 €", gap: false },
    ]);
    expect(parts.map((part) => part.text).join("")).toBe("11 420 €");
  });

  it("leaves a figure without grouping whole", () => {
    expect(splitDigitGroups("€420")).toEqual([{ text: "€420", gap: false }]);
  });
});

describe("monoMoneyParts", () => {
  const narrow = (text: string) =>
    monoMoneyParts(text)
      .filter((part) => part.narrow)
      .map((part) => part.text);

  it("marks the space before the unit, which the mono face draws a digit wide", () => {
    // iOS and the web build: U+202F between groups, U+00A0 before "€".
    const text = "94\u202f724,30\u00a0€";
    expect(monoMoneyParts(text)).toEqual([
      { text: "94", narrow: false },
      { text: "\u202f", narrow: false },
      { text: "724,30", narrow: false },
      { text: "\u00a0", narrow: true },
      { text: "€", narrow: false },
    ]);
    expect(
      monoMoneyParts(text)
        .map((part) => part.text)
        .join(""),
    ).toBe(text);
  });

  it("marks Android's group space too: there it is U+00A0, a mono digit wide", () => {
    expect(narrow("1\u00a0584,60\u00a0€")).toEqual(["\u00a0", "\u00a0"]);
    expect(narrow("\u22123\u00a0684,60\u00a0€")).toEqual(["\u00a0", "\u00a0"]);
  });

  it("leaves a figure with no space, and the em dash, whole", () => {
    expect(monoMoneyParts("9,60")).toEqual([{ text: "9,60", narrow: false }]);
    expect(monoMoneyParts("\u2014")).toEqual([
      { text: "\u2014", narrow: false },
    ]);
  });
});

describe("businessToday", () => {
  it("is the Paris calendar day, not the device's", () => {
    jest.useFakeTimers();
    // 31 Oct 19:30 in Paris is already 1 Nov 01:30 in Hanoi.
    jest.setSystemTime(new Date("2026-10-31T18:30:00Z"));
    try {
      expect(businessToday()).toBe("2026-10-31");
    } finally {
      jest.useRealTimers();
    }
  });
});
