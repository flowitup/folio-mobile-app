import {
  groupWorkersForLog,
  isoDaysBefore,
  logSelectionSummary,
  recentCrewWindow,
  workersForLog,
} from "@/features/labor/log-day-list";
import type { LaborEntry, Worker } from "@/features/labor/labor-types";

const worker = (id: string, name: string, extra: Partial<Worker> = {}) =>
  ({
    id,
    project_id: "p1",
    name,
    phone: null,
    daily_rate: 150,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    ...extra,
  }) as Worker;

const entry = (workerId: string, date: string) =>
  ({
    id: `${workerId}-${date}`,
    worker_id: workerId,
    worker_name: workerId,
    date,
    amount_override: null,
    effective_cost: 150,
    note: null,
    shift_type: "full",
    supplement_hours: 0,
    created_at: `${date}T08:00:00Z`,
  }) as LaborEntry;

const KHANH = worker("w1", "Nguyễn Văn Khánh");
const DUC = worker("w2", "Trần Đức Long");
const AN = worker("w3", "Lê Văn An");
const BAO = worker("w4", "Phạm Quốc Bảo");
const OFF = worker("w5", "Hoàng Văn Khải", { is_active: false });

describe("the 7-day window of the recent crew", () => {
  it("counts back across a month and a year end, the day itself left out", () => {
    expect(isoDaysBefore("2026-12-08", 7)).toBe("2026-12-01");
    expect(recentCrewWindow("2026-12-03")).toEqual({
      from: "2026-11-26",
      to: "2026-12-02",
    });
    expect(recentCrewWindow("2027-01-02")).toEqual({
      from: "2026-12-26",
      to: "2027-01-01",
    });
  });
});

describe("workers the sheet offers", () => {
  const all = [KHANH, DUC, AN, BAO, OFF];

  it("finds a name without its accents or its case", () => {
    expect(workersForLog(all, new Set(), "khanh")).toEqual([KHANH]);
    expect(workersForLog(all, new Set(), "KHÁNH")).toEqual([KHANH]);
    expect(workersForLog(all, new Set(), "duc")).toEqual([DUC]);
    expect(workersForLog(all, new Set(), "  bao ")).toEqual([BAO]);
  });

  it("also finds the linked person's name", () => {
    const linked = worker("w6", "Tâm", { person_name: "Nguyễn Văn Tâm" });
    expect(workersForLog([linked], new Set(), "nguyen van tam")).toEqual([
      linked,
    ]);
  });

  it("keeps today's rule: inactive workers and workers already logged that day stay out", () => {
    expect(workersForLog(all, new Set(["w2"]), "")).toEqual([KHANH, AN, BAO]);
    expect(workersForLog(all, new Set(), "khai")).toEqual([]);
  });
});

describe("the two groups", () => {
  it("puts the site's crew of the last 7 days first, most days first, and keeps everyone else selectable", () => {
    const entries = [
      entry("w3", "2026-12-07"),
      entry("w3", "2026-12-04"),
      entry("w4", "2026-12-01"),
      // outside the window: the day itself and 8 days before
      entry("w1", "2026-12-08"),
      entry("w2", "2026-11-30"),
    ];
    const { recent, others } = groupWorkersForLog(
      [KHANH, DUC, AN, BAO],
      entries,
      "2026-12-08",
    );
    expect(recent.map((w) => w.id)).toEqual(["w3", "w4"]);
    expect(others.map((w) => w.id)).toEqual(["w1", "w2"]);
    expect(recent.length + others.length).toBe(4);
  });

  it("orders by name without accents when the days are equal", () => {
    const { recent, others } = groupWorkersForLog(
      [BAO, AN, DUC, KHANH],
      [entry("w4", "2026-12-07"), entry("w3", "2026-12-07")],
      "2026-12-08",
    );
    expect(recent.map((w) => w.name)).toEqual(["Lê Văn An", "Phạm Quốc Bảo"]);
    expect(others.map((w) => w.name)).toEqual([
      "Nguyễn Văn Khánh",
      "Trần Đức Long",
    ]);
  });

  it("has no recent group on a site without days in the window", () => {
    expect(groupWorkersForLog([KHANH], [], "2026-12-08")).toEqual({
      recent: [],
      others: [KHANH],
    });
  });
});

describe("the footer's figures", () => {
  it("counts the ticked workers per shift and adds their extra hours", () => {
    expect(
      logSelectionSummary({
        w1: { checked: true, shift_type: "full", supplement_hours: 0 },
        w2: { checked: true, shift_type: "full", supplement_hours: 3 },
        w3: { checked: true, shift_type: "overtime", supplement_hours: 0 },
        w4: { checked: false, shift_type: "half", supplement_hours: 5 },
      }),
    ).toEqual({
      count: 3,
      byShift: { full: 2, half: 0, overtime: 1 },
      extraHours: 3,
    });
  });

  it("is all zero when nothing is ticked, as on open", () => {
    expect(
      logSelectionSummary({
        w1: { checked: false, shift_type: "full", supplement_hours: 0 },
      }),
    ).toEqual({
      count: 0,
      byShift: { full: 0, half: 0, overtime: 0 },
      extraHours: 0,
    });
  });
});
