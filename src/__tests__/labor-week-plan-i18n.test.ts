import i18n from "../i18n";
import en from "../i18n/locales/en.json";
import fr from "../i18n/locales/fr.json";
import vi from "../i18n/locales/vi.json";
import {
  WEEK_PLAN_RATINGS,
  WEEK_PLAN_REASONS,
} from "@/features/labor/week-plan/week-plan-types";
import { WEEK_PLAN_DEFAULT_GROUPS } from "@/lib/labor/week-plan";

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
        done: 1,
        week: 51,
        day: "D",
        date: "17/12",
        task: "T",
        names: "N",
        titles: "A, B",
        planned: 2,
        actual: 1,
        unit: "m²",
        qty: "3/5",
        reason: "R",
        rating: "X",
        label: "3/5",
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

  it.each(LOCALES)("%s words every rating and every reason", (_lng, locale) => {
    const plan = locale.labor.weekPlan;
    for (const status of ["unrated", ...WEEK_PLAN_RATINGS] as const)
      expect(plan.status[status].trim()).not.toBe("");
    for (const reason of WEEK_PLAN_REASONS) {
      expect(plan.reason[reason].trim()).not.toBe("");
      // The reason as it reads inside the "late" sentence.
      expect(plan.reasonInline[reason].trim()).not.toBe("");
    }
    for (const group of WEEK_PLAN_DEFAULT_GROUPS)
      expect(plan.group[group].trim()).not.toBe("");
    const week = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    expect(Object.keys(plan.dow.long)).toEqual(week);
    expect(Object.keys(plan.dow.short)).toEqual(week);
    expect(Object.keys(plan.dow.inline)).toEqual(week);
  });

  it.each(LOCALES)("%s has nothing left of the web's print", (_lng, locale) => {
    const plan = locale.labor.weekPlan as Record<string, unknown>;
    for (const key of ["print", "printView", "printSheet", "viewMode"])
      expect(plan[key]).toBeUndefined();
  });

  it("has the same keys in the three languages", () => {
    const keys = (locale: unknown) =>
      strings(locale)
        .map(([key]) => key)
        .sort();
    expect(keys(fr.labor.weekPlan)).toEqual(keys(vi.labor.weekPlan));
    expect(keys(en.labor.weekPlan)).toEqual(keys(vi.labor.weekPlan));
  });

  it("writes the four ratings and the late sentence as the owner asked, in Vietnamese", () => {
    const t = i18n.getFixedT("vi");
    expect(
      WEEK_PLAN_RATINGS.map((rating) => t(`labor.weekPlan.status.${rating}`)),
    ).toEqual(["Đạt yêu cầu", "Tạm được", "Chưa đạt", "Không làm"]);
    expect(t("labor.weekPlan.owner.title")).toBe("Việc của tôi");
    expect(t("labor.weekPlan.task.addDay")).toBe("Thêm ngày");
    expect(
      t("labor.weekPlan.delay.labelReason", {
        day: t("labor.weekPlan.dow.inline.wed"),
        qty: "3/5 cửa",
        reason: t("labor.weekPlan.reasonInline.materials"),
      }),
    ).toBe("Trễ so với dự tính: thứ 4 mới 3/5 cửa, thiếu vật tư");
  });

  it("agrees the plurals in English and French", () => {
    const en = i18n.getFixedT("en");
    const fr = i18n.getFixedT("fr");
    const vi = i18n.getFixedT("vi");

    expect(en("labor.weekPlan.summary.delayed", { count: 1 })).toBe(
      "1 task behind plan",
    );
    expect(en("labor.weekPlan.summary.delayed", { count: 3 })).toBe(
      "3 tasks behind plan",
    );
    expect(fr("labor.weekPlan.task.days", { count: 1 })).toBe("1 jour");
    expect(fr("labor.weekPlan.task.days", { count: 3 })).toBe("3 jours");
    expect(vi("labor.weekPlan.task.days", { count: 3 })).toBe("3 ngày");
    expect(en("labor.weekPlan.addDay.push", { count: 1 })).toBe(
      "Push the other",
    );
    expect(en("labor.weekPlan.addDay.push", { count: 2 })).toBe(
      "Push the others",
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

  it("names the summary's filter: 'Bỏ lọc', and how many tasks are left", () => {
    const tVi = i18n.getFixedT("vi");
    expect(tVi("labor.weekPlan.filter.clear")).toBe("Bỏ lọc");
    expect(tVi("labor.weekPlan.filter.count", { count: 2 })).toBe("2 việc");
    expect(tVi("labor.weekPlan.filter.unit", { unit: "m²" })).toBe(
      "Đơn vị: m²",
    );
    const tEn = i18n.getFixedT("en");
    expect(tEn("labor.weekPlan.filter.count", { count: 1 })).toBe("1 task");
    expect(tEn("labor.weekPlan.filter.count", { count: 0 })).toBe("0 tasks");
    const tFr = i18n.getFixedT("fr");
    expect(tFr("labor.weekPlan.filter.count", { count: 1 })).toBe("1 tâche");
    expect(tFr("labor.weekPlan.filter.count", { count: 2 })).toBe("2 tâches");
    for (const locale of [vi, fr, en])
      expect(Object.keys(locale.labor.weekPlan.filter)).toEqual(
        Object.keys(vi.labor.weekPlan.filter),
      );
  });
});
