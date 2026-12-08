/**
 * C6 (owner card 6): one number and date format in VI, FR and EN, the case table L1-3 of
 * design-proposal-v2 §5 (sprint-3 po.md §5). format-golden.json is the web's file
 * (folio-front-end src/lib/utils/format-golden.json) with identical bytes: the same cases and
 * the same expected strings, compared character by character on both platforms.
 */
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";

import i18n from "../i18n";
import {
  compactAmount,
  formatDelta,
} from "../features/dashboard/overview-cards";
import {
  formatDate,
  formatDateInMonth,
  formatDayMonth,
  formatInstant,
  formatInstantDateTime,
  formatMonth,
  formatNearDay,
} from "../lib/format/date";
import golden from "../lib/format/format-golden.json";
import {
  formatAmountInput,
  formatCount,
  formatDecimal,
  formatMoney,
  formatMoneyCompact,
  formatNumber,
  formatPercent,
  formatQuantity,
  formatRate,
  formatShare,
  formatUnitPrice,
  splitMoney,
  type NumberInput,
} from "../lib/format/money";
import { eventTime } from "../lib/notifications/event-time";

/** The checksum both dev reports carry (web-b.md, mobile-b.md): a change here is a change on both platforms. */
const GOLDEN_SHA256 =
  "72097492b768c688ca4709807dff9f470d2a492c6550ec05095b4be6fd78f76f";

// The characters the format turns on, by code point so the test reads plainly.
const NNBSP = String.fromCharCode(0x202f); // between groups of three digits
const NBSP = String.fromCharCode(0x00a0); // before "€", "%" and "k€"
const MINUS = String.fromCharCode(0x2212); // minus sign
const DASH = String.fromCharCode(0x2014); // nothing to show
/** "1 234,50 €" written with "_" for U+202F, "~" for U+00A0 and "-" for U+2212. */
const c6 = (text: string) =>
  text.replace(/_/g, NNBSP).replace(/~/g, NBSP).replace(/-/g, MINUS);

type GoldenCase = {
  in: unknown;
  out: string | string[];
  lang?: string;
  why?: string;
};

/** One runner per kind, as in the web's format-golden.test.ts. */
const RUNNERS: Record<string, (c: GoldenCase) => string | string[]> = {
  money: (c) => formatMoney(c.in as NumberInput),
  moneySplit: (c) => {
    const { main, rest } = splitMoney(c.in as NumberInput);
    return [main, rest];
  },
  moneyCompact: (c) => formatMoneyCompact(c.in as NumberInput),
  unitPrice: (c) => formatUnitPrice(c.in as NumberInput),
  percent: (c) => formatPercent(c.in as NumberInput),
  percentChange: (c) => formatPercent(c.in as NumberInput, { signed: true }),
  share: (c) => formatShare(c.in as NumberInput),
  rate: (c) => formatRate(c.in as NumberInput),
  count: (c) => formatCount(c.in as NumberInput),
  quantity: (c) => formatQuantity(c.in as NumberInput),
  date: (c) => formatDate(c.in as string | null),
  dayMonth: (c) => formatDayMonth(c.in as string),
  dateInMonth: (c) => {
    const [date, month] = c.in as [string, string];
    return formatDateInMonth(date, month);
  },
  // The weekday follows the UI language: the test switches to the case's `lang` first.
  nearDay: (c) => formatNearDay(c.in as string),
};

/** Names the invisible and look-alike characters, so a failure shows which one is wrong. */
const show = (s: string | string[]): string =>
  (Array.isArray(s) ? s.join(" | ") : s)
    .replace(/\u202f/g, "[NNBSP]")
    .replace(/\u00a0/g, "[NBSP]")
    .replace(/\u2212/g, "[MINUS]")
    .replace(/\u2014/g, "[DASH]")
    .replace(/ /g, "[SP]");

const cases = golden.cases as unknown as Record<string, GoldenCase[]>;
const LANGUAGES = ["vi", "fr", "en"] as const;

afterAll(async () => {
  await i18n.changeLanguage("vi");
});

