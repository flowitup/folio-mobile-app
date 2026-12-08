// NativeWind's hook, not React Native's: it reflects `colorScheme.set()` from the
// Settings > Appearance override, so these JS colors and the `prefers-color-scheme`
// block in global.css always resolve to the same palette.
import { useColorScheme } from "nativewind";

/**
 * Design tokens. Values: Sprint 3 design spec §1.1 (the v2 mockups' token block), light and dark;
 * names: the 2a hand-off's, kept so the screens and `global.css` keep working. This file is the
 * one place a colour value lives on the phone (plan §2): `global.css` declares the same values as
 * CSS variables for NativeWind classes and a Jest test keeps the two in sync; this module serves
 * the places that need a plain colour string (icons, ActivityIndicator, shadows, inline styles).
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
  lineStrong: "#8f877a",
  ink: "#1a1a1a",
  ink2: "#2c2a26",
  muted: "#625d54",
  muted2: "#8a8479",
  onInk: "#f5f1ea",
  accent: "#e8843c",
  onAccent: "#1a1a1a",
  accentInk: "#97501a",
  accentTint: "#fbe7d4",
  positive: "#5a7a4a",
  positiveInk: "#3f6131",
  positiveTint: "#e6ecdc",
  warning: "#c98e2b",
  warningTint: "#f5e9cf",
  warningInk: "#875c10",
  negative: "#b3543d",
  negativeInk: "#9e3f2a",
  negativeTint: "#f3dccf",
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
  lineStrong: "#8a8276",
  ink: "#f1ece3",
  ink2: "#d9d2c5",
  muted: "#a8a094",
  muted2: "#6b645b",
  onInk: "#171513",
  accent: "#ee9552",
  onAccent: "#1a1a1a",
  accentInk: "#f0a066",
  accentTint: "#3a2718",
  positive: "#8fb07a",
  positiveInk: "#9cc386",
  positiveTint: "#26301f",
  warning: "#d9a44a",
  warningTint: "#372b14",
  warningInk: "#e3b45c",
  negative: "#d0785f",
  negativeInk: "#e48a70",
  negativeTint: "#3a2119",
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
    muted: "#b5ada0",
    line: "#45403a",
  },
  dark: {
    bg: "#29251f",
    tile: "#332e27",
    track: "#403a32",
    text: "#f1ece3",
    muted: "#b5ada0",
    line: "#4a443b",
  },
} as const;

/**
 * Fixed palette of the 1b "ink block" — the dark hero at the top of the tab screens. One palette
 * for both schemes, as before, now with the light hero values of §1.1 (muted #b5ada0: 7.83:1).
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
  // Negative amounts on the ink block: the light-scheme negative is 3.5:1 on ink, the dark one 5.4:1.
  negative: DARK.negative,
} as const;

/** Chart series and grid (§1.1): `s1` is Nhân công; blue lives only in charts. */
export const CHART = {
  light: { s1: "#dd7630", s2: "#3b6ea5", s3: "#8c8478", grid: "#ece6da" },
  dark: { s1: "#dc7a36", s2: "#5a93d8", s3: "#8a8276", grid: "#2f2a24" },
} as const;

/**
 * Floating tab bar colours per scheme (design spec §1.2, C5 = A: the green bar stays). Own keys,
 * apart from `positive`, so the bar and the status colour can change apart. Light: pure white
 * marks on the sage bar (4.86:1; the old 78 % white read 3.68:1) and a deep green mark on the
 * white active pill (9.89:1). Dark: `#2f3d27` with `#dfe9d6` marks (9.22:1) and a 1 px edge
 * (3.62:1 against the page); the interim `#26301f` equalled the dark "approved" tint.
 */
export const TAB_BAR = {
  light: {
    bar: "#5a7a4a",
    edge: null,
    mark: "#ffffff",
    activePill: "#ffffff",
    activeMark: "#2f4a22",
    shadow: "0 8px 22px -10px rgba(26,26,26,0.40)",
    pressed: "rgba(255,255,255,0.16)",
  },
  dark: {
    bar: "#2f3d27",
    edge: "#5d7350",
    mark: "#dfe9d6",
    activePill: "#dfe9d6",
    activeMark: "#1f2e17",
    shadow: null,
    pressed: "rgba(223,233,214,0.14)",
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
 * Default worker colors when a worker has no labor-role color (README "Worker colors"):
 * accent, positive, warning, ink-2 — cycled by position.
 */
export function workerColor(
  tokens: Tokens,
  roleColor: string | null | undefined,
  index: number,
): string {
  if (roleColor) return roleColor;
  const palette = [tokens.accent, tokens.positive, tokens.warning, tokens.ink2];
  return palette[((index % palette.length) + palette.length) % palette.length];
}

/** First letter of a name for initials tiles; falls back to "?" for empty names. */
export function initialOf(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : "?";
}
