/**
 * Weekly labor plan rules: ISO weeks on calendar-day keys, the week's figures, grouping by
 * day, unfinished jobs and their carry-over links. The same cases as the web's
 * src/lib/labor/__tests__/week-plan.test.ts, plus the helpers only the app has.
 */

import {
  addDaysToDayKey,
  carriedTargets,
  countItems,
  dayRel,
  deleteNeedsConfirm,
  dowKey,
  fetchWindow,
  formatWeekRange,
  groupByDay,
  isoWeekNumber,
  isoWeekday,
  isUnfinished,
  itemsOfDays,
  presentByDay,
  reasonTally,
  statusKey,
  sundayOf,
  toggleWorker,
  unfinishedItems,
  weekDays,
  weekRel,
  weekStartOf,
} from "@/lib/labor/week-plan";
import type { WeekPlanItem } from "@/features/labor/week-plan/week-plan-types";

let seq = 0;
function item(overrides: Partial<WeekPlanItem> = {}): WeekPlanItem {
  seq += 1;
  return {
    id: `i${seq}`,
    project_id: "p1",
    date: "2026-12-14",
    position: seq,
    planned: `job ${seq}`,
    actual: null,
    status: "planned",
    reason_code: null,
    reason_note: null,
    worker_ids: [],
    unplanned: false,
    carried_from: null,
    updated_at: "2026-12-14T08:00:00+00:00",
    ...overrides,
  };
}

describe("weeks on calendar-day keys", () => {
  it("reads the ISO weekday of a day (Monday 1 … Sunday 7)", () => {
    expect(isoWeekday("2026-12-14")).toBe(1);
    expect(isoWeekday("2026-12-17")).toBe(4);
    expect(isoWeekday("2026-12-20")).toBe(7);
  });

  it("finds the Monday of any day's week, across months and years", () => {
    expect(weekStartOf("2026-12-14")).toBe("2026-12-14");
    expect(weekStartOf("2026-12-17")).toBe("2026-12-14");
    expect(weekStartOf("2026-12-20")).toBe("2026-12-14");
    expect(weekStartOf("2026-03-01")).toBe("2026-02-23");
    expect(weekStartOf("2027-01-01")).toBe("2026-12-28");
  });

  it("numbers weeks the ISO way", () => {
    expect(isoWeekNumber("2026-12-14")).toBe(51);
    expect(isoWeekNumber("2026-12-20")).toBe(51);
    expect(isoWeekNumber("2026-12-21")).toBe(52);
    // 2026 starts on a Thursday: it has 53 weeks, and 1 January is in week 1.
    expect(isoWeekNumber("2026-01-01")).toBe(1);
    expect(isoWeekNumber("2025-12-29")).toBe(1);
    expect(isoWeekNumber("2026-12-28")).toBe(53);
    expect(isoWeekNumber("2027-01-03")).toBe(53);
    expect(isoWeekNumber("2027-01-04")).toBe(1);
    // 2024-12-30 belongs to week 1 of 2025.
    expect(isoWeekNumber("2024-12-30")).toBe(1);
  });

  it("lists Monday to Saturday, and Sunday only when asked", () => {
    expect(weekDays("2026-12-14")).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
    ]);
    expect(weekDays("2026-12-14", true)).toHaveLength(7);
    expect(weekDays("2026-12-14", true)[6]).toBe("2026-12-20");
    expect(sundayOf("2026-12-28")).toBe("2027-01-03");
  });

  it("is not moved by daylight saving (a Paris week with the March change)", () => {
    // Sunday 29 March 2026: clocks go forward in Paris.
    expect(weekDays("2026-03-23", true)).toEqual([
      "2026-03-23",
      "2026-03-24",
      "2026-03-25",
      "2026-03-26",
      "2026-03-27",
      "2026-03-28",
      "2026-03-29",
    ]);
    expect(weekStartOf("2026-03-30")).toBe("2026-03-30");
    expect(isoWeekNumber("2026-03-29")).toBe(13);
    expect(isoWeekNumber("2026-03-30")).toBe(14);
  });

  it("places a day and a week against today", () => {
    expect(dayRel("2026-12-16", "2026-12-17")).toBe("past");
    expect(dayRel("2026-12-17", "2026-12-17")).toBe("today");
    expect(dayRel("2026-12-18", "2026-12-17")).toBe("future");

    expect(weekRel(weekDays("2026-12-07"), "2026-12-17")).toBe("past");
    expect(weekRel(weekDays("2026-12-14"), "2026-12-17")).toBe("current");
    expect(weekRel(weekDays("2026-12-21"), "2026-12-17")).toBe("future");
    // On the Sunday of a Monday–Saturday week, the week is over.
    expect(weekRel(weekDays("2026-12-14"), "2026-12-20")).toBe("past");
    expect(weekRel(weekDays("2026-12-14", true), "2026-12-20")).toBe("current");
  });

  it("reads the week before, the week and the week after in one call of at most 31 days", () => {
    expect(fetchWindow("2026-12-14")).toEqual({
      from: "2026-12-07",
      to: "2026-12-27",
    });
  });
});

