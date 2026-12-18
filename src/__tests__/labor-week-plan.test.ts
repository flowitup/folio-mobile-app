/**
 * Weekly labor plan rules (v2): ISO weeks on calendar-day keys, a task's
 * total over its days, the star, the "late" label, and the week's figures.
 */

import {
  NO_WEEK_FILTER,
  SWIPE_DAY_MIN_DX,
  addDaysToDayKey,
  applyWeekFilter,
  dayHasRecord,
  dayRel,
  dayUnitTotals,
  defaultDay,
  deleteNeedsConfirm,
  delayInfo,
  dowKey,
  entryOn,
  fetchWindow,
  formatWeekRange,
  groupColor,
  groupOptions,
  isDefaultGroup,
  isOverPlan,
  isWeekFilterActive,
  isoWeekNumber,
  isoWeekday,
  nextDayToAdd,
  parseQty,
  presentByDay,
  progressRatio,
  siteTasksOnDay,
  stepDay,
  stepQty,
  swipeDayStep,
  sundayOf,
  taskDays,
  tasksOfWeek,
  tasksOnDay,
  toggleWeekFilter,
  toggleWorker,
  totalActual,
  unitKey,
  weekDays,
  weekRel,
  weekStartOf,
  weekSummary,
} from "@/lib/labor/week-plan";
import type {
  WeekPlanEntry,
  WeekPlanItem,
} from "@/features/labor/week-plan/week-plan-types";

const MON = "2026-12-14";
const TUE = "2026-12-15";
const WED = "2026-12-16";
const THU = "2026-12-17";
const FRI = "2026-12-18";
const SAT = "2026-12-19";
const WEEK = [MON, TUE, WED, THU, FRI, SAT];

let seq = 0;

/** Days of a task as `[date, quantity?, reason?]`. */
function entries(
  ...days: [string, (number | null)?, WeekPlanEntry["reason_code"]?][]
): WeekPlanEntry[] {
  return days.map(([date, qty_actual = null, reason_code = null]) => ({
    id: `e-${++seq}`,
    date,
    qty_actual,
    reason_code,
    reason_note: null,
    note: null,
  }));
}

function task(overrides: Partial<WeekPlanItem> = {}): WeekPlanItem {
  const days = overrides.entries ?? entries([MON]);
  return {
    id: `t-${++seq}`,
    project_id: "p1",
    title: "Lắp cửa",
    kind: "site",
    group: null,
    start_date: days[0].date,
    planned_days: null,
    qty_planned: null,
    unit: null,
    worker_ids: [],
    status: "unrated",
    reason_code: null,
    reason_note: null,
    position: 0,
    updated_at: "2026-12-14T08:00:00Z",
    ...overrides,
    entries: days,
  };
}

/** The spec's example: 5 doors foreseen in 2 days; a third day was added and only 3 are done. */
function lateDoors(overrides: Partial<WeekPlanItem> = {}): WeekPlanItem {
  return task({
    planned_days: 2,
    qty_planned: 5,
    unit: "cửa",
    entries: entries([MON, 2], [TUE, 1, "materials"], [WED]),
    ...overrides,
  });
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

  it("reads the week shown, Monday to Sunday, in one call", () => {
    expect(fetchWindow("2026-12-14")).toEqual({
      from: "2026-12-14",
      to: "2026-12-20",
    });
  });
});

