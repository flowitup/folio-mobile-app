/** @type {import('tailwindcss').Config} */
module.exports = {
  // "class", not the Tailwind default "media": under "media" the palette is read
  // straight from the OS and NativeWind's colorScheme.set() is inert, so the
  // in-app Appearance setting could never override the phone. With "class",
  // NativeWind toggles the `dark` selector itself and the setting works.
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      // Design tokens (src/theme/tokens.ts) as CSS variables declared in global.css, light + dark.
      colors: {
        paper: "var(--paper)",
        "paper-2": "var(--paper-2)",
        card: "var(--card)",
        line: "var(--line)",
        "line-2": "var(--line-2)",
        "line-strong": "var(--line-strong)",
        ink: "var(--ink)",
        "ink-2": "var(--ink-2)",
        muted: "var(--muted)",
        "muted-2": "var(--muted-2)",
        "on-ink": "var(--on-ink)",
        accent: "var(--accent)",
        "on-accent": "var(--on-accent)",
        "accent-ink": "var(--accent-ink)",
        "accent-tint": "var(--accent-tint)",
        positive: "var(--positive)",
        "positive-ink": "var(--positive-ink)",
        "positive-tint": "var(--positive-tint)",
        warning: "var(--warning)",
        "warning-tint": "var(--warning-tint)",
        "warning-ink": "var(--warning-ink)",
        negative: "var(--negative)",
        "negative-ink": "var(--negative-ink)",
        "negative-tint": "var(--negative-tint)",
        scrim: "var(--scrim)",
        // 1b ink block (src/theme/tokens.ts INK_BLOCK): the light hero values, in both schemes.
        "ink-block": "#1a1a1a",
        "on-ink-block": "#f5f1ea",
        "on-ink-block-2": "#d9d2c5",
        "ink-block-muted": "#b5ada0",
        "ink-block-line": "#45403a",
        "ink-block-tile": "#2c2a26",
        "ink-block-accent": "#ee9552",
        "ink-block-negative": "#d0785f",
        // Legacy names still used by screens written before the design pass.
        primary: "var(--ink)",
        "primary-foreground": "var(--on-ink)",
        "muted-foreground": "var(--muted)",
        border: "var(--line)",
        danger: "var(--negative)",
        success: "var(--positive)",
      },
      // One family per weight: custom fonts loaded through expo-font do not synthesize weights.
      fontFamily: {
        sans: ["Inter_400Regular"],
        "sans-medium": ["Inter_500Medium"],
        "sans-semibold": ["Inter_600SemiBold"],
        "sans-bold": ["Inter_700Bold"],
        serif: ["Fraunces_400Regular"],
        "serif-medium": ["Fraunces_500Medium"],
        mono: ["JetBrainsMono_500Medium"],
        "mono-regular": ["JetBrainsMono_400Regular"],
        "mono-semibold": ["JetBrainsMono_600SemiBold"],
        "mono-bold": ["JetBrainsMono_700Bold"],
      },
      borderRadius: {
        "2.5xl": "20px",
      },
    },
  },
  plugins: [],
};