describe("the week's figures", () => {
  it("counts each status, 'planned' as still to log", () => {
    const counts = countItems([
      item({ status: "done" }),
      item({ status: "done" }),
      item({ status: "partial" }),
      item({ status: "skipped" }),
      item({ status: "planned" }),
      item({ status: "planned" }),
      item({ status: "planned" }),
    ]);
    expect(counts).toEqual({
      done: 2,
      partial: 1,
      skipped: 1,
      todo: 3,
      total: 7,
    });
    expect(countItems([])).toEqual({
      done: 0,
      partial: 0,
      skipped: 0,
      todo: 0,
      total: 0,
    });
  });

  it("tallies the reasons of unfinished jobs only, most frequent first", () => {
    const tally = reasonTally([
      item({ status: "skipped", reason_code: "weather" }),
      item({ status: "partial", reason_code: "materials" }),
      item({ status: "skipped", reason_code: "materials" }),
      // A reason kept on a job later marked done does not count.
      item({ status: "done", reason_code: "client" }),
      item({ status: "partial", reason_code: null }),
    ]);
    expect(tally).toEqual([
      { reason: "materials", count: 2 },
      { reason: "weather", count: 1 },
    ]);
  });
});

describe("grouping by day", () => {
  it("groups the items of the shown days in each day's order", () => {
    const days = weekDays("2026-12-14");
    const a = item({ date: "2026-12-15", position: 2 });
    const b = item({ date: "2026-12-15", position: 0 });
    const c = item({ date: "2026-12-14", position: 0 });
    const sunday = item({ date: "2026-12-20" });
    const nextWeek = item({ date: "2026-12-21" });

    const byDay = groupByDay([a, b, c, sunday, nextWeek], days);
    expect(Object.keys(byDay)).toEqual(days);
    expect(byDay["2026-12-14"]).toEqual([c]);
    expect(byDay["2026-12-15"]).toEqual([b, a]);
    expect(byDay["2026-12-16"]).toEqual([]);

    expect(itemsOfDays([a, b, c, sunday, nextWeek], days)).toEqual([c, b, a]);
    expect(itemsOfDays([a, sunday], weekDays("2026-12-14", true))).toEqual([
      a,
      sunday,
    ]);
  });
});

