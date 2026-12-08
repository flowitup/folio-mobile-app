/**
 * S4-W-1 (Sprint 4 words, owner 2026-12-08 20:26Z): the Vietnamese values each
 * row changes, and the ones it must leave alone. Table: sprint-4/dev/words.md.
 * Keys are never renamed and en/fr are not touched, so this file reads vi only.
 */
import en from "../i18n/locales/en.json";
import vi from "../i18n/locales/vi.json";

/** Walk a dot-path into a nested object and return the leaf value. */
function at(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object")
      return (acc as Record<string, unknown>)[key];
    return undefined;
  }, obj);
}

describe('S4-W-1 [5a] the purse tile says "Tiền đã về quỹ"', () => {
  it("names the purse figure on the Chi phí tiles (and the web's keys of the same name)", () => {
    expect(at(vi, "invoices.summary.purseLine")).toBe(
      "Tiền đã về quỹ {{released}} · Đã chi {{spent}}",
    );
    expect(at(vi, "invoices.summary.released")).toBe("Tiền đã về quỹ");
    expect(at(vi, "invoices.summary.ofReleased")).toBe(
      "trên {{amount}} đã về quỹ",
    );
  });

  it("leaves the Giải ngân rows' caption and the bank card alone", () => {
    expect(at(vi, "invoices.summary.releasedTotal")).toBe(
      "Đã giải ngân tháng này",
    );
    expect(at(vi, "dashboard.bankRelease.headlineMeta")).toContain(
      "chưa giải ngân",
    );
  });

  it("does not touch English", () => {
    expect(at(en, "invoices.summary.purseLine")).toBe(
      "Released {{released}} · Spent {{spent}}",
    );
  });
});