describe("quantities: the total is the sum of the days", () => {
  it("adds the days and ignores days without a quantity", () => {
    const item = task({ entries: entries([MON, 2], [TUE], [WED, 1.5]) });
    expect(totalActual(item)).toBe(3.5);
    expect(taskDays(item)).toEqual([MON, TUE, WED]);
    expect(entryOn(item, WED)?.qty_actual).toBe(1.5);
    expect(entryOn(item, THU)).toBeUndefined();
  });

  it("is null, not zero, when nothing was logged", () => {
    expect(totalActual(task())).toBeNull();
    expect(totalActual(task({ entries: entries([MON, 0]) }))).toBe(0);
  });

  it("does not carry float dust", () => {
    expect(
      totalActual(task({ entries: entries([MON, 0.1], [TUE, 0.2]) })),
    ).toBe(0.3);
  });

  it("gives the star only when more than planned was done", () => {
    expect(
      isOverPlan(
        task({ qty_planned: 5, entries: entries([MON, 3], [TUE, 3]) }),
      ),
    ).toBe(true);
    expect(
      isOverPlan(task({ qty_planned: 5, entries: entries([MON, 5]) })),
    ).toBe(false);
    expect(isOverPlan(task({ qty_planned: 5 }))).toBe(false);
    // No planned quantity: nothing to exceed.
    expect(isOverPlan(task({ entries: entries([MON, 9]) }))).toBe(false);
  });

  it("fills the progress bar from 0 to 1 and no further", () => {
    expect(
      progressRatio(task({ qty_planned: 5, entries: entries([MON, 3]) })),
    ).toBe(0.6);
    expect(
      progressRatio(task({ qty_planned: 5, entries: entries([MON, 6]) })),
    ).toBe(1);
    expect(progressRatio(task({ qty_planned: 5 }))).toBe(0);
    expect(progressRatio(task({ entries: entries([MON, 3]) }))).toBeNull();
    expect(
      progressRatio(task({ qty_planned: 0, entries: entries([MON, 1]) })),
    ).toBe(1);
  });

  it("reads a typed quantity with a comma or a point", () => {
    expect(parseQty("3")).toBe(3);
    expect(parseQty(" 2,5 ")).toBe(2.5);
    expect(parseQty("0.125")).toBe(0.125);
    expect(parseQty("")).toBeNull();
    expect(parseQty("   ")).toBeNull();
    expect(parseQty("abc")).toBeUndefined();
    expect(parseQty("-2")).toBeUndefined();
    expect(parseQty("1.2.3")).toBeUndefined();
  });
});

describe("late against what was foreseen", () => {
  it("is late when it runs on more days than foreseen and the quantity is not reached", () => {
    expect(delayInfo(lateDoors(), WED)).toEqual({
      day: WED,
      total: 3,
      planned: 5,
      unit: "cửa",
      reason: "materials",
      reasonNote: null,
    });
  });

  it("speaks of the latest day reached, and of the latest reason up to it", () => {
    const item = lateDoors({
      entries: entries(
        [MON, 2, "weather"],
        [TUE, 1, "materials"],
        [WED],
        [THU, null, "labor"],
      ),
    });
    // Tuesday evening: Wednesday and Thursday are still to come.
    expect(delayInfo(item, TUE)).toMatchObject({
      day: TUE,
      reason: "materials",
    });
    expect(delayInfo(item, FRI)).toMatchObject({ day: THU, reason: "labor" });
    // Seen before the task even starts: the last day of the task.
    expect(delayInfo(item, "2026-12-01")).toMatchObject({ day: THU });
  });

  it("has no reason to show when none was given", () => {
    expect(
      delayInfo(lateDoors({ entries: entries([MON, 2], [TUE, 1], [WED]) }), WED)
        ?.reason,
    ).toBeNull();
  });

  it("is not late within the foreseen days, once the quantity is reached, or without both figures", () => {
    expect(
      delayInfo(lateDoors({ entries: entries([MON, 2], [TUE, 1]) }), WED),
    ).toBeNull();
    expect(
      delayInfo(
        lateDoors({ entries: entries([MON, 2], [TUE, 1], [WED, 2]) }),
        WED,
      ),
    ).toBeNull();
    expect(delayInfo(lateDoors({ planned_days: null }), WED)).toBeNull();
    expect(delayInfo(lateDoors({ qty_planned: null }), WED)).toBeNull();
  });

  it("does not call a task that was not done, or an owner task, late", () => {
    expect(delayInfo(lateDoors({ status: "skipped" }), WED)).toBeNull();
    expect(delayInfo(lateDoors({ kind: "owner" }), WED)).toBeNull();
    // The rating does not hide the fact otherwise.
    expect(delayInfo(lateDoors({ status: "acceptable" }), WED)).not.toBeNull();
  });
});

