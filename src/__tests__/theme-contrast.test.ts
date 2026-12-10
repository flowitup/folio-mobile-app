/**
 * T-32 (J1-025, J2-005, D3-004, D3-006), S3-MOB-2 (design spec §1.1) and S3-MOB-16 (palette P1
 * "Ô liu tinh chỉnh", design-track `tokens/P1-final.md` §2): every text token reaches 4.5:1 on
 * the surfaces it is used on, in light and in dark mode; coloured text (`positiveInk`,
 * `negativeInk`, ...) reads AA on its own tint; the fills (`positive`, `warning`, `negative`,
 * `accent`) are never text. Text on orange is ink. The values are P1's, token by token.
 */

import { AA_TEXT, contrastRatio, readableTextOn } from "@/theme/contrast";
import { CHART, DARK, HERO, INK_BLOCK, LIGHT, TAB_BAR } from "@/theme/tokens";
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

/**
 * P1-final.md §2, through its column "Web today / app key today": [light, dark] per app key.
 * The four app-only keys at the end are not in P1 and keep their values.
 */
const P1: Record<keyof Tokens, readonly [string, string]> = {
  paper: ["#f5f1ea", "#121110"], // --bg
  card: ["#ffffff", "#1d1a17"], // --surface
  paper2: ["#efe9de", "#29251f"], // --surface2
  line: ["#e3dccd", "#3b352d"],
  lineStrong: ["#867e71", "#8f877b"],
  ink: ["#1a1a1a", "#f1ece3"],
  muted: ["#5a554c", "#aca498"],
  accent: ["#e8843c", "#ee9552"],
  onAccent: ["#1a1a1a", "#1a1a1a"],
  accentInk: ["#924d18", "#f0a066"], // --accent-text
  accentTint: ["#fbe7d4", "#3a2718"],
  positiveInk: ["#016a5d", "#70c1b9"], // --pos-text (dark: gate change D-1)
  positiveTint: ["#ddefe4", "#1c3226"], // --pos-tint
  warningInk: ["#7f560c", "#e3b45c"], // --warn-text
  warningTint: ["#f5e9cf", "#372b14"],
  negativeInk: ["#a8302a", "#f28a7c"], // --danger-text
  negativeTint: ["#f7dcd7", "#3e1f1b"], // --danger-tint
  negative: ["#b83f2f", "#d9705f"], // --danger-fill
  positive: ["#179b89", "#6ad0bd"],
  warning: ["#c98e2b", "#d29a3a"],
  scrim: ["rgba(26,26,26,0.42)", "rgba(0,0,0,0.6)"],
  shadowCard: [
    "0 1px 0 rgba(26,26,26,0.03), 0 10px 28px -18px rgba(26,26,26,0.18)",
    "",
  ],
  line2: ["#d6cdbb", "#3d372f"],
  ink2: ["#2c2a26", "#d9d2c5"],
  muted2: ["#8a8479", "#6b645b"],
  onInk: ["#f5f1ea", "#171513"],
};

