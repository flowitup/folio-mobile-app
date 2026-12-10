/**
 * S4-W-1 (Sprint 4 words, owner 2026-12-08 20:26Z): the Vietnamese values each
 * row changes, and the ones it must leave alone. Table: sprint-4/dev/words.md.
 * Keys are never renamed and en/fr values are not touched, so the rows read vi;
 * the last block checks that three unused keys left all three languages.
 */
import { helpCatalogueVi } from "../content/help/vi";
import en from "../i18n/locales/en.json";
import fr from "../i18n/locales/fr.json";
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

describe('S4-W-1 [D5] a built-in payment method is "Có sẵn"', () => {
  it("names the built-in method \"Có sẵn\" in the list's sentence, the badge key and the error key", () => {
    expect(at(vi, "paymentMethods.description")).toMatch(
      /Phương thức có sẵn không thể xóa nhưng có thể đổi tên\.$/,
    );
    expect(at(vi, "paymentMethods.builtin")).toBe("Có sẵn");
    expect(at(vi, "paymentMethods.errors.builtin_protected")).toBe(
      "Không thể xóa phương thức có sẵn.",
    );
    expect(JSON.stringify(at(vi, "paymentMethods"))).not.toMatch(
      /[Pp]hương thức mặc định/,
    );
  });

  it("says the same in the help text", () => {
    const help = JSON.stringify(helpCatalogueVi);
    expect(help).toContain("“Tiền mặt” là phương thức có sẵn, không xoá được.");
    expect(help).not.toContain("“Tiền mặt” là mặc định");
  });
});

describe('S4-W-1 [18A] a worker with no entry that day reads "Chưa chấm"', () => {
  it("labels the roster's no-entry status \"Chưa chấm\", never \"Vắng mặt\"", () => {
    // The server's roster status "absent" means "no labor entry on that date"
    // (an entry is only pending or validated): nothing records an absence.
    expect(at(vi, "worker.status.absent")).toBe("Chưa chấm");
    expect(JSON.stringify(at(vi, "worker"))).not.toContain("Vắng mặt");
  });

  it("keeps the words of a logged day and of a day still to come", () => {
    expect(at(vi, "worker.status.pending")).toBe("Chờ duyệt");
    expect(at(vi, "worker.status.validated")).toBe("Đã duyệt");
    expect(at(vi, "worker.roster.upcoming")).toBe("Chưa đến");
  });
});

describe('S4-W-1 [D4] the refunds page is "Hoàn tiền", like its menu row', () => {
  it("names the page and the Hóa đơn button that opens it after the menu row", () => {
    expect(at(vi, "shellSheets.refunds")).toBe("Hoàn tiền");
    expect(at(vi, "billing.refundable.title")).toBe("Hoàn tiền");
    expect(at(vi, "billing.list.refundable")).toBe("Hoàn tiền");
  });

  it("says the same in the help text", () => {
    const help = JSON.stringify(helpCatalogueVi);
    expect(help).toContain("“Hoàn tiền” theo dõi các chi phí công trình đang chờ hoàn");
    expect(help).not.toContain("“Chi phí hoàn lại”");
  });
});

describe("S4-W-1 the refunds summary keeps no unused share keys (TL, tl-plan §8)", () => {
  it("drops companyShare, bothShare and bankShare in the three languages", () => {
    // The split bar under the summary reads s4h3RefundShare.* (S4-H-3,
    // "43 %" through the shared format); nothing reads these three any more,
    // nor "toRefund" since S4-H-3 replaced its tile with the two pending
    // figures (TL note, sprint-4 tl-requests.md, wave 2).
    for (const locale of [vi, fr, en]) {
      const summary = at(locale, "billing.refundable.summary") as Record<
        string,
        unknown
      >;
      expect(Object.keys(summary)).toEqual([
        "refundedTotal",
        "refundedByCompany",
        "refundedByBank",
      ]);
    }
  });
});
