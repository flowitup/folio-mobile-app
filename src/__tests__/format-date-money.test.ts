import i18n from "../i18n";
import {
  formatDate,
  parisDayKey,
  parseIsoDate,
  shiftMonth,
  toIsoDate,
} from "../lib/format/date";
import {
  formatAmountInput,
  formatMoney,
  formatNumber,
  formatUnitPrice,
  parseCentsInput,
  parseMoneyInput,
  parseMoneyInputDetailed,
  splitMoney,
} from "../lib/format/money";

describe("date helpers", () => {
  it("round-trips ISO dates through local calendar fields", () => {
    const date = parseIsoDate("2026-09-03");
    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(8);
    expect(toIsoDate(date!)).toBe("2026-09-03");
  });

  it("shifts months across year boundaries", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });

  it("files a timestamp under its Paris day, as the web photo gallery does", () => {
    // 22:30 UTC is 00:30 the next day in Paris (summer and winter time).
    expect(parisDayKey("2026-10-01T22:30:00+00:00")).toBe("2026-10-02");
    expect(parisDayKey("2026-12-31T23:30:00Z")).toBe("2027-01-01");
    expect(parisDayKey("2026-10-01T21:30:00+00:00")).toBe("2026-10-01");
    expect(parisDayKey("2026-01-15T22:30:00Z")).toBe("2026-01-15");
    expect(parisDayKey("not a date")).toBe("not a date");
    // Python isoformat with microseconds, and a naive timestamp read as UTC
    expect(parisDayKey("2026-10-09T22:37:13.433392+00:00")).toBe("2026-10-10");
    expect(parisDayKey("2026-10-09T22:37:13")).toBe("2026-10-10");
  });

  it("formats dd/MM/yyyy in every language (C6)", async () => {
    await i18n.changeLanguage("fr");
    expect(formatDate("2026-09-03")).toBe("03/09/2026");
    await i18n.changeLanguage("en");
    expect(formatDate("2026-09-03")).toBe("03/09/2026");
  });
});