describe("palette P1 (P1-final.md §2, S3-MOB-16)", () => {
  it("covers every key of the palette", () => {
    expect(Object.keys(P1).sort()).toEqual(Object.keys(LIGHT).sort());
    expect(Object.keys(DARK).sort()).toEqual(Object.keys(LIGHT).sort());
  });

  it.each(Object.entries(P1))(
    "%s is P1's light and dark value",
    (key, [light, dark]) => {
      expect(LIGHT[key as keyof Tokens]).toBe(light);
      expect(DARK[key as keyof Tokens]).toBe(dark);
    },
  );

  it("the hero, its ink block, the chart series and the tab bar are P1's", () => {
    expect(HERO).toEqual({
      light: {
        bg: "#1a1a1a",
        tile: "#2c2a26",
        track: "#3a3631",
        text: "#f5f1ea",
        muted: "#b9b1a4",
        line: "#45403a",
      },
      dark: {
        bg: "#29251f",
        tile: "#332e27",
        track: "#403a32",
        text: "#f1ece3",
        muted: "#b9b1a4",
        line: "#4a443b",
      },
    });
    expect(INK_BLOCK).toEqual({
      bg: "#1a1a1a",
      text: "#f5f1ea",
      text2: "#d9d2c5",
      muted: "#b9b1a4",
      line: "#45403a",
      tile: "#2c2a26",
      accent: "#ee9552",
      positive: "#6ad0bd",
      positiveTint: "#1c3226",
      warning: "#d29a3a",
      warningTint: "#372b14",
      negative: "#d9705f",
    });
    expect(CHART).toEqual({
      light: { s1: "#dd7630", s2: "#3b6ea5", s3: "#857d71", grid: "#f0ece3" },
      dark: { s1: "#dc7a36", s2: "#5a93d8", s3: "#8a8276", grid: "#2a2621" },
    });
    expect(TAB_BAR).toEqual({
      light: {
        bar: "#3f5e36",
        edge: null,
        mark: "#ffffff",
        activePill: "#ffffff",
        activeMark: "#2a4320",
        shadow: "0 8px 22px -10px rgba(26,26,26,0.40)",
        pressed: "rgba(255,255,255,0.16)",
      },
      dark: {
        bar: "#34482b",
        edge: "#71905f",
        mark: "#e6efdc",
        activePill: "#e6efdc",
        activeMark: "#1f2e17",
        shadow: null,
        pressed: "rgba(230,239,220,0.14)",
      },
    });
  });

  it("gives the ratios P1-final.md measured", () => {
    // Positive text (money in, approved, paid) and danger text on the card.
    expect(ratio(LIGHT.positiveInk, LIGHT.card)).toBeCloseTo(6.52, 2);
    expect(ratio(DARK.positiveInk, DARK.card)).toBeCloseTo(8.26, 2);
    expect(ratio(LIGHT.negativeInk, LIGHT.card)).toBeCloseTo(6.73, 2);
    expect(ratio(DARK.negativeInk, DARK.card)).toBeCloseTo(7.18, 2);
    // On their own tints.
    expect(ratio(LIGHT.positiveInk, LIGHT.positiveTint)).toBeCloseTo(5.45, 2);
    expect(ratio(DARK.positiveInk, DARK.positiveTint)).toBeCloseTo(6.53, 2);
    expect(ratio(LIGHT.negativeInk, LIGHT.negativeTint)).toBeCloseTo(5.18, 2);
    expect(ratio(DARK.negativeInk, DARK.negativeTint)).toBeCloseTo(6.14, 2);
    // Secondary text and the control edge.
    expect(ratio(LIGHT.muted, LIGHT.paper)).toBeCloseTo(6.57, 2);
    expect(ratio(DARK.muted, DARK.paper)).toBeCloseTo(7.65, 2);
    expect(ratio(LIGHT.lineStrong, LIGHT.card)).toBeCloseTo(4.01, 2);
    expect(ratio(DARK.lineStrong, DARK.card)).toBeCloseTo(4.88, 2);
    // The over-budget fill on the hero (3:1 for a fill).
    expect(ratio(LIGHT.negative, HERO.light.bg)).toBeCloseTo(3.14, 2);
    expect(ratio(DARK.negative, HERO.dark.bg)).toBeCloseTo(4.67, 2);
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
    "the %s hero reads AA: secondary text #b9b1a4 on the hero and on its tiles",
    (scheme) => {
      const hero = HERO[scheme];
      expect(hero.muted).toBe("#b9b1a4");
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

describe("floating tab bar (design spec §1.2, C5 = A; P1 values)", () => {
  it("light: white marks on the deeper olive bar, a deep green mark on the white active pill", () => {
    const light = TAB_BAR.light;
    expect(light.bar).toBe("#3f5e36");
    expect(light.mark).toBe("#ffffff");
    expect(light.activePill).toBe("#ffffff");
    expect(light.activeMark).toBe("#2a4320");
    expect(ratio(light.mark, light.bar)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ratio(light.mark, light.bar)).toBeCloseTo(7.33, 2);
    expect(ratio(light.activeMark, light.activePill)).toBeCloseTo(10.93, 2);
    // The bar against the page (P1: 6.51:1).
    expect(ratio(light.bar, LIGHT.paper)).toBeCloseTo(6.51, 2);
    // The 78 % white of before read 3.68:1: a 12 sp label needs 4.5:1.
    expect(light.mark).not.toContain("rgba");
  });

  it("dark: its own green, light marks, and an edge that shows on the page", () => {
    const dark = TAB_BAR.dark;
    expect(dark.bar).toBe("#34482b");
    expect(dark.edge).toBe("#71905f");
    expect(dark.mark).toBe("#e6efdc");
    expect(dark.activePill).toBe("#e6efdc");
    expect(dark.activeMark).toBe("#1f2e17");
    expect(ratio(dark.mark, dark.bar)).toBeCloseTo(8.42, 2);
    expect(ratio(dark.activeMark, dark.activePill)).toBeCloseTo(12.14, 2);
    // P1-final.md §3 rule 4: the fill alone is 1.89:1 on the page, so the 1 px edge carries it.
    expect(ratio(dark.bar, DARK.paper)).toBeCloseTo(1.89, 2);
    expect(ratio(dark.edge, DARK.paper)).toBeCloseTo(5.26, 2);
    expect(ratio(dark.edge, DARK.paper)).toBeGreaterThanOrEqual(3);
  });

  it("is no longer the dark approved tint, so a pill never reads as part of the bar", () => {
    expect(TAB_BAR.dark.bar).not.toBe(DARK.positiveTint);
    expect(TAB_BAR.light.activeMark).not.toBe(LIGHT.positive);
  });
});
