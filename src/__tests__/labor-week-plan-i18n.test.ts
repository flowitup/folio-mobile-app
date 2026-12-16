import i18n from "../i18n";
import en from "../i18n/locales/en.json";
import fr from "../i18n/locales/fr.json";
import vi from "../i18n/locales/vi.json";
import { WEEK_PLAN_REASONS } from "@/features/labor/week-plan/week-plan-types";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));

/**
 * The weekly plan's words are the web's (src/messages, block labor.weekPlan), rewritten for
 * i18next: {{value}} placeholders and one key per plural form. These cases catch a message
 * left in the web's syntax and a plural that does not agree.
 */
function strings(value: unknown, prefix = ""): [string, string][] {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as object).flatMap(([key, child]) =>
    strings(child, prefix ? `${prefix}.${key}` : key),
  );
}

const LOCALES = [
  ["vi", vi],
  ["fr", fr],
  ["en", en],
] as const;

describe("weekly plan · messages", () => {
  it.each(LOCALES)("%s names the segment", (_lng, locale) => {
    expect(locale.labor.segments.weekPlan.trim()).not.toBe("");
    expect(Object.keys(locale.labor.segments)).toEqual([
      "overview",
      "calendar",
      "weekPlan",
      "workers",
      "payments",
    ]);
  });

  it.each(LOCALES)(
    "%s has no message left in the web's syntax",
    (_lng, locale) => {
      const offenders = strings(locale.labor.weekPlan).filter(
        ([, text]) =>
          // ICU plural / select, "#" standing for the count, or a {single} brace.
          /\b(plural|select)\s*,/.test(text) ||
          /(^|[^{]){[^{}]*}(?!})/.test(text) ||
          /(^|\s)#(\s|$)/.test(text),
      );
      expect(offenders).toEqual([]);
    },
  );

  it.each(LOCALES)(
    "%s fills every placeholder the screen passes",
    (lng, locale) => {
      const t = i18n.getFixedT(lng);
      const values = {
        count: 2,
        total: 2,
        week: 51,
        day: "D",
        date: "17/12",
        from: "14/12",
        to: "19/12",
        fromDay: "A",
        toDay: "B",
        task: "T",
        names: "N",
        index: 1,
        done: 1,
        partial: 0,
        skipped: 0,
        todo: 1,
      };
      const keys = new Set(
        strings(locale.labor.weekPlan).map(([key]) =>
          key.replace(/_(zero|one|other)$/, ""),
        ),
      );
      const unfilled = [...keys].filter((key) =>
        /{{|}}/.test(t(`labor.weekPlan.${key}`, values)),
      );
      expect(unfilled).toEqual([]);
    },
  );

  it.each(LOCALES)("%s words every result and every reason", (_lng, locale) => {
    const plan = locale.labor.weekPlan;
    expect(Object.keys(plan.status)).toEqual(
      expect.arrayContaining(["done", "partial", "skipped", "todo"]),
    );
    for (const reason of WEEK_PLAN_REASONS)
      expect(plan.reason[reason].trim()).not.toBe("");
    expect(Object.keys(plan.dow.long)).toEqual([
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
      "sat",
      "sun",
    ]);
    expect(Object.keys(plan.dow.short)).toEqual(Object.keys(plan.dow.long));
  });

  it("agrees the plurals in English and French, and says 'no job' for zero", () => {
    const en = i18n.getFixedT("en");
    const fr = i18n.getFixedT("fr");
    const vi = i18n.getFixedT("vi");

    expect(en("labor.weekPlan.rail.carry", { count: 1, week: 52 })).toBe(
      "Carry 1 job to week 52",
    );
    expect(en("labor.weekPlan.rail.carry", { count: 3, week: 52 })).toBe(
      "Carry 3 jobs to week 52",
    );
    expect(fr("labor.weekPlan.rail.carry", { count: 1, week: 52 })).toBe(
      "Reporter 1 tâche à la semaine 52",
    );
    expect(fr("labor.weekPlan.rail.carry", { count: 3, week: 52 })).toBe(
      "Reporter 3 tâches à la semaine 52",
    );
    expect(vi("labor.weekPlan.rail.carry", { count: 3, week: 52 })).toBe(
      "Chuyển 3 việc dở sang tuần 52",
    );

    expect(en("labor.weekPlan.rail.nextWeekPlanned", { count: 0 })).toBe(
      "No jobs planned",
    );
    expect(en("labor.weekPlan.rail.nextWeekPlanned", { count: 1 })).toBe(
      "1 job planned",
    );
    expect(fr("labor.weekPlan.rail.nextWeekPlanned", { count: 0 })).toBe(
      "Aucune tâche prévue",
    );
    expect(fr("labor.weekPlan.rail.nextWeekPlanned", { count: 2 })).toBe(
      "2 tâches prévues",
    );
    expect(vi("labor.weekPlan.rail.nextWeekPlanned", { count: 0 })).toBe(
      "0 việc dự kiến",
    );

    expect(en("labor.weekPlan.attendance.present", { count: 1 })).toBe(
      "1 worker on site",
    );
    expect(fr("labor.weekPlan.attendance.present", { count: 2 })).toBe(
      "2 ouvriers présents",
    );
    expect(vi("labor.weekPlan.attendance.present", { count: 2 })).toBe(
      "2 thợ có mặt",
    );
  });
});
