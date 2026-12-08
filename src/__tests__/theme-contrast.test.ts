/**
 * T-32 (J1-025, J2-005, D3-004, D3-006) and S3-MOB-2 (design spec §1.1): every text token
 * reaches 4.5:1 on the surfaces it is used on, in light and in dark mode. Sprint 3 takes the v2
 * mockups' values (muted #625d54, accent-ink #97501a, warning text #875c10) and adds text tokens
 * for green and red (`positiveInk`, `negativeInk`), so coloured text reads AA on its own tint;
 * the fills (`positive`, `warning`, `negative`, `accent`) are never text. Text on orange is ink.
 */

import { AA_TEXT, contrastRatio, readableTextOn } from "@/theme/contrast";
import { DARK, HERO, INK_BLOCK, LIGHT, TAB_BAR } from "@/theme/tokens";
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
    [
      "ink",
      "ink2",
      "muted",
      "accentInk",
      "warningInk",
      "positiveInk",
      "negativeInk",
    ] as const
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

describe("the values of design spec §1.1 (S3-MOB-2)", () => {
  it("are the light text tokens", () => {
    expect(LIGHT.muted).toBe("#625d54");
    expect(LIGHT.muted2).toBe("#8a8479");
    expect(LIGHT.accentInk).toBe("#97501a");
    expect(LIGHT.warningInk).toBe("#875c10");
    expect(LIGHT.positiveInk).toBe("#3f6131");
    expect(LIGHT.negativeInk).toBe("#9e3f2a");
  });

  it("are the new dark surfaces", () => {
    expect(DARK.paper).toBe("#121110");
    expect(DARK.card).toBe("#1d1a17");
    expect(DARK.paper2).toBe("#29251f");
    expect(DARK.line).toBe("#3b352d");
    expect(DARK.muted).toBe("#a8a094");
  });

  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as [string, Tokens][])(
    "%s: coloured text reaches AA on its own tint",
    (_scheme, tokens) => {
      expect(ratio(tokens.accentInk, tokens.accentTint)).toBeGreaterThanOrEqual(
        AA_TEXT,
      );
      expect(
        ratio(tokens.warningInk, tokens.warningTint),
      ).toBeGreaterThanOrEqual(AA_TEXT);
      expect(
        ratio(tokens.positiveInk, tokens.positiveTint),
      ).toBeGreaterThanOrEqual(AA_TEXT);
      expect(
        ratio(tokens.negativeInk, tokens.negativeTint),
      ).toBeGreaterThanOrEqual(AA_TEXT);
    },
  );

  it("keeps the fills off text: positive passes only on white, not on paper or its tint", () => {
    expect(ratio(LIGHT.positive, LIGHT.paper)).toBeLessThan(AA_TEXT);
    expect(ratio(LIGHT.positive, LIGHT.positiveTint)).toBeLessThan(AA_TEXT);
  });

  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as [string, Tokens][])(
    "%s: a control edge (lineStrong) reaches 3:1 on card and paper; the label on orange is ink",
    (_scheme, tokens) => {
      expect(ratio(tokens.lineStrong, tokens.card)).toBeGreaterThanOrEqual(3);
      expect(ratio(tokens.lineStrong, tokens.paper)).toBeGreaterThanOrEqual(3);
      expect(tokens.onAccent).toBe("#1a1a1a");
      expect(ratio(tokens.onAccent, tokens.accent)).toBeGreaterThanOrEqual(
        AA_TEXT,
      );
    },
  );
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

  it.each(["light", "dark"] as const)(
    "the %s hero reads AA: secondary text #b5ada0 on the hero and on its tiles",
    (scheme) => {
      const hero = HERO[scheme];
      expect(hero.muted).toBe("#b5ada0");
      expect(ratio(hero.muted, hero.bg)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(ratio(hero.muted, hero.tile)).toBeGreaterThanOrEqual(AA_TEXT);
      expect(ratio(hero.text, hero.bg)).toBeGreaterThanOrEqual(AA_TEXT);
    },
  );

  it("takes the light hero values in both schemes until its screens read the hook", () => {
    expect(INK_BLOCK.bg).toBe(HERO.light.bg);
    expect(INK_BLOCK.muted).toBe(HERO.light.muted);
    expect(INK_BLOCK.line).toBe(HERO.light.line);
    expect(HERO.dark.bg).toBe("#29251f");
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

describe("floating tab bar (design spec §1.2, C5 = A)", () => {
  it("light: white marks on the sage bar, a deep green mark on the white active pill", () => {
    const light = TAB_BAR.light;
    expect(light.bar).toBe("#5a7a4a");
    expect(light.mark).toBe("#ffffff");
    expect(light.activePill).toBe("#ffffff");
    expect(light.activeMark).toBe("#2f4a22");
    expect(ratio(light.mark, light.bar)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ratio(light.mark, light.bar)).toBeCloseTo(4.86, 2);
    expect(ratio(light.activeMark, light.activePill)).toBeCloseTo(9.89, 2);
    // The 78 % white of before read 3.68:1: a 12 sp label needs 4.5:1.
    expect(light.mark).not.toContain("rgba");
  });

  it("dark: its own green, light marks, and an edge that shows on the page", () => {
    const dark = TAB_BAR.dark;
    expect(dark.bar).toBe("#2f3d27");
    expect(dark.mark).toBe("#dfe9d6");
    expect(dark.activePill).toBe("#dfe9d6");
    expect(dark.activeMark).toBe("#1f2e17");
    expect(ratio(dark.mark, dark.bar)).toBeCloseTo(9.22, 2);
    expect(ratio(dark.activeMark, dark.activePill)).toBeCloseTo(11.47, 2);
    expect(ratio(dark.edge, DARK.paper)).toBeGreaterThanOrEqual(3);
  });

  it("is no longer the dark approved tint, so a pill never reads as part of the bar", () => {
    expect(TAB_BAR.dark.bar).not.toBe(DARK.positiveTint);
    expect(TAB_BAR.light.activeMark).not.toBe(LIGHT.positive);
  });
});