describe("the week", () => {
  it("shows a task in every week one of its days falls in, by start date", () => {
    const spanning = task({
      title: "Ốp lát",
      entries: entries([SAT], ["2026-12-21"]),
    });
    const early = task({ title: "Sơn", entries: entries([TUE]) });
    const mine = task({ kind: "owner", title: "Đi stock" });
    const other = task({ entries: entries(["2026-12-28"]) });
    const items = [spanning, early, mine, other];
    expect(tasksOfWeek(items, WEEK, "site").map((i) => i.title)).toEqual([
      "Sơn",
      "Ốp lát",
    ]);
    expect(
      tasksOfWeek(items, weekDays("2026-12-21"), "site").map((i) => i.title),
    ).toEqual(["Ốp lát"]);
    expect(tasksOfWeek(items, WEEK, "owner").map((i) => i.title)).toEqual([
      "Đi stock",
    ]);
  });

  it("finds the other site tasks already on a day", () => {
    const a = task({ title: "A", entries: entries([MON], [TUE]) });
    const b = task({ title: "B", entries: entries([WED]) });
    const mine = task({ kind: "owner", entries: entries([WED]) });
    expect(siteTasksOnDay([a, b, mine], WED, a.id).map((i) => i.title)).toEqual(
      ["B"],
    );
    expect(siteTasksOnDay([a, b, mine], WED, b.id)).toEqual([]);
    expect(siteTasksOnDay([a, b, mine], THU, a.id)).toEqual([]);
  });

  it("offers the day after the last one, skipping Sunday unless the week works on Sundays", () => {
    expect(nextDayToAdd(task({ entries: entries([MON], [TUE]) }))).toBe(WED);
    expect(nextDayToAdd(task({ entries: entries([SAT]) }))).toBe("2026-12-21");
    expect(nextDayToAdd(task({ entries: entries([SAT]) }), true)).toBe(
      "2026-12-20",
    );
  });

  it("totals a day unit by unit and never adds different units", () => {
    const items = [
      task({ unit: "cửa", entries: entries([WED, 3]) }),
      task({ unit: "Cửa ", entries: entries([WED, 1]) }),
      task({ unit: "m²", entries: entries([WED, 12.5]) }),
      task({ unit: "m²", entries: entries([WED]) }),
      task({ unit: null, entries: entries([WED, 2]) }),
      task({ unit: "cửa", entries: entries([THU, 9]) }),
    ];
    expect(dayUnitTotals(items, WED)).toEqual([
      { unit: "cửa", planned: 0, actual: 4 },
      { unit: "m²", planned: 0, actual: 12.5 },
      { unit: "", planned: 0, actual: 2 },
    ]);
    expect(dayUnitTotals(items, FRI)).toEqual([]);
  });

  it("sums the week: planned and done per unit, ratings, late tasks, stars, owner tasks", () => {
    const items = [
      lateDoors({ status: "not_achieved" }),
      task({
        unit: "cửa",
        qty_planned: 2,
        status: "achieved",
        entries: entries([THU, 3]),
      }),
      task({
        unit: "m²",
        qty_planned: 40,
        status: "acceptable",
        entries: entries([MON, 10], [TUE, 12.5]),
      }),
      task({ title: "Dọn dẹp", status: "skipped" }),
      task({ title: "Chưa chấm" }),
      task({ kind: "owner", status: "achieved" }),
      task({ kind: "owner" }),
      task({
        unit: "cửa",
        qty_planned: 100,
        entries: entries(["2026-12-28", 1]),
      }),
    ];
    expect(weekSummary(items, WEEK, WED)).toEqual({
      tasks: 5,
      units: [
        { unit: "cửa", planned: 7, actual: 6 },
        { unit: "m²", planned: 40, actual: 22.5 },
      ],
      ratings: {
        unrated: 1,
        achieved: 1,
        acceptable: 1,
        not_achieved: 1,
        skipped: 1,
      },
      delayed: 1,
      stars: 1,
    });
  });
});

