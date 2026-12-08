/**
 * WCAG 2.x contrast helpers. Text needs 4.5:1 against its background (AA, normal size); the
 * design tokens are checked against this in `theme-contrast.test.ts`.
 */

/** Relative luminance of a `#rrggbb` (or `#rgb`) colour; `null` for anything else (rgba, names). */
export function relativeLuminance(color: string): number | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const hex =
    match[1].length === 3
      ? Array.from(match[1], (digit) => digit + digit).join("")
      : match[1];
  const [r, g, b] = [0, 2, 4].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio of two colours (1 to 21); `null` when either is not a hex colour. */
export function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** WCAG AA for normal-size text. */
export const AA_TEXT = 4.5;

/** Ink used on light fills (the ink block colour, the same in both schemes). */
const INK_TEXT = "#1a1a1a";

/**
 * Text colour for a label on a coloured fill: white or ink, whichever contrasts more there
 * (white on the orange accent is 2.7:1, ink 6.5:1). A fill that is not a hex colour keeps white.
 */
export function readableTextOn(fill: string): string {
  const white = contrastRatio("#ffffff", fill);
  const ink = contrastRatio(INK_TEXT, fill);
  if (white === null || ink === null || white >= ink) return "#ffffff";
  return INK_TEXT;
}
