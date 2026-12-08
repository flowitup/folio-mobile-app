import i18n from "@/i18n";
import { NO_VALUE } from "@/lib/format/money";

const LOCALE_TAG: Record<string, string> = {
  en: "en-GB",
  fr: "fr-FR",
  vi: "vi-VN",
};

/**
 * BCP-47 tag of the active UI language (en-GB / fr-FR / vi-VN). Only for words (month and
 * weekday names, which stay in the UI language) and for the native date picker; digits and
 * separators of a date never depend on it (C6).
 */
export function localeTag(): string {
  return LOCALE_TAG[i18n.language] ?? "en-GB";
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * C6 (owner card 6, case table L1-3): the one date form, in every language: "07/12/2026".
 * Written by hand, never by `Intl`, like the amounts in money.ts.
 */
function dayMonthYear(year: number, month: number, day: number): string {
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

/**
 * `YYYY-MM-DD` → local Date at midnight, or null when unparsable. Also accepts the RFC-1123
 * form Flask emits for bare `date` fields (`Thu, 03 Sep 2026 00:00:00 GMT`), read as a UTC day.
 */
export function parseIsoDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (match)
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate(),
  );
}

/** Date → `YYYY-MM-DD` using local calendar fields (never UTC, avoids off-by-one across midnight). */
export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Europe/Paris year / month / day formatters; one field each so no locale order or separator is parsed. */
let parisFields: Intl.DateTimeFormat[] | null = null;

/**
 * `YYYY-MM-DD` of the Europe/Paris calendar day holding the ISO timestamp, as the web groups photos
 * (a `22:30Z` capture is the next day in Paris). Falls back to the timestamp's own date prefix.
 */
export function parisDayKey(iso: string): string {
  // `2026-10-09T19:37:13.433392+00:00` (Python's isoformat): fractional seconds cut to milliseconds,
  // which every JS engine parses; no offset means UTC.
  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})?$/.exec(
      iso,
    );
  const date = new Date(
    match
      ? `${match[1]}${match[2] ? `.${match[2].slice(0, 3).padEnd(3, "0")}` : ""}${match[3] ?? "Z"}`
      : iso,
  );
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  try {
    parisFields ??= (["year", "month", "day"] as const).map(
      (field) =>
        new Intl.DateTimeFormat("en-US", {
          timeZone: "Europe/Paris",
          [field]: field === "year" ? "numeric" : "2-digit",
        }),
    );
    const key = parisFields.map((f) => f.format(date)).join("-");
    if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return key;
  } catch {
    // No time zone support in this Intl: keep the timestamp's own day.
  }
  return iso.slice(0, 10);
}

/**
 * A calendar day (`YYYY-MM-DD`, or the RFC-1123 form of a bare date) as `07/12/2026` (case table
 * "Date in a table"). Null or unreadable gives "—".
 */