describe("money helpers", () => {
  it("formats euros the French way in every language (C6) and shows a dash for no amount", async () => {
    expect(formatMoney(null)).toBe("\u2014");
    expect(formatMoney("abc")).toBe("\u2014");
    await i18n.changeLanguage("en");
    expect(formatMoney(1234.5)).toBe("1\u202f234,50\u00a0€");
  });

  it("splits the integer part from decimals and currency for headline figures", async () => {
    await i18n.changeLanguage("vi");
    expect(splitMoney(97640)).toEqual({ main: "97\u202f640", rest: ",00\u00a0€" });
    await i18n.changeLanguage("en");
    expect(splitMoney(1234.5)).toEqual({ main: "1\u202f234", rest: ",50\u00a0€" });
    expect(splitMoney(-2.5)).toEqual({ main: "\u22122", rest: ",50\u00a0€" });
    expect(splitMoney(0.999)).toEqual({ main: "1", rest: ",00\u00a0€" });
    expect(splitMoney(null)).toEqual({ main: "\u2014", rest: "" });
  });

  it("formats quantities and rates with a decimal comma in every language (C6)", async () => {
    await i18n.changeLanguage("fr");
    expect(formatNumber(1.5)).toBe("1,5");
    expect(formatNumber("5.5")).toBe("5,5");
    expect(formatNumber(10)).toBe("10");
    await i18n.changeLanguage("vi");
    expect(formatNumber(0.25)).toBe("0,25");
    await i18n.changeLanguage("en");
    expect(formatNumber(1.5)).toBe("1,5");
    expect(formatNumber(null)).toBe("\u2014");
    expect(formatNumber("x")).toBe("\u2014");
  });

  it("pre-fills amount fields in cents with the locale's decimal mark", async () => {
    // 149.99 - 100.33 is 49.66000000000001 in floating point.
    await i18n.changeLanguage("fr");
    expect(formatAmountInput(149.99 - 100.33)).toBe("49,66");
    expect(formatAmountInput(1234.5)).toBe("1234,5");
    expect(formatAmountInput(50)).toBe("50");
    expect(formatAmountInput(1.005)).toBe("1,01");
    await i18n.changeLanguage("vi");
    expect(formatAmountInput(0.1 + 0.2)).toBe("0,3");
    await i18n.changeLanguage("en");
    expect(formatAmountInput(149.99 - 100.33)).toBe("49.66");
    expect(formatAmountInput(12345.678)).toBe("12345.68");
    expect(parseMoneyInput(formatAmountInput(149.99 - 100.33))).toBe(49.66);
    expect(formatAmountInput(Number.NaN)).toBe("");
  });

  it("parses comma and dot decimals", () => {
    expect(parseMoneyInput("1 234,50")).toBe(1234.5);
    expect(parseMoneyInput("76.9")).toBe(76.9);
    expect(parseMoneyInput("1.234,50")).toBe(1234.5);
    expect(parseMoneyInput("1,234.50")).toBe(1234.5);
    expect(parseMoneyInput("")).toBeNull();
    expect(parseMoneyInput("x")).toBeNull();
  });

  it("never reads a thousands separator as a decimal mark (web rules)", () => {
    // Several identical separators group: 1.500.000 is a million and a half, not 1 500.
    expect(parseMoneyInput("1.500.000")).toBe(1500000);
    expect(parseMoneyInput("1,500,000")).toBe(1500000);
    expect(parseMoneyInput("12 500,75 €")).toBe(12500.75);
    expect(parseMoneyInput("12\u202f500,75")).toBe(12500.75);
    // One separator and three digits: 1 340 or 1,34? Refused, with the grouped reading offered.
    expect(parseMoneyInput("1.340")).toBeNull();
    expect(parseMoneyInputDetailed("1.500")).toEqual({
      value: null,
      error: "ambiguous",
      suggestion: 1500,
    });
    // A quantity field reads it as a decimal.
    expect(parseMoneyInput("2,375", { ambiguousGrouping: "decimal" })).toBe(
      2.375,
    );
    // Malformed grouping and garbage.
    expect(parseMoneyInput("1.23,5")).toBeNull();
    expect(parseMoneyInput("1.2.3")).toBeNull();
    expect(parseMoneyInput("1e3")).toBeNull();
    expect(parseMoneyInput("0150")).toBe(150);
    // Options: cents only, no minus sign.
    expect(parseMoneyInputDetailed("1,555", { maxDecimals: 2 }).error).toBe(
      "ambiguous",
    );
    expect(parseMoneyInputDetailed("1,5555", { maxDecimals: 2 }).error).toBe(
      "tooManyDecimals",
    );
    expect(parseMoneyInputDetailed("-5", { allowNegative: false }).error).toBe(
      "negative",
    );
    expect(parseMoneyInput("-5")).toBe(-5);
  });

  it("keeps a unit price's own decimals, at least two", async () => {
    await i18n.changeLanguage("fr");
    const fr = (n: number) =>
      formatUnitPrice(n).replace(/[\u202f\u00a0]/g, " ");
    expect(fr(15.015)).toBe("15,015 €");
    expect(fr(1234.565)).toBe("1 234,565 €");
    expect(fr(200)).toBe("200,00 €");
    expect(fr(0.1 + 0.2)).toBe("0,30 €");
    expect(formatUnitPrice(null)).toBe("\u2014");
    await i18n.changeLanguage("en");
  });

  it("rounds typed amounts to the cent", () => {
    expect(parseCentsInput("0,004")).toBe(0);
    expect(parseCentsInput("0,005")).toBe(0.01);
    expect(parseCentsInput("150,1294")).toBe(150.13);
    // "150,129" could be 150 129: refused rather than guessed.
    expect(parseCentsInput("150,129")).toBeNull();
    expect(parseCentsInput("x")).toBeNull();
  });
});

describe("parseIsoDate RFC-1123 fallback", () => {
  it("reads Flask's GMT date form as a calendar day", () => {
    const date = parseIsoDate("Thu, 03 Sep 2026 00:00:00 GMT");
    expect(date && toIsoDate(date)).toBe("2026-09-03");
    expect(parseIsoDate("not a date")).toBeNull();
  });
});