describe("groups", () => {
  it("knows the default groups and gives each a fixed colour", () => {
    expect(isDefaultGroup("doors")).toBe(true);
    expect(isDefaultGroup("Mái tôn")).toBe(false);
    expect(isDefaultGroup(null)).toBe(false);
    expect(groupColor("doors")).not.toBe(groupColor("paint"));
  });

  it("gives a custom group a colour that depends only on its name", () => {
    expect(groupColor("Mái tôn")).toBe(groupColor(" mái tôn "));
    expect(groupColor("Mái tôn")).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("offers the defaults first, then the project's own groups once each", () => {
    expect(
      groupOptions(["Mái tôn", "doors", null, "Bếp"], ["mái tôn", " "]),
    ).toEqual([
      "doors",
      "plumbing_electric",
      "paint",
      "finishing",
      "other",
      "Bếp",
      "Mái tôn",
    ]);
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

describe("the phone's own helpers", () => {
  it("adds days across a month and a year", () => {
    expect(addDaysToDayKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDayKey("2027-03-01", -1)).toBe("2027-02-28");
    expect(addDaysToDayKey(MON, 7)).toBe("2026-12-21");
  });

  it("names the weekday of a day for the messages", () => {
    expect(WEEK.map(dowKey)).toEqual([
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
      "sat",
    ]);
    expect(dowKey("2026-12-20")).toBe("sun");
  });

  it("writes the week's range, with both years when it spans two", () => {
    expect(formatWeekRange(MON, SAT)).toBe("14/12 – 19/12/2026");
    expect(formatWeekRange("2026-12-28", "2027-01-02")).toBe(
      "28/12/2026 – 02/01/2027",
    );
  });

  it("asks before taking off a day that has a quantity, a reason or a note", () => {
    const [empty] = entries([MON]);
    expect(dayHasRecord(empty)).toBe(false);
    expect(dayHasRecord({ ...empty, reason_note: "  ", note: "" })).toBe(false);
    // 0 was typed: it is a record ("nothing done that day"), not an empty day.
    expect(dayHasRecord({ ...empty, qty_actual: 0 })).toBe(true);
    expect(dayHasRecord({ ...empty, qty_actual: 2.5 })).toBe(true);
    expect(dayHasRecord({ ...empty, reason_code: "weather" })).toBe(true);
    expect(dayHasRecord({ ...empty, reason_note: "mưa" })).toBe(true);
    expect(dayHasRecord({ ...empty, note: "thiếu xi măng" })).toBe(true);
  });

  it("asks before deleting a task that has something logged", () => {
    expect(deleteNeedsConfirm(task())).toBe(false);
    expect(deleteNeedsConfirm(task({ status: "achieved" }))).toBe(true);
    expect(deleteNeedsConfirm(task({ entries: entries([MON, 0]) }))).toBe(true);
    expect(deleteNeedsConfirm(task({ entries: entries([MON], [TUE]) }))).toBe(
      true,
    );
  });
});

describe("tapping the week's summary", () => {
  // Late: 5 doors foreseen in 2 days, a third day and only 3 done.
  const doors = task({
    id: "doors",
    planned_days: 2,
    qty_planned: 5,
    unit: "cửa",
    entries: entries([MON, 2], [TUE, 1], [WED]),
  });
  const paint = task({
    id: "paint",
    status: "achieved",
    qty_planned: 40,
    unit: "m²",
    entries: entries([MON, 22], [TUE, 23.5]),
  });
  const tiles = task({
    id: "tiles",
    status: "achieved",
    qty_planned: 12,
    unit: " M² ",
    entries: entries([THU, 4]),
  });
  const vmc = task({ id: "vmc", entries: entries([THU]) });
  const loose = task({ id: "loose", qty_planned: 3, entries: entries([FRI]) });
  const all = [doors, paint, tiles, vmc, loose];
  const ids = (list: WeekPlanItem[]) => list.map((item) => item.id);

  it("shows every task while nothing is chosen", () => {
    expect(isWeekFilterActive(NO_WEEK_FILTER)).toBe(false);
    expect(applyWeekFilter(all, NO_WEEK_FILTER, WED)).toEqual(all);
  });

  it("chooses on a first tap and takes the choice off on a second", () => {
    const achieved = toggleWeekFilter(NO_WEEK_FILTER, { rating: "achieved" });
    expect(achieved).toEqual({ ...NO_WEEK_FILTER, rating: "achieved" });
    expect(isWeekFilterActive(achieved)).toBe(true);
    expect(toggleWeekFilter(achieved, { rating: "achieved" })).toEqual(
      NO_WEEK_FILTER,
    );
    // Another rating replaces the first: one choice per group.
    expect(toggleWeekFilter(achieved, { rating: "unrated" }).rating).toBe(
      "unrated",
    );

    const late = toggleWeekFilter(NO_WEEK_FILTER, { late: true });
    expect(late.late).toBe(true);
    expect(toggleWeekFilter(late, { late: true })).toEqual(NO_WEEK_FILTER);

    const unit = toggleWeekFilter(NO_WEEK_FILTER, { unit: " M² " });
    expect(unit.unit).toBe("m²");
    expect(toggleWeekFilter(unit, { unit: "m²" })).toEqual(NO_WEEK_FILTER);
    expect(toggleWeekFilter(unit, { unit: "cửa" }).unit).toBe("cửa");
    // The row of the quantities without a unit.
    expect(toggleWeekFilter(NO_WEEK_FILTER, { unit: "" }).unit).toBe("");
    expect(toggleWeekFilter(NO_WEEK_FILTER, { unit: null }).unit).toBe("");
  });

  it("keeps the tasks of one rating, in the order given", () => {
    const achieved = applyWeekFilter(
      all,
      { ...NO_WEEK_FILTER, rating: "achieved" },
      WED,
    );
    expect(ids(achieved)).toEqual(["paint", "tiles"]);
    expect(achieved).toHaveLength(2);
    expect(
      ids(applyWeekFilter(all, { ...NO_WEEK_FILTER, rating: "unrated" }, WED)),
    ).toEqual(["doors", "vmc", "loose"]);
    const none = applyWeekFilter(
      all,
      { ...NO_WEEK_FILTER, rating: "skipped" },
      WED,
    );
    expect(none).toEqual([]);
  });

  it("keeps only the late tasks", () => {
    expect(
      ids(applyWeekFilter(all, { ...NO_WEEK_FILTER, late: true }, WED)),
    ).toEqual(["doors"]);
  });

  it("keeps the tasks of one unit, however it was typed; without a unit, those with a quantity", () => {
    expect(unitKey(" M² ")).toBe("m²");
    expect(
      ids(applyWeekFilter(all, { ...NO_WEEK_FILTER, unit: "m²" }, WED)),
    ).toEqual(["paint", "tiles"]);
    expect(
      ids(applyWeekFilter(all, { ...NO_WEEK_FILTER, unit: "cửa" }, WED)),
    ).toEqual(["doors"]);
    // "vmc" has no unit and no quantity: it is in no row of the summary.
    expect(
      ids(applyWeekFilter(all, { ...NO_WEEK_FILTER, unit: "" }, WED)),
    ).toEqual(["loose"]);
  });

  it("adds the choices up", () => {
    expect(
      ids(
        applyWeekFilter(
          all,
          { ...NO_WEEK_FILTER, rating: "unrated", late: true, unit: "cửa" },
          WED,
        ),
      ),
    ).toEqual(["doors"]);
    expect(
      applyWeekFilter(
        all,
        { ...NO_WEEK_FILTER, rating: "achieved", late: true },
        WED,
      ),
    ).toEqual([]);
  });

  it("leaves the tasks and the choice as they were", () => {
    const before = JSON.stringify(all);
    const filter = { ...NO_WEEK_FILTER, rating: "achieved" as const };
    applyWeekFilter(all, filter, WED);
    toggleWeekFilter(filter, { late: true });
    expect(JSON.stringify(all)).toBe(before);
    expect(filter).toEqual({ ...NO_WEEK_FILTER, rating: "achieved" });
    expect(NO_WEEK_FILTER).toEqual({
      rating: null,
      late: false,
      unit: null,
    });
  });
});

describe("one day at a time: the phone's day strip", () => {
  const WEEK6 = weekDays(MON);

  it("shows the day picked, else today, else the first day of the week", () => {
    expect(defaultDay(WEEK6, WED)).toBe(WED);
    expect(defaultDay(WEEK6, "2026-12-25")).toBe(MON);
    // Sunday is today, but the week does not show it.
    expect(defaultDay(WEEK6, "2026-12-20")).toBe(MON);
    expect(defaultDay(weekDays(MON, true), "2026-12-20")).toBe("2026-12-20");
    // The day picked in the strip wins while the week shows it.
    expect(defaultDay(WEEK6, WED, FRI)).toBe(FRI);
    expect(defaultDay(WEEK6, WED, "2026-12-20")).toBe(WED);
    expect(defaultDay(WEEK6, WED, null)).toBe(WED);
  });

  it("lists the tasks that have the day, in the order given", () => {
    const a = task({ id: "a", entries: entries([MON, 1], [TUE]) });
    const b = task({ id: "b", entries: entries([TUE, 2]) });
    const c = task({ id: "c", entries: entries([THU]) });
    const pick = (day: string) => tasksOnDay([a, b, c], day).map((i) => i.id);
    expect(pick(MON)).toEqual(["a"]);
    expect(pick(TUE)).toEqual(["a", "b"]);
    expect(pick(WED)).toEqual([]);
  });

  it("steps to the day after or before, and stays at either end of the week", () => {
    expect(stepDay(WEEK6, MON, 1)).toBe(TUE);
    expect(stepDay(WEEK6, WED, -1)).toBe(TUE);
    expect(stepDay(WEEK6, MON, -1)).toBe(MON);
    expect(stepDay(WEEK6, SAT, 1)).toBe(SAT);
    // With Sunday shown, Saturday has a next day.
    expect(stepDay(weekDays(MON, true), SAT, 1)).toBe("2026-12-20");
    // A day that is not shown moves nowhere.
    expect(stepDay(WEEK6, "2026-12-20", 1)).toBe("2026-12-20");
  });

  it("reads a swipe: left is the next day, right the day before, a scroll is neither", () => {
    expect(swipeDayStep(-SWIPE_DAY_MIN_DX, 0)).toBe(1);
    expect(swipeDayStep(SWIPE_DAY_MIN_DX + 40, 10)).toBe(-1);
    // Too short.
    expect(swipeDayStep(-(SWIPE_DAY_MIN_DX - 1), 0)).toBe(0);
    // Mostly up or down: the page was being scrolled.
    expect(swipeDayStep(-80, 60)).toBe(0);
    expect(swipeDayStep(0, 200)).toBe(0);
  });
});

describe("the quantity stepper", () => {
  it("moves by one whole step, and keeps the decimals that were typed", () => {
    expect(stepQty(3, 1)).toBe(4);
    expect(stepQty(3, -1)).toBe(2);
    expect(stepQty(2.5, 1)).toBe(3.5);
    // No float dust.
    expect(stepQty(0.1 + 0.2, 1)).toBe(1.3);
  });

  it("never goes under 0", () => {
    expect(stepQty(1, -1)).toBe(0);
    expect(stepQty(0.5, -1)).toBe(0);
    expect(stepQty(0, -1)).toBe(0);
  });

  it("counts an empty day from 0 on +, and leaves it empty on −", () => {
    expect(stepQty(null, 1)).toBe(1);
    expect(stepQty(null, -1)).toBeNull();
  });
});