export function formatDate(iso: string | null | undefined): string {
  const date = parseIsoDate(iso);
  if (!date) return NO_VALUE;
  return dayMonthYear(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * `YYYY-MM-DD` → `07/12`: a date shown under the header of its own month (case table "Date
 * under a month header"). Outside its month a date needs formatDate (see formatDateInMonth).
 * Null or unreadable gives "—".
 */
export function formatDayMonth(iso: string | null | undefined): string {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  return match ? `${match[3]}/${match[2]}` : NO_VALUE;
}

/**
 * A date under the header of `month` (`YYYY-MM`): `04/12` inside that month, the full
 * `28/11/2026` outside it (the row then carries its period tag).
 */
export function formatDateInMonth(
  iso: string | null | undefined,
  month: string,
): string {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!match) return formatDate(iso);
  return `${match[1]}-${match[2]}` === month.slice(0, 7)
    ? formatDayMonth(iso)
    : formatDate(iso);
}

/**
 * Today and near days (case table): the weekday in the UI language, then day/month without
 * zeros: "Thứ Ba 8/12", "Mardi 8/12", "Tuesday 8/12". `tag` defaults to the UI language.
 * Null or unreadable gives "—".
 */
export function formatNearDay(
  iso: string | null | undefined,
  tag: string = localeTag(),
): string {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!match) return NO_VALUE;
  const [y, m, d] = match.slice(1).map(Number);
  const weekday = new Intl.DateTimeFormat(tag, { weekday: "long" }).format(
    new Date(y, m - 1, d),
  );
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${d}/${m}`;
}

/** Calendar fields of an instant: the device's, or (tests only) those of `timeZone`. */
function instantFields(
  date: Date,
  timeZone?: string,
): { year: number; month: number; day: number; hour: number; minute: number } {
  if (!timeZone)
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
    };
  // One numeric field per formatter, so no locale order or separator is ever parsed.
  const field = (options: Intl.DateTimeFormatOptions) =>
    Number(
      new Intl.DateTimeFormat("en-US", { timeZone, ...options }).format(date),
    );
  return {
    year: field({ year: "numeric" }),
    month: field({ month: "numeric" }),
    day: field({ day: "numeric" }),
    hour: field({ hour: "numeric", hourCycle: "h23" }),
    minute: field({ minute: "numeric" }),
  };
}

/**
 * Date of an API timestamp: naive UTC (`2026-10-09T18:04:43.480832`), `…+00:00` or RFC-1123. No
 * offset means UTC; fractional seconds are cut to milliseconds, which every JS engine parses.
 */
function parseInstant(iso: string): Date {
  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})?$/.exec(
      iso,
    );
  return new Date(
    match
      ? `${match[1]}${match[2] ? `.${match[2].slice(0, 3).padEnd(3, "0")}` : ""}${match[3] ?? "Z"}`
      : iso,
  );
}

/**
 * Human date of an API timestamp in the device time zone (`timeZone` only for tests). Takes naive UTC
 * (`2026-10-09T18:04:43.480832`), `…+00:00` and `Fri, 09 Oct 2026 18:04:43 GMT`; formatDate would show
 * the UTC day, a day early for an evening upload in Vietnam. A bare `YYYY-MM-DD` stays a calendar day.
 */
export function formatInstant(
  iso: string | null | undefined,
  timeZone?: string,
): string {
  if (!iso || /^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatDate(iso);
  const date = parseInstant(iso);
  if (Number.isNaN(date.getTime())) return formatDate(iso);
  const f = instantFields(date, timeZone);
  return dayMonthYear(f.year, f.month, f.day);
}

/**
 * Day and time of an API timestamp in the device time zone (`timeZone` only for tests), for "who
 * changed it, when" lines: `20/11/2026 14:32`, as the web's formatDateTime. Same inputs as
 * formatInstant; a bare `YYYY-MM-DD` stays a calendar day.
 */
export function formatInstantDateTime(
  iso: string | null | undefined,
  timeZone?: string,
): string {
  if (!iso || /^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatDate(iso);
  const date = parseInstant(iso);
  if (Number.isNaN(date.getTime())) return formatDate(iso);
  const f = instantFields(date, timeZone);
  return `${dayMonthYear(f.year, f.month, f.day)} ${pad2(f.hour)}:${pad2(f.minute)}`;
}

/**
 * `YYYY-MM-DD` of the device's calendar day holding an API timestamp (naive UTC, `…+00:00` or
 * RFC-1123), for grouping by day: slicing the string gives the UTC day, so a note written at 00:30
 * in Paris would sit under the day before. Falls back to the timestamp's own date prefix.
 */
export function localDayKey(iso: string): string {
  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})?$/.exec(
      iso,
    );
  const date = new Date(
    match
      ? `${match[1]}${match[2] ? `.${match[2].slice(0, 3).padEnd(3, "0")}` : ""}${match[3] ?? "Z"}`
      : iso,
  );
  return Number.isNaN(date.getTime()) ? iso.slice(0, 10) : toIsoDate(date);
}

/*
 * Month names are words: they stay in the UI language (po.md §5, exempt from C6), so these
 * keep `Intl` for the name only.
 */

/** `YYYY-MM` → `septembre 2026`, `tháng 9 năm 2026`, `September 2026`. */
export function formatMonth(month: string): string {
  const date = parseIsoDate(`${month}-01`);
  if (!date) return month;
  return new Intl.DateTimeFormat(localeTag(), {
    month: "long",
    year: "numeric",
  }).format(date);
}

/** `YYYY-MM` → the month's name alone, for a sentence: `décembre`, `December`, `tháng 12`. */
export function formatMonthName(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(localeTag(), { month: "long" }).format(
    new Date(y, m - 1, 1),
  );
}

/** `YYYY-MM` → short month name (`Thg 9`, `sept.`, `Sep`). */
export function formatMonthShort(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(localeTag(), { month: "short" }).format(
    new Date(y, m - 1, 1),
  );
}

/** `YYYY-MM` → short month and year, first letter capitalised: `Sept 2026`, `Thg 9 2026`. */
export function formatMonthShortYear(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const label = new Intl.DateTimeFormat(localeTag(), {
    month: "short",
    year: "numeric",
  }).format(new Date(y, m - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Upper-cases the first letter only. The `capitalize` text style upper-cases every word, which
 * turns vi "tháng 9 năm 2026" into "Tháng 9 Năm 2026".
 */
export function capitalizeFirst(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

/** `YYYY-MM` shifted by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function currentMonth(): string {
  return toIsoDate(new Date()).slice(0, 7);
}

/**
 * `YYYY-MM-DD` of today in Paris: the business's day. The overview and the expenses tab
 * take "this month" from it, as the web dashboard does, so a phone set to Vietnam time
 * does not show November on the evening of 31 October.
 */
export function businessToday(): string {
  return parisDayKey(new Date().toISOString());
}
