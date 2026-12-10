import { readFileSync } from "fs";
import { join } from "path";

import {
  CSS_VARIABLE_NAMES,
  DARK,
  INK_BLOCK,
  LIGHT,
  WORKER_COLORS,
  initialOf,
  workerColor,
} from "@/theme/tokens";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tailwind = require("../../tailwind.config.js") as {
  theme: { extend: { colors: Record<string, string> } };
};

const css = readFileSync(join(__dirname, "../../global.css"), "utf8");

/** Reads every `--name: value;` declared inside the first `{...}` block following `marker`. */
function variablesAfter(marker: string): Record<string, string> {
  const start = css.indexOf(marker);
  const block = css.slice(css.indexOf("{", start) + 1);
  const end = block.indexOf("}");
  const vars: Record<string, string> = {};
  for (const line of block.slice(0, end).split("\n")) {
    const match = /^\s*(--[a-z0-9-]+):\s*(.+);\s*$/.exec(line);
    if (match) vars[match[1]] = match[2];
  }
  return vars;
}

describe("design tokens", () => {
  const light = variablesAfter(":root");
  const dark = variablesAfter("@media (prefers-color-scheme: dark)");

  it("global.css light palette matches tokens.ts", () => {
    for (const [key, variable] of Object.entries(CSS_VARIABLE_NAMES)) {
      if (key === "shadowCard") continue; // shadows are applied from JS only
      expect(light[variable]).toBe(LIGHT[key as keyof typeof LIGHT]);
    }
  });

  it("global.css dark palette matches tokens.ts", () => {
    for (const [key, variable] of Object.entries(CSS_VARIABLE_NAMES)) {
      if (key === "shadowCard") continue;
      expect(dark[variable]).toBe(DARK[key as keyof typeof DARK]);
    }
  });

  it("tailwind ink-block colors mirror INK_BLOCK", () => {
    const colors = tailwind.theme.extend.colors;
    expect(colors["ink-block"]).toBe(INK_BLOCK.bg);
    expect(colors["on-ink-block"]).toBe(INK_BLOCK.text);
    expect(colors["on-ink-block-2"]).toBe(INK_BLOCK.text2);
    expect(colors["ink-block-muted"]).toBe(INK_BLOCK.muted);
    expect(colors["ink-block-line"]).toBe(INK_BLOCK.line);
    expect(colors["ink-block-tile"]).toBe(INK_BLOCK.tile);
    expect(colors["ink-block-accent"]).toBe(INK_BLOCK.accent);
    expect(colors["ink-block-negative"]).toBe(INK_BLOCK.negative);
  });

  it("tailwind's fixed colours are the 8 ink-block values of P1 (S3-MOB-16)", () => {
    const colors = tailwind.theme.extend.colors;
    const fixed = Object.fromEntries(
      Object.entries(colors).filter(([, value]) => !value.startsWith("var(")),
    );
    // P1-final.md §2: --hero, --hero-ink, --hero-muted, --hero-line, --hero-tile (light), the
    // dark --accent and --danger-fill (marks on the hero), and the app's dark ink-2.
    expect(fixed).toEqual({
      "ink-block": "#1a1a1a",
      "on-ink-block": "#f5f1ea",
      "on-ink-block-2": "#d9d2c5",
      "ink-block-muted": "#b9b1a4",
      "ink-block-line": "#45403a",
      "ink-block-tile": "#2c2a26",
      "ink-block-accent": "#ee9552",
      "ink-block-negative": "#d9705f",
    });
  });

  it("every tailwind colour variable is declared in global.css, light and dark", () => {
    const colors = tailwind.theme.extend.colors;
    const used = Object.values(colors)
      .map((value) => /^var\((--[a-z0-9-]+)\)$/.exec(value)?.[1])
      .filter((name): name is string => !!name);
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) {
      expect(light[name]).toBeDefined();
      expect(dark[name]).toBeDefined();
    }
  });

  it("worker colors prefer the role color and cycle the default palette", () => {
    expect(workerColor(LIGHT, "#123456", 0)).toBe("#123456");
    expect(workerColor(LIGHT, null, 0)).toBe(LIGHT.accent);
    expect(workerColor(LIGHT, null, 4)).toBe(LIGHT.accent);
    expect(workerColor(DARK, null, 0)).toBe(DARK.accent);
  });

  it("the default worker colours keep their values: P1 does not move a person's colour", () => {
    expect(WORKER_COLORS).toEqual({
      light: ["#e8843c", "#5a7a4a", "#c98e2b", "#2c2a26"],
      dark: ["#ee9552", "#8fb07a", "#d9a44a", "#d9d2c5"],
    });
    expect(workerColor(LIGHT, null, 1)).toBe("#5a7a4a");
    expect(workerColor(DARK, null, 1)).toBe("#8fb07a");
    expect(workerColor(DARK, null, 2)).toBe("#d9a44a");
    expect(workerColor(LIGHT, null, -1)).toBe("#2c2a26");
  });

  it("initials take the first character, upper-cased", () => {
    expect(initialOf("nguyễn Văn Tài")).toBe("N");
    expect(initialOf("  ")).toBe("?");
    expect(initialOf("Đức")).toBe("Đ");
  });
});