describe("format-golden.json (C6, the web's file)", () => {
  it("has the web's bytes", () => {
    const bytes = readFileSync(
      join(__dirname, "../lib/format/format-golden.json"),
    );
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(
      GOLDEN_SHA256,
    );
  });

  it("has a runner for every kind, so no case is skipped", () => {
    expect(Object.keys(cases).sort()).toEqual(Object.keys(RUNNERS).sort());
  });

  it("holds the plan's cases (plan §4.4)", () => {
    expect(cases.money.map((c) => c.in)).toEqual(
      expect.arrayContaining([0, 0.5, 1234.5, 90775.7, -3684.6, 1061000, null]),
    );
    expect(cases.date.map((c) => c.in)).toContain("2026-12-07");
  });

  describe.each(LANGUAGES)("with the UI in %s", (lang) => {
    beforeAll(async () => {
      await i18n.changeLanguage(lang);
    });

    for (const kind of Object.keys(cases).filter((k) => k !== "nearDay")) {
      it(`${kind}: every case, character by character`, () => {
        const list = cases[kind];
        expect(list.map((c) => show(RUNNERS[kind](c)))).toEqual(
          list.map((c) => show(c.out)),
        );
      });
    }
  });

  it("nearDay: the weekday in the language given", async () => {
    for (const c of cases.nearDay) {
      await i18n.changeLanguage(c.lang ?? "vi");
      expect(show(RUNNERS.nearDay(c))).toBe(show(c.out));
    }
  });

  it("writes no plain space, no hyphen-minus and no dot in any amount, percent or count", () => {
    const numeric = [
      "money",
      "moneyCompact",
      "unitPrice",
      "percent",
      "percentChange",
      "share",
      "rate",
      "count",
      "quantity",
    ];
    for (const kind of numeric)
      for (const c of cases[kind])
        expect(RUNNERS[kind](c) as string).not.toMatch(/[ .\-]/);
  });
});

describe("rounding: the digits Intl gave before C6, so no call site moves a cent", () => {
  /** Intl fr-FR as the app used it, with the C6 minus; "-0,00" is the one case C6 changes on purpose. */
  const intl = (options: Intl.NumberFormatOptions) => {
    const format = new Intl.NumberFormat("fr-FR", options);
    return (value: number) => format.format(value).replace(/-/g, MINUS);
  };
  const values: number[] = [];
  let seed = 98;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 3000; i += 1) {
    const scale = 10 ** Math.floor(next() * 8);
    const decimals = Math.floor(next() * 7);
    const value = Number((next() * scale).toFixed(decimals));
    values.push(next() < 0.3 ? -value : value);
  }

  it("money, unit prices and quantities match Intl fr-FR on 3 000 seeded values", () => {
    const money = intl({ style: "currency", currency: "EUR" });
    const unit = intl({
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    });
    const quantity = intl({ maximumFractionDigits: 3 });
    for (const value of values) {
      if (Math.round(Math.abs(value) * 100) === 0) continue;
      expect(formatMoney(value)).toBe(money(value));
      expect(formatUnitPrice(value)).toBe(unit(value));
      if (Math.round(Math.abs(value) * 1000) !== 0)
        expect(formatQuantity(value)).toBe(quantity(value));
    }
  });

  it("rounds the stored value once, half away from zero", () => {
    // 1.005 is 1.00499… in binary; Intl rounded its shortest form "1.005" up, and so do we.
    expect(formatMoney(1.005)).toBe(c6("1,01~€"));
    expect(formatMoney(-1.005)).toBe(c6("-1,01~€"));
    expect(formatMoney(0.125)).toBe(c6("0,13~€"));
    expect(formatMoney(149.99 - 100.33)).toBe(c6("49,66~€"));
    expect(formatMoney(0.1 + 0.2)).toBe(c6("0,30~€"));
    expect(formatMoney(1e-7)).toBe(c6("0,00~€"));
    expect(formatDecimal(1e21, 0, 0)).toBe(
      c6("1_000_000_000_000_000_000_000"),
    );
    expect(formatNumber(-0.0001, 2)).toBe("0");
  });
});

