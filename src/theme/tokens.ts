// NativeWind's hook, not React Native's: it reflects `colorScheme.set()` from the
// Settings > Appearance override, so these JS colors and the `prefers-color-scheme`
// block in global.css always resolve to the same palette.
import { useColorScheme } from "nativewind";

/**
 * Design tokens. Values: palette P1 "Ô liu tinh chỉnh" (design-track `tokens/P1-final.md` §2, the
 * owner's choice of 15:08Z), light and dark; names: the 2a hand-off's, kept so the screens and
 * `global.css` keep working. This file is the one place a colour value lives on the phone
 * (plan §2): `global.css` declares the same values as CSS variables for NativeWind classes and a
 * Jest test keeps the two in sync; this module serves the places that need a plain colour string
 * (icons, ActivityIndicator, shadows, inline styles).
 *
 * Text tokens: `ink`, `muted`, `accentInk`, `positiveInk`, `warningInk`, `negativeInk`. Fills
 * only, never text: `positive`, `warning`, `negative`, `accent` (orange carries an `onAccent`
 * label). `muted2` is for glyphs only; new code uses `muted` for text and `lineStrong` for the
 * edge of a control (3:1 against card and paper).
 */
export const LIGHT = {
  paper: "#f5f1ea",
  paper2: "#efe9de",
  card: "#ffffff",
  line: "#e3dccd",
  line2: "#d6cdbb",
  lineStrong: "#867e71",
  ink: "#1a1a1a",
  ink2: "#2c2a26",
  muted: "#5a554c",
  muted2: "#8a8479",
  onInk: "#f5f1ea",
  accent: "#e8843c",
  onAccent: "#1a1a1a",
  accentInk: "#924d18",
  accentTint: "#fbe7d4",
  positive: "#179b89",
  positiveInk: "#016a5d",
  positiveTint: "#ddefe4",
  warning: "#c98e2b",
  warningTint: "#f5e9cf",
  warningInk: "#7f560c",
  negative: "#b83f2f",
  negativeInk: "#a8302a",
  negativeTint: "#f7dcd7",
  scrim: "rgba(26,26,26,0.42)",
  shadowCard:
    "0 1px 0 rgba(26,26,26,0.03), 0 10px 28px -18px rgba(26,26,26,0.18)",
} as const;

export const DARK: Tokens = {
  paper: "#121110",
  paper2: "#29251f",
  card: "#1d1a17",
  line: "#3b352d",
  line2: "#3d372f",
  lineStrong: "#8f877b",
  ink: "#f1ece3",
  ink2: "#d9d2c5",
  muted: "#aca498",
  muted2: "#6b645b",
  onInk: "#171513",
  accent: "#ee9552",
  onAccent: "#1a1a1a",
  accentInk: "#f0a066",
  accentTint: "#3a2718",
  positive: "#6ad0bd",
  positiveInk: "#70c1b9",
  positiveTint: "#1c3226",
  warning: "#d29a3a",
  warningTint: "#372b14",
  warningInk: "#e3b45c",
  negative: "#d9705f",
  negativeInk: "#f28a7c",
  negativeTint: "#3e1f1b",
  scrim: "rgba(0,0,0,0.6)",
  shadowCard: "",
};

export type Tokens = { [K in keyof typeof LIGHT]: string };

/**
 * The ink hero ("ink block") of the tab screens, per scheme (design spec §1.1, `--hero*`). The
 * dark hero is no longer pure ink.
 */
export const HERO = {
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
} as const;

/**
 * Fixed palette of the 1b "ink block" — the dark hero at the top of the tab screens. One palette
 * for both schemes, as before, with the light hero values of P1 (muted #b9b1a4: 8.19:1).
 * tailwind.config.js mirrors it as static `ink-block*` colours. Screens still read `bg` from JS
 * (overview hero, project top bar, Chi phí), so the dark hero (`HERO.dark`, `useHeroTokens`)
 * follows when those screens move to the hook; switching the classes alone would leave seams.
 */
export const INK_BLOCK = {
  bg: HERO.light.bg,
  text: HERO.light.text,
  text2: DARK.ink2,
  muted: HERO.light.muted,
  line: HERO.light.line,
  tile: HERO.light.tile,
  accent: DARK.accent,
  positive: DARK.positive,
  positiveTint: DARK.positiveTint,
  warning: DARK.warning,
  warningTint: DARK.warningTint,
  // Negative amounts on the ink block: the light-scheme negative is 3.14:1 on ink, the dark one 5.33:1.
  negative: DARK.negative,
} as const;

