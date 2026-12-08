/**
 * T-32 (J1-025, J2-005, D3-004, D3-006): secondary text (#8a8479, 3.3:1), accent text
 * (#b96523, 3.8:1), the "CHƯA TRẢ" label (warning on its tint, 2.4:1) and white on orange
 * (2.7:1) failed WCAG AA. The text tokens now use the values the web ships (muted #6b665d,
 * muted-2 #8a8479, accent-ink #a35a1f, warning text #8e6418); text on the accent and warning
 * tints is ink, and text on the orange fill is ink. Every text token must reach 4.5:1 on
 * the surfaces it is used on, in light and in dark mode.
 */

import { AA_TEXT, contrastRatio, readableTextOn } from "@/theme/contrast";
import { DARK, INK_BLOCK, LIGHT, TAB_BAR } from "@/theme/tokens";
import type { Tokens } from "@/theme/tokens";

function ratio(fg: string, bg: string): number {
  const value = contrastRatio(fg, bg);
  if (value === null) throw new Error(`not a hex colour: ${fg} / ${bg}`);
  return value;
}

describe("contrastRatio (WCAG 2.x)", () => {
  it("matches the reference values", () => {
    expect(ratio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(ratio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // The old muted grey on paper, as axe measured it.
    expect(ratio("#8a8479", "#f5f1ea")).toBeCloseTo(3.3, 2);
    // White on the orange accent, as the judges measured it.
    expect(ratio("#ffffff", "#e8843c")).toBeCloseTo(2.69, 2);
    expect(ratio("#fff", "#000")).toBeCloseTo(21, 5);
  });

  it("returns null for colours it cannot read", () => {
    expect(contrastRatio("rgba(0,0,0,0.5)", "#ffffff")).toBeNull();
  });
});

describe.each([
  ["light", LIGHT],
  ["dark", DARK],
] as [string, Tokens][])("text tokens in %s mode", (_scheme, tokens) => {
  const cases = (
    ["ink", "ink2", "muted", "accentInk", "warningInk"] as const
  ).flatMap((token) =>
    (["paper", "card"] as const).map((surface) => [token, surface] as const),
  );

  it.each(cases)("%s reaches 4.5:1 on %s", (token, surface) => {
    expect(ratio(tokens[token], tokens[surface])).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
  });

  it("muted also reaches 4.5:1 on paper-2 (chips, segmented controls)", () => {
    expect(ratio(tokens.muted, tokens.paper2)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("ink and muted text reach 4.5:1 on the accent and warning tints", () => {
    for (const tint of [tokens.accentTint, tokens.warningTint]) {
      expect(ratio(tokens.ink, tint)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(ratio(tokens.muted, tint)).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });
});

describe("the values the web ships", () => {
  it("are the light text tokens", () => {
    expect(LIGHT.muted).toBe("#6b665d");
    expect(LIGHT.muted2).toBe("#8a8479");
    expect(LIGHT.accentInk).toBe("#a35a1f");
    expect(LIGHT.warningInk).toBe("#8e6418");
  });

  it("explain why text on the light accent and warning tints is ink", () => {
    // The coloured text tokens stay under AA on their own tint.
    expect(ratio(LIGHT.accentInk, LIGHT.accentTint)).toBeLessThan(AA_TEXT);
    expect(ratio(LIGHT.warningInk, LIGHT.warningTint)).toBeLessThan(AA_TEXT);
  });
});

describe("ink block (dark hero in both schemes)", () => {
  it.each([
    ["muted", INK_BLOCK.muted],
    ["negative", INK_BLOCK.negative],
    ["warning", INK_BLOCK.warning],
    ["positive", INK_BLOCK.positive],
    ["text", INK_BLOCK.text],
  ])("%s text reaches 4.5:1 on the block", (_name, color) => {
    expect(ratio(color, INK_BLOCK.bg)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("does not use the light-scheme negative, which is 3.5:1 on the block", () => {
    expect(ratio(LIGHT.negative, INK_BLOCK.bg)).toBeLessThan(AA_TEXT);
    expect(INK_BLOCK.negative).toBe(DARK.negative);
  });
});

describe("readableTextOn (labels on a coloured fill)", () => {
  it("puts ink on the orange accent in both schemes", () => {
    expect(readableTextOn(LIGHT.accent)).toBe("#1a1a1a");
    expect(readableTextOn(DARK.accent)).toBe("#1a1a1a");
    expect(ratio("#1a1a1a", LIGHT.accent)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ratio("#1a1a1a", DARK.accent)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("keeps white where white reaches AA (ink-2, a violet role colour)", () => {
    expect(readableTextOn(LIGHT.ink2)).toBe("#ffffff");
    expect(readableTextOn("#7c3aed")).toBe("#ffffff");
  });

  it("keeps white for a fill it cannot read", () => {
    expect(readableTextOn("tomato")).toBe("#ffffff");
  });

  it("picks the higher contrast where neither reaches AA (S-8)", () => {
    // Mid grey: white 4.29:1, ink 4.05:1. Ink used to win only because white missed 4.5.
    expect(ratio("#ffffff", "#7a7a7a")).toBeGreaterThan(
      ratio("#1a1a1a", "#7a7a7a"),
    );
    expect(readableTextOn("#7a7a7a")).toBe("#ffffff");
    // The other way round: a violet role colour, white 3.96:1, ink 4.40:1.
    expect(readableTextOn("#a855f7")).toBe("#1a1a1a");
  });
});

describe("floating tab bar (L0-13)", () => {
  it("reads at least AA in dark mode: marks on the bar, the label on the active tab", () => {
    const dark = TAB_BAR.dark;
    expect(dark).toEqual({
      bar: "#26301f",
      mark: "#f1ece3",
      activePill: "#f1ece3",
      activeMark: "#26301f",
    });
    // The four inactive icons on the bar, and the active icon and label on its pill.
    expect(ratio(dark.mark, dark.bar)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ratio(dark.activeMark, dark.activePill)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
    expect(ratio(dark.mark, dark.bar)).toBeCloseTo(11.7, 1);
    expect(ratio(dark.activeMark, dark.activePill)).toBeCloseTo(11.7, 1);
  });

  it("no longer puts the sage label on the white tab in dark mode (2.43:1)", () => {
    expect(ratio(DARK.positive, "#ffffff")).toBeCloseTo(2.43, 2);
    expect(TAB_BAR.dark.activeMark).not.toBe(DARK.positive);
    expect(TAB_BAR.dark.activePill).not.toBe("#ffffff");
  });

  it("leaves light mode as it was", () => {
    expect(TAB_BAR.light).toEqual({
      bar: "#5a7a4a",
      mark: "rgba(255,255,255,0.78)",
      activePill: "#ffffff",
      activeMark: "#5a7a4a",
    });
  });
});
