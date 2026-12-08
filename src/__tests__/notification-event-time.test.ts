import { eventTime } from "@/lib/notifications/event-time";

/** Bell entries show the time today and yesterday, the full date (C6, dd/MM/yyyy) before that. */
describe("eventTime", () => {
  const now = new Date(2026, 9, 15, 18, 30);
  const iso = (d: Date) => d.toISOString();

  it("gives the time for an entry from today", () => {
    expect(eventTime(iso(new Date(2026, 9, 15, 9, 5)), now)).toEqual({
      day: "today",
      time: "09:05",
    });
  });

  it("flags yesterday with its time", () => {
    expect(eventTime(iso(new Date(2026, 9, 14, 22, 40)), now)).toEqual({
      day: "yesterday",
      time: "22:40",
    });
  });

  it("gives the full date before that, as the web's bell rows (C6)", () => {
    const older = eventTime(iso(new Date(2026, 9, 2, 8, 0)), now);
    expect(older).toEqual({ day: "date", date: "02/10/2026" });
    const lastYear = eventTime(iso(new Date(2025, 9, 2, 8, 0)), now);
    expect(lastYear).toEqual({ day: "date", date: "02/10/2025" });
  });

  it("reads naive UTC timestamps from the API", () => {
    const naive = new Date(Date.UTC(2026, 9, 15, 7, 0))
      .toISOString()
      .slice(0, 19);
    expect(eventTime(naive, now).day).toBe("today");
  });
});
