import { Platform } from "react-native";

import i18n from "@/i18n";

/*
 * C6 (owner card 6): one number format in every language, the French one, as in the case
 * table L1-3 (design-proposal-v2 §5) and sprint-3 po.md §5: "90 775,70 €", "−3 684,60 €",
 * "51 %", "1 039,5". The separators are written here by hand, never by `Intl`: Hermes has no
 * `formatToParts` on iOS, and Android printed French amounts without grouping ("50740,28 €",
 * Android R4). Plain string code prints the same characters on iOS, Android and Expo web, in
 * VI, FR and EN:
 *
 * - U+202F (narrow no-break space) between groups of three digits on iOS and the web build,
 *   U+00A0 on Android (J1-038: see GROUP_SEPARATOR);
 * - "," before the decimals;
 * - U+00A0 (no-break space) before "€", "%" and "k€";
 * - U+2212 for minus; a value that rounds to zero has no sign;
 * - "—" (U+2014) when there is nothing to show (null, "", NaN, unreadable).
 *
 * Rounding is half away from zero on the number as written ("1.005" gives 1,01), which is what
 * Intl did, so no amount moves by a cent. The rules and the number core are the web's
 * (folio-front-end src/lib/utils/formatters.ts); `format-golden.json` beside this file holds
 * the cases, with the same bytes as the web's copy.
 *
 * Exempt precision, same form: unit prices up to 6 decimals, quantities up to 3, rates as
 * entered. Typing is exempt too: what a text field accepts and pre-fills (parseMoneyInput,
 * formatAmountInput, formatNumberInput below) keeps the UI language's decimal mark.
 */

/**
 * Between groups of three digits, for `os`: the narrow no-break space (U+202F) on iOS and the
 * web build, the no-break space (U+00A0) on Android. JetBrains Mono (every figure, and the big
 * hero amount) and Fraunces have no U+202F glyph; iOS and the browsers fall back to a font that
 * has one, Android drew the hero with no gap at all ("90275,70 €", "9703,20 €", J1-038,
 * `and3__05b`). Every font the app loads (Inter, Fraunces, JetBrains Mono) has U+00A0, so the
 * same string prints its gap on every Android phone. Same digits, same "," and "€" everywhere.
 */
export function groupSeparatorFor(os: string): string {
  return os === "android" ? "\u00a0" : "\u202f";
}

/** Between groups of three digits on this platform (see groupSeparatorFor). */
export const GROUP_SEPARATOR = groupSeparatorFor(Platform.OS);
/** Before "€", "%" and "k€": no-break space (U+00A0). */
export const UNIT_SPACE = "\u00a0";
/** The minus sign of a negative figure (U+2212), never the hyphen. */
export const MINUS_SIGN = "\u2212";
/** Between the integer part and the decimals. */
export const DECIMAL_MARK = ",";
/** Nothing to show (null, NaN, nothing to compare): em dash (U+2014). */
export const NO_VALUE = "\u2014";

/** A number from the API: a JS number, or a decimal string such as "1234.50". */
export type NumberInput = number | string | null | undefined;

const CURRENCY_SYMBOL: Record<string, string> = { EUR: "€" };

function currencySymbol(currency: string): string {
  return CURRENCY_SYMBOL[currency] ?? currency;
}

type DecimalDigits = {
  negative: boolean;
  /** Integer digits, no leading zeros ("0" for zero). */
  int: string;
  /** Fraction digits, as written. */
  frac: string;
};

const PLAIN_DECIMAL_RE = /^([+-]?)(\d+)(?:\.(\d+))?$/;
/** Other decimal text Number() reads the same way (".5", "5.", "1e3"); not "0x10" or "Infinity". */
const OTHER_DECIMAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * A number's digits without exponent notation. String(x) is the shortest text that reads back
 * as x ("1.005", not 1.00499999999999989…), the decimal Intl rounded from; toFixed would round
 * the binary value (1.00499…) down.
 */