/** Chart series and grid (§1.1): `s1` is Nhân công; blue lives only in charts. */
export const CHART = {
  light: { s1: "#dd7630", s2: "#3b6ea5", s3: "#857d71", grid: "#f0ece3" },
  dark: { s1: "#dc7a36", s2: "#5a93d8", s3: "#8a8276", grid: "#2a2621" },
} as const;

/**
 * Floating tab bar colours per scheme (design spec §1.2, C5 = A: the green bar stays; P1 values).
 * Own keys, apart from `positive`, so the bar and the status colour can change apart. Light: pure
 * white marks on the deeper olive bar (7.33:1) and a deep green mark on the white active pill
 * (10.93:1). Dark: `#34482b` with `#e6efdc` marks (8.42:1) and a 1 px edge `#71905f` (5.26:1
 * against the page): keep the edge, the fill alone is 1.89:1 on the page (P1-final.md §3 rule 4).
 */
export const TAB_BAR = {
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
} as const;

/** Maps the camelCase token name to the `--kebab` variable declared in global.css. */
export const CSS_VARIABLE_NAMES: Record<keyof Tokens, string> = {
  paper: "--paper",
  paper2: "--paper-2",
  card: "--card",
  line: "--line",
  line2: "--line-2",
  lineStrong: "--line-strong",
  ink: "--ink",
  ink2: "--ink-2",
  muted: "--muted",
  muted2: "--muted-2",
  onInk: "--on-ink",
  accent: "--accent",
  onAccent: "--on-accent",
  accentInk: "--accent-ink",
  accentTint: "--accent-tint",
  positive: "--positive",
  positiveInk: "--positive-ink",
  positiveTint: "--positive-tint",
  warning: "--warning",
  warningTint: "--warning-tint",
  warningInk: "--warning-ink",
  negative: "--negative",
  negativeInk: "--negative-ink",
  negativeTint: "--negative-tint",
  scrim: "--scrim",
  shadowCard: "--shadow-card",
};

/** Palette for the active color scheme. */
export function useTokens(): Tokens {
  return useColorScheme().colorScheme === "dark" ? DARK : LIGHT;
}

/** Hero (ink block) palette for the active colour scheme. */
export function useHeroTokens():
  (typeof HERO)["light"] | (typeof HERO)["dark"] {
  return useColorScheme().colorScheme === "dark" ? HERO.dark : HERO.light;
}

/** Tab bar palette for the active colour scheme. */
export function useTabBarTokens():
  (typeof TAB_BAR)["light"] | (typeof TAB_BAR)["dark"] {
  return useColorScheme().colorScheme === "dark" ? TAB_BAR.dark : TAB_BAR.light;
}

/** Card shadow as a style object (empty in dark mode, where the design drops shadows). */
export function cardShadow(tokens: Tokens): { boxShadow?: string } {
  return tokens.shadowCard ? { boxShadow: tokens.shadowCard } : {};
}

/**
 * Default worker colors when a worker has no labor-role color (README "Worker colors"): orange,
 * green, amber, ink-2 — cycled by position. They are a person's colour, data like the role
 * colours, so they keep the values they had before P1 (`P1-final.md`: worker and role colours do
 * not change with the palette) instead of following `positive` and `warning`.
 */
export const WORKER_COLORS = {
  light: ["#e8843c", "#5a7a4a", "#c98e2b", "#2c2a26"],
  dark: ["#ee9552", "#8fb07a", "#d9a44a", "#d9d2c5"],
} as const;

export function workerColor(
  tokens: Tokens,
  roleColor: string | null | undefined,
  index: number,
): string {
  if (roleColor) return roleColor;
  // `tokens === DARK` holds because useTokens() returns the LIGHT and DARK objects themselves;
  // a spread copy of DARK would fall to the light list without a sign.
  const palette = tokens === DARK ? WORKER_COLORS.dark : WORKER_COLORS.light;
  return palette[((index % palette.length) + palette.length) % palette.length];
}

/** First letter of a name for initials tiles; falls back to "?" for empty names. */
export function initialOf(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : "?";
}