describe("where the format shows on the phone", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("vi");
  });

  it("Android R4: the hero splits a grouped French amount", async () => {
    await i18n.changeLanguage("fr");
    expect(splitMoney(50740.28)).toEqual({
      main: c6("50_740"),
      rest: c6(",28~€"),
    });
    const { main, rest } = splitMoney(90775.7);
    expect(main + rest).toBe(formatMoney(90775.7));
  });

  it("the overview's change and chart labels come from the module", () => {
    expect(formatDelta(752)).toBe(c6("+752~%"));
    expect(formatDelta(-56)).toBe(c6("-56~%"));
    expect(formatDelta(1234)).toBe(c6("+1_234~%"));
    expect(formatDelta(null)).toBe(DASH);
    expect(compactAmount(15000)).toBe(c6("15,0~k€"));
    expect(compactAmount(1500000)).toBe(c6("1_500,0~k€"));
  });

  it("loading or unreadable: a dash, never an invented 0,00 €", () => {
    for (const value of [null, undefined, "", "abc", Number.NaN, Infinity]) {
      expect(formatMoney(value)).toBe(DASH);
      expect(formatNumber(value)).toBe(DASH);
      expect(formatPercent(value)).toBe(DASH);
      expect(formatMoneyCompact(value)).toBe(DASH);
      expect(formatShare(value)).toBe(DASH);
    }
    expect(splitMoney(undefined)).toEqual({ main: DASH, rest: "" });
    expect(formatDate("not a date")).toBe(DASH);
    expect(formatDayMonth(undefined)).toBe(DASH);
    expect(formatNearDay(null)).toBe(DASH);
    expect(formatInstant(null)).toBe(DASH);
    expect(formatInstantDateTime(undefined)).toBe(DASH);
  });

  it("a bare date from Flask (RFC-1123) reads like an ISO day", () => {
    expect(formatDate("Thu, 03 Sep 2026 00:00:00 GMT")).toBe("03/09/2026");
    expect(formatDateInMonth("2026-12-04", "2026-12-01")).toBe("04/12");
  });

  it("rates as entered keep their decimals (VAT chips of the billing form)", () => {
    expect(formatRate(20)).toBe(c6("20~%"));
    expect(formatRate(5.5)).toBe(c6("5,5~%"));
    expect(formatRate(8.125)).toBe(c6("8,13~%"));
  });

  it("timestamps read as dd/MM/yyyy and dd/MM/yyyy HH:mm, like the web", () => {
    expect(
      formatInstant("2026-10-09T18:04:43.480832", "Asia/Ho_Chi_Minh"),
    ).toBe("10/10/2026");
    expect(
      formatInstantDateTime("2026-11-20T13:32:00+00:00", "Europe/Paris"),
    ).toBe("20/11/2026 14:32");
    expect(formatInstantDateTime("2026-11-20T00:05:00Z", "UTC")).toBe(
      "20/11/2026 00:05",
    );
  });

  it("the bell gives the full date for an entry older than yesterday", () => {
    const now = new Date(2026, 11, 8, 18, 30);
    const older = eventTime(new Date(2026, 9, 2, 8, 0).toISOString(), now);
    expect(older).toEqual({ day: "date", date: "02/10/2026" });
  });

  it("typing is exempt: a field pre-fills with the UI language's decimal mark, no grouping", async () => {
    expect(formatAmountInput(1425)).toBe("1425");
    expect(formatAmountInput(1234.5)).toBe("1234,5");
    await i18n.changeLanguage("en");
    expect(formatAmountInput(1234.5)).toBe("1234.5");
  });

  it("month names stay words in the UI language (exempt)", async () => {
    await i18n.changeLanguage("fr");
    expect(formatMonth("2026-12")).toBe("décembre 2026");
    await i18n.changeLanguage("en");
    expect(formatMonth("2026-12")).toBe("December 2026");
  });
});