function plainNumberText(x: number): string {
  const text = String(x);
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
  if (!m) return text;
  const [, sign, lead, rest = "", exponent] = m;
  const digits = lead + rest;
  const point = Number(exponent) + 1;
  if (point <= 0) return `${sign}0.${"0".repeat(-point)}${digits}`;
  if (point >= digits.length)
    return `${sign}${digits}${"0".repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** Sign and digits of a number or a decimal string; null for null, "", NaN and anything unreadable. */
function decimalDigits(value: NumberInput): DecimalDigits | null {
  if (value === null || value === undefined) return null;
  let text: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    text = plainNumberText(value);
  } else {
    text = value.trim();
    if (text === "") return null;
    if (!PLAIN_DECIMAL_RE.test(text)) {
      if (!OTHER_DECIMAL_RE.test(text)) return null;
      const n = Number(text);
      if (!Number.isFinite(n)) return null;
      text = plainNumberText(n);
    }
  }
  const m = PLAIN_DECIMAL_RE.exec(text);
  if (!m) return null;
  return {
    negative: m[1] === "-",
    int: m[2].replace(/^0+(?=\d)/, ""),
    frac: m[3] ?? "",
  };
}

/** Adds one to a string of decimal digits ("0999" gives "1000"). */
function incrementDigits(digits: string): string {
  const out = digits.split("");
  for (let i = out.length - 1; i >= 0; i -= 1) {
    if (out[i] !== "9") {
      out[i] = String(Number(out[i]) + 1);
      return out.join("");
    }
    out[i] = "0";
  }
  return `1${out.join("")}`;
}

/** Rounds to `maxDecimals`, half away from zero, on the digits as written. */
function roundDigits(d: DecimalDigits, maxDecimals: number): DecimalDigits {
  if (d.frac.length <= maxDecimals) return d;
  const kept = d.int + d.frac.slice(0, maxDecimals);
  const rounded =
    d.frac.charCodeAt(maxDecimals) >= 53 /* "5" or more */
      ? incrementDigits(kept)
      : kept;
  const intLength = rounded.length - maxDecimals;
  return {
    negative: d.negative,
    int: rounded.slice(0, intLength).replace(/^0+(?=\d)/, "") || "0",
    frac: rounded.slice(intLength),
  };
}

/** "1234567" gives "1 234 567" (GROUP_SEPARATOR between groups of three). */
function groupThousands(int: string): string {
  let out = "";
  for (let i = 0; i < int.length; i += 1) {
    if (i > 0 && (int.length - i) % 3 === 0) out += GROUP_SEPARATOR;
    out += int[i];
  }
  return out;
}

/** Sign, grouped integer and decimals; trailing zeros dropped down to `minDecimals`. */
function writeDigits(
  d: DecimalDigits,
  minDecimals: number,
  maxDecimals: number,
  signed: boolean,
): string {
  const max = Math.max(0, maxDecimals);
  const min = Math.min(Math.max(0, minDecimals), max);
  const r = roundDigits(d, max);
  let frac = r.frac;
  while (frac.length > min && frac.endsWith("0")) frac = frac.slice(0, -1);
  frac = frac.padEnd(min, "0");
  const zero = /^0*$/.test(r.int) && /^0*$/.test(frac);
  const sign = zero ? "" : r.negative ? MINUS_SIGN : signed ? "+" : "";
  const decimals = frac ? `${DECIMAL_MARK}${frac}` : "";
  return `${sign}${groupThousands(r.int)}${decimals}`;
}

/**
 * The C6 number: "1 234,5", "−3 684,6", "0". At most `maxDecimals` decimals, trailing zeros
 * dropped down to `minDecimals`; `signed` puts "+" before a value above zero (a change against
 * a base). A value that rounds to zero has no sign. Null, "" or unreadable gives "—".
 */
export function formatDecimal(
  value: NumberInput,
  minDecimals: number,
  maxDecimals: number,
  signed = false,
): string {
  const d = decimalDigits(value);
  return d ? writeDigits(d, minDecimals, maxDecimals, signed) : NO_VALUE;
}

/**
 * An amount, always to the cent, in every language: "90 775,70 €", "−3 684,60 €", "0,00 €".
 * Null or unreadable gives "—": a loading screen shows its skeleton, never "0,00 €".
 */
export function formatMoney(amount: NumberInput, currency = "EUR"): string {
  const d = decimalDigits(amount);
  return d
    ? `${writeDigits(d, 2, 2, false)}${UNIT_SPACE}${currencySymbol(currency)}`
    : NO_VALUE;
}

/**
 * A line's unit price like formatMoney, but with the decimals it carries ("15,015 €",
 * "200,00 €"): quantity × a price rounded to the cent would not give the line amount shown next
 * to it. Capped at 6 decimals, which also hides float noise. The case table exempts unit prices
 * from the two decimals, not from the format.
 */
export function formatUnitPrice(amount: NumberInput, currency = "EUR"): string {
  const d = decimalDigits(amount);
  return d
    ? `${writeDigits(d, 2, 6, false)}${UNIT_SPACE}${currencySymbol(currency)}`
    : NO_VALUE;
}

/**
 * Plain number, trailing zeros dropped, in every language: "1,5", "1 039,5", "10". At most
 * `maximumFractionDigits` decimals (3). Null or unreadable gives "—".
 */
export function formatNumber(
  value: NumberInput,
  maximumFractionDigits = 3,
): string {
  return formatDecimal(value, 0, maximumFractionDigits);
}

/** A count, grouped like amounts: "1 039,5" (day counts), "5"; up to `maxDecimals` (2). */
export function formatCount(value: NumberInput, maxDecimals = 2): string {
  return formatDecimal(value, 0, maxDecimals);
}

/** A quantity (exempt precision): up to `maxDecimals` (3), no trailing zeros: "2,5", "2,375". */
export function formatQuantity(value: NumberInput, maxDecimals = 3): string {
  return formatDecimal(value, 0, maxDecimals);
}

/**
 * A percent given in percent units (51 gives "51 %"), whole by default. `signed` is for a change
 * against a base: "+752 %" on a rise, "−56 %" on a fall, "0 %" when flat or when it rounds to
 * zero. Null gives "—" (nothing to compare).
 */
export function formatPercent(
  value: NumberInput,
  {
    maxDecimals = 0,
    signed = false,
  }: { maxDecimals?: number; signed?: boolean } = {},
): string {
  const d = decimalDigits(value);
  return d
    ? `${writeDigits(d, 0, maxDecimals, signed)}${UNIT_SPACE}%`
    : NO_VALUE;
}

/** A share of a whole (0 to 100): whole percents, one decimal below 1 % ("0,4 %", never a false "0 %"). */
export function formatShare(value: NumberInput): string {
  if (!decimalDigits(value)) return NO_VALUE;
  const n = Math.abs(Number(value));
  return formatPercent(value, { maxDecimals: n !== 0 && n < 1 ? 1 : 0 });
}

/** A rate as entered (VAT, exempt precision): "5,5 %", "20 %", up to two decimals. */
export function formatRate(value: NumberInput): string {
  return formatPercent(value, { maxDecimals: 2 });
}

/**
 * An amount inside a chart only (case "Compact"): "35,0 k€", "1 250,0 k€", and "850 €" below a
 * thousand. Tiles and rows always show the full amount (formatMoney); never "M€".
 */
export function formatMoneyCompact(amount: NumberInput): string {
  const d = decimalDigits(amount);
  if (!d) return NO_VALUE;
  // The unit follows the rounded figure: 999,6 € is "1,0 k€", never "1 000 €".
  if (roundDigits(d, 0).int.length < 4)
    return `${writeDigits(d, 0, 0, false)}${UNIT_SPACE}€`;
  const thousands: DecimalDigits = {
    negative: d.negative,
    int: d.int.length > 3 ? d.int.slice(0, -3) : "0",
    frac: d.int.padStart(3, "0").slice(-3) + d.frac,
  };
  return `${writeDigits(thousands, 1, 1, false)}${UNIT_SPACE}k€`;
}

/**
 * S3-MOB-14 "Chi 4 tháng": a chart column's label always in thousands with one decimal, so the
 * four labels read alike ("35,0 k€", "4,8 k€", and "0,0 k€" for a month with no expense, never
 * "0 €" or "850 €"). Apart: `number` ("35,0") and `unit` ("k€"), which large text puts on two
 * lines; the number itself is never broken. Null for an unreadable amount.
 */
export function formatMoneyKiloParts(
  amount: NumberInput,
): { number: string; unit: string } | null {
  const d = decimalDigits(amount);
  if (!d) return null;
  const thousands: DecimalDigits = {
    negative: d.negative,
    int: d.int.length > 3 ? d.int.slice(0, -3) : "0",
    frac: d.int.padStart(3, "0").slice(-3) + d.frac,
  };
  return { number: writeDigits(thousands, 1, 1, false), unit: "k€" };
}

/** `formatMoneyKiloParts` on one line: "35,0 k€", "0,0 k€". "—" for an unreadable amount. */
export function formatMoneyKilo(amount: NumberInput): string {
  const parts = formatMoneyKiloParts(amount);
  return parts ? `${parts.number}${UNIT_SPACE}${parts.unit}` : NO_VALUE;
}

/**
 * Splits an amount for the headline figures: `main` is the sign and the integer part
 * ("90 775", "−3 684"), `rest` the decimals and the currency (",70 €"), drawn smaller.
 * Joined, they are exactly formatMoney's string. Null: `main` "—", `rest` "".
 */
export function splitMoney(
  amount: NumberInput,
  currency = "EUR",
): { main: string; rest: string } {
  const full = formatMoney(amount, currency);
  const cut = full.lastIndexOf(DECIMAL_MARK);
  return cut === -1
    ? { main: full, rest: "" }
    : { main: full.slice(0, cut), rest: full.slice(cut) };
}

/** UI language → BCP-47 tag, only for what a text field accepts and pre-fills (exempt). */
const LOCALE_TAG: Record<string, string> = {
  en: "en-GB",
  fr: "fr-FR",
  vi: "vi-VN",
};

/**
 * Parses an amount typed in any of the app's locales: "12 500,75", "12.500,75", "12,500.75".
 * Same rules as the web's parseMoneyInput (folio-front-end src/lib/utils/parse-money-input.ts):
 * - spaces (also no-break and narrow no-break) and a trailing "€" are dropped;
 * - with both "," and ".", the right-most one is the decimal mark, the other is grouping
 *   and must group by three ("1.234,5" yes, "1.23,5" no);
 * - several identical separators are grouping only ("1.500.000" is 1 500 000, never 1 500);
 * - a single separator followed by exactly three digits ("1.500", "1,340") is ambiguous
 *   (1 500 to most fr/vi users, 1.5 to some en users) and is refused unless the field reads
 *   it as a decimal (`ambiguousGrouping: "decimal"`, e.g. a quantity of 2,375 m³);
 * - at most `maxDecimals` decimals; a leading minus only with `allowNegative`.
 * The mobile defaults stay as permissive as before on decimals and sign (each caller checks
 * its own range), but never misread grouping.
 */
const GROUPED_RE = /^\d{1,3}(?:[.,]\d{3})+$/;
const AMBIGUOUS_RE = /^[1-9]\d{0,2}[.,]\d{3}$/;

export type ParseMoneyInputOptions = {
  /** Most decimals accepted; default 6. */
  maxDecimals?: number;
  /** Accept a leading minus sign; default true (callers check their own range). */
  allowNegative?: boolean;
  /** How to read "1,500": "reject" (default) refuses it as ambiguous, "decimal" reads 1.5. */
  ambiguousGrouping?: "reject" | "decimal";
};

export type MoneyInputError =
  "empty" | "invalid" | "ambiguous" | "tooManyDecimals" | "negative";

export type ParsedMoneyInput = {
  value: number | null;
  error: MoneyInputError | null;
  /** For "ambiguous": the amount read as a thousands group (1,500 -> 1500). */
  suggestion?: number;
};

export function parseMoneyInputDetailed(
  raw: string,
  {
    maxDecimals = 6,
    allowNegative = true,
    ambiguousGrouping = "reject",
  }: ParseMoneyInputOptions = {},
): ParsedMoneyInput {
  let s = raw.replace(/[\s\u00a0\u202f€]/g, "");
  let sign = 1;
  if (/^[-−]/.test(s)) {
    if (!allowNegative)
      return { value: null, error: /^[-−]\d/.test(s) ? "negative" : "invalid" };
    sign = -1;
    s = s.slice(1);
  }
  if (s === "")
    return { value: null, error: sign === -1 ? "invalid" : "empty" };

  if (
    AMBIGUOUS_RE.test(s) &&
    !(maxDecimals >= 3 && ambiguousGrouping === "decimal")
  ) {
    return {
      value: null,
      error: "ambiguous",
      suggestion: sign * Number(s.replace(/[.,]/, "")),
    };
  }

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    const decimal = lastComma > lastDot ? "," : ".";
    const grouping = decimal === "," ? "." : ",";
    const [intPart, decPart, ...rest] = s.split(decimal);
    if (rest.length > 0 || !GROUPED_RE.test(intPart))
      return { value: null, error: "invalid" };
    s = `${intPart.split(grouping).join("")}.${decPart}`;
  } else if (lastComma !== -1 || lastDot !== -1) {
    const sep = lastComma !== -1 ? "," : ".";
    if (s.indexOf(sep) !== s.lastIndexOf(sep)) {
      if (!GROUPED_RE.test(s)) return { value: null, error: "invalid" };
      s = s.split(sep).join("");
    } else {
      s = s.replace(sep, ".");
    }
  }

  if (!/^\d+(?:\.\d+)?$/.test(s)) return { value: null, error: "invalid" };
  if (!new RegExp(`^\\d+(?:\\.\\d{1,${maxDecimals}})?$`).test(s))
    return { value: null, error: "tooManyDecimals" };
  const value = Number(s);
  return Number.isFinite(value)
    ? { value: sign * value, error: null }
    : { value: null, error: "invalid" };
}

/** The amount typed, or null when the text is empty or not a valid amount (see parseMoneyInputDetailed). */
export function parseMoneyInput(
  text: string,
  options: ParseMoneyInputOptions = {},
): number | null {
  return parseMoneyInputDetailed(text, options).value;
}

/** A typed amount rounded to the cents the server stores, so "0,004" reads as 0 rather than passing a "> 0" check. */
export function parseCentsInput(text: string): number | null {
  const value = parseMoneyInput(text);
  return value === null ? null : Math.round(value * 100) / 100;
}

/**
 * A computed amount as the text of an amount field: cents only, the locale's decimal mark, no
 * thousands separator (`49,66` in fr/vi, `49.66` in en), so float noise such as `149.99 - 100.33`
 * (`49.66000000000001`) is never pre-filled. parseMoneyInput reads it back.
 */
export function formatAmountInput(value: number): string {
  if (!Number.isFinite(value)) return "";
  return new Intl.NumberFormat(LOCALE_TAG[i18n.language] ?? "en-GB", {
    maximumFractionDigits: 2,
    useGrouping: false,
  }).format(Number(value.toPrecision(15)));
}

/**
 * A stored number as the text of an input in the active locale (`12500,5` in fr/vi, `12500.5`
 * in en): no thousands separator, at most `maxDecimals`, at least `minDecimals` once it has a
 * fraction. A value that would read as ambiguous ("1,859") gets a fourth decimal ("1,8590")
 * when the field keeps four, so parseMoneyInput always reads the prefill back.
 */
export function formatNumberInput(
  value: number | string | null | undefined,
  {
    minDecimals = 0,
    maxDecimals = 4,
    padAmbiguous = true,
  }: {
    minDecimals?: number;
    maxDecimals?: number;
    /** False for a field that reads "2,375" as a decimal (a quantity). */
    padAmbiguous?: boolean;
  } = {},
): string {
  if (value === null || value === undefined || value === "") return "";
  const number = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(number)) return "";
  const rounded = Number(number.toPrecision(15));
  const scale = 10 ** maxDecimals;
  const hasFraction = Math.round(Math.abs(rounded) * scale) % scale !== 0;
  const text = new Intl.NumberFormat(LOCALE_TAG[i18n.language] ?? "en-GB", {
    useGrouping: false,
    minimumFractionDigits: hasFraction ? Math.min(minDecimals, maxDecimals) : 0,
    maximumFractionDigits: maxDecimals,
  }).format(rounded);
  return padAmbiguous &&
    maxDecimals > 3 &&
    AMBIGUOUS_RE.test(text.replace(/^[-−]/, ""))
    ? `${text}0`
    : text;
}