describe("unfinished jobs and carry-over", () => {
  it("calls a job unfinished when it is partial or skipped", () => {
    expect(isUnfinished("partial")).toBe(true);
    expect(isUnfinished("skipped")).toBe(true);
    expect(isUnfinished("done")).toBe(false);
    expect(isUnfinished("planned")).toBe(false);
  });

  it("lists a week's unfinished jobs, without the ones already carried over", () => {
    const days = weekDays("2026-12-14");
    const wiring = item({
      date: "2026-12-15",
      status: "partial",
      reason_code: "drawings",
    });
    const slab = item({
      date: "2026-12-16",
      status: "skipped",
      reason_code: "weather",
    });
    const vmc = item({
      date: "2026-12-17",
      status: "skipped",
      reason_code: "materials",
    });
    const done = item({ date: "2026-12-14", status: "done" });
    const todo = item({ date: "2026-12-18" });
    // The slab was already carried to next Monday.
    const slabAgain = item({ date: "2026-12-21", carried_from: slab.id });
    const all = [wiring, slab, vmc, done, todo, slabAgain];

    expect(unfinishedItems(all, days).map((i) => i.id)).toEqual([
      wiring.id,
      vmc.id,
    ]);
    expect(carriedTargets(all).get(slab.id)).toBe(slabAgain);
    expect(carriedTargets(all).has(vmc.id)).toBe(false);
    // Nothing is unfinished in a week that has not started.
    expect(unfinishedItems(all, weekDays("2026-12-21"))).toEqual([]);
  });
});

describe("attendance, read only", () => {
  it("lists who was on site each day, once each, without unvalidated days", () => {
    const byDay = presentByDay([
      { worker_id: "w1", date: "2026-12-14", status: "validated" },
      { worker_id: "w2", date: "2026-12-14" },
      { worker_id: "w1", date: "2026-12-14" },
      { worker_id: "w3", date: "2026-12-14", status: "pending" },
      { worker_id: "w3", date: "2026-12-15", status: "pending" },
      { worker_id: "w2", date: "2026-12-16", status: null },
    ]);
    expect(byDay).toEqual({ "2026-12-14": ["w1", "w2"], "2026-12-16": ["w2"] });
    // A day with no logged attendance is unknown, not empty.
    expect(byDay["2026-12-15"]).toBeUndefined();
  });

  it("adds or removes a worker on a job, keeping the roster's order", () => {
    const roster = ["w1", "w2", "w3"];
    expect(toggleWorker(["w3"], "w1", roster)).toEqual(["w1", "w3"]);
    expect(toggleWorker(["w1", "w3"], "w3", roster)).toEqual(["w1"]);
    // A worker no longer on the roster stays, after the others.
    expect(toggleWorker(["gone"], "w2", roster)).toEqual(["w2", "gone"]);
  });
});

describe("helpers of the app", () => {
  it("steps a day key by calendar days, across months, years and leap days", () => {
    expect(addDaysToDayKey("2026-12-14", 7)).toBe("2026-12-21");
    expect(addDaysToDayKey("2026-12-28", 6)).toBe("2027-01-03");
    expect(addDaysToDayKey("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysToDayKey("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysToDayKey("2026-12-14", 0)).toBe("2026-12-14");
  });

  it("names a day's weekday message key", () => {
    expect(weekDays("2026-12-14", true).map(dowKey)).toEqual([
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
      "sat",
      "sun",
    ]);
  });

  it("names the figure a status counts in", () => {
    expect(statusKey("planned")).toBe("todo");
    expect(statusKey("done")).toBe("done");
    expect(statusKey("partial")).toBe("partial");
    expect(statusKey("skipped")).toBe("skipped");
  });

  it("asks before deleting a job only once something was logged on it", () => {
    expect(deleteNeedsConfirm(item())).toBe(false);
    expect(deleteNeedsConfirm(item({ actual: "" }))).toBe(false);
    expect(deleteNeedsConfirm(item({ actual: "half the wall" }))).toBe(true);
    expect(deleteNeedsConfirm(item({ status: "done" }))).toBe(true);
    expect(deleteNeedsConfirm(item({ status: "skipped" }))).toBe(true);
  });

  it("writes a week's range with one year, or two when the week crosses years", () => {
    expect(formatWeekRange("2026-12-14", "2026-12-19")).toBe(
      "14/12 – 19/12/2026",
    );
    expect(formatWeekRange("2026-12-28", "2027-01-02")).toBe(
      "28/12/2026 – 02/01/2027",
    );
  });
});
