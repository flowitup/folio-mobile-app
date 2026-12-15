import {
  SUNDAY_PREFS_MAX_WEEKS,
  parseSundayPrefs,
  serializeSundayPrefs,
  sundayPrefsKey,
} from "@/features/labor/week-plan/sunday-prefs";
import { addDaysToDayKey } from "@/lib/labor/week-plan";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));

/**
 * "Làm cả Chủ nhật" is remembered on the phone, per project and per week (the plan API keeps
 * jobs, not week settings).
 */
describe("weekly plan · Sunday remembered on the phone", () => {
  it("keeps one entry per project, under a key the secure store accepts", () => {
    expect(sundayPrefsKey("p1")).toBe("folio.week-plan.sunday.p1");
    expect(sundayPrefsKey("0b8c6c1e-2f4a-4c57-9d3e-1a2b3c4d5e6f")).toBe(
      "folio.week-plan.sunday.0b8c6c1e-2f4a-4c57-9d3e-1a2b3c4d5e6f",
    );
    expect(sundayPrefsKey("a/b c:d")).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(sundayPrefsKey("p1")).not.toBe(sundayPrefsKey("p2"));
  });

  it("reads back what it wrote", () => {
    const prefs = { "2026-12-14": true, "2026-12-21": false };
    expect(parseSundayPrefs(serializeSundayPrefs(prefs))).toEqual(prefs);
  });

  it("reads nothing from an absent, broken or foreign value", () => {
    expect(parseSundayPrefs(null)).toEqual({});
    expect(parseSundayPrefs(undefined)).toEqual({});
    expect(parseSundayPrefs("")).toEqual({});
    expect(parseSundayPrefs("not json")).toEqual({});
    expect(parseSundayPrefs("[true]")).toEqual({});
    expect(parseSundayPrefs("null")).toEqual({});
    expect(
      parseSundayPrefs(
        JSON.stringify({
          "2026-12-14": true,
          "2026-12-21": "yes",
          week51: true,
        }),
      ),
    ).toEqual({ "2026-12-14": true });
  });

  it("keeps the most recent weeks only", () => {
    const prefs = Object.fromEntries(
      Array.from({ length: SUNDAY_PREFS_MAX_WEEKS + 10 }, (_, index) => [
        addDaysToDayKey("2026-01-05", index * 7),
        index % 2 === 0,
      ]),
    );
    const kept = parseSundayPrefs(serializeSundayPrefs(prefs));
    const weeks = Object.keys(kept).sort();

    expect(weeks).toHaveLength(SUNDAY_PREFS_MAX_WEEKS);
    // The ten oldest weeks are the ones dropped.
    expect(weeks[0]).toBe(addDaysToDayKey("2026-01-05", 10 * 7));
    expect(weeks[weeks.length - 1]).toBe(
      addDaysToDayKey("2026-01-05", (SUNDAY_PREFS_MAX_WEEKS + 9) * 7),
    );
    for (const week of weeks) expect(kept[week]).toBe(prefs[week]);
  });
});
