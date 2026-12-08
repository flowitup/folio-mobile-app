import i18n from "@/i18n";
import {
  memberDisplayName,
  memberRoleWord,
  memberSecondaryLabel,
} from "@/lib/companies/member-display";

const vi = i18n.getFixedT("vi");
const fr = i18n.getFixedT("fr");
const en = i18n.getFixedT("en");

describe("member display helpers", () => {
  it("prefers display name, then email, then phone, then the role word, never an id", () => {
    const userId = "11111111-2222-3333-4444-555555555555";
    expect(
      memberDisplayName(
        {
          display_name: "Jean Dupont",
          email: "jean@example.com",
          phone: "+33600000000",
          user_id: userId,
        },
        vi,
      ),
    ).toBe("Jean Dupont");
    expect(
      memberDisplayName(
        {
          display_name: null,
          email: "jean@example.com",
          phone: "+33600000000",
          user_id: userId,
        },
        vi,
      ),
    ).toBe("jean@example.com");
    expect(
      memberDisplayName(
        {
          display_name: null,
          email: null,
          phone: "+33600000000",
          user_id: userId,
        },
        vi,
      ),
    ).toBe("+33 6 00 00 00 00");
    expect(
      memberDisplayName(
        {
          display_name: null,
          email: null,
          phone: null,
          user_id: userId,
          role: "manager",
        },
        vi,
      ),
    ).toBe("Quản lý");
  });

  it("D1: a row with no name and no contact reads as the members table's role word, in each language", () => {
    // What a worker of the site gets for anyone else's row: e-mail and phone null.
    const row = (role: string | null) => ({
      user_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      display_name: null,
      email: null,
      phone: null,
      role_name: role,
    });
    const words = {
      vi: ["Quản trị viên", "Quản lý", "Thành viên"],
      fr: ["Admin", "Manager", "Membre"],
      en: ["Admin", "Manager", "Member"],
    };
    for (const [t, expected] of [
      [vi, words.vi],
      [fr, words.fr],
      [en, words.en],
    ] as const) {
      const labels = ["admin", "manager", "member"].map((role) =>
        memberDisplayName(row(role), t),
      );
      expect(labels).toEqual(expected);
      // The very words of the members table's badge (`companies.x.*`): no new text.
      expect(labels).toEqual(
        ["admin", "manager", "member"].map((role) => t(`companies.x.${role}`)),
      );
      for (const label of labels) {
        expect(label).not.toMatch(/#|aaaaaaaa/);
        expect(label.trim()).not.toBe("");
      }
    }
    // An unknown or missing role reads as a member, the least an account on a site can be.
    expect(memberDisplayName(row(null), vi)).toBe("Thành viên");
    expect(memberDisplayName(row("owner"), vi)).toBe("Thành viên");
    expect(memberRoleWord(undefined, en)).toBe("Member");
  });

  it("a blank display name falls through like a missing one", () => {
    expect(
      memberDisplayName(
        {
          display_name: "   ",
          email: null,
          phone: null,
          user_id: "u1",
          role: "admin",
        },
        vi,
      ),
    ).toBe("Quản trị viên");
  });

  it("secondary label: the e-mail or phone, else nothing (never an id)", () => {
    const userId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    expect(
      memberSecondaryLabel({
        display_name: "Jean Dupont",
        email: "jean@example.com",
        phone: null,
        user_id: userId,
      }),
    ).toBe("jean@example.com");
    expect(
      memberSecondaryLabel({
        display_name: null,
        email: null,
        phone: null,
        user_id: userId,
      }),
    ).toBeNull();
  });

  it("shows a phone sign-up's number, never its synthetic no-email address", () => {
    // The backend mints `phone-<digits>@no-email.folio.flowitup.com` for a phone sign-up;
    // the company Members list and the manage Users tab printed it as the member's contact.
    const userId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const synthetic = "phone-33621400002@no-email.folio.flowitup.com";
    expect(
      memberSecondaryLabel({
        display_name: "QA Joiner",
        email: synthetic,
        phone: "+33621400002",
        user_id: userId,
      }),
    ).toBe("+33 6 21 40 00 02");
    expect(
      memberDisplayName(
        {
          display_name: null,
          email: synthetic,
          phone: "+33621400002",
          user_id: userId,
        },
        vi,
      ),
    ).toBe("+33 6 21 40 00 02");
    // Older payloads without `phone`: the number the address was built from.
    expect(
      memberSecondaryLabel({ email: synthetic, phone: null, user_id: userId }),
    ).toBe("+33 6 21 40 00 02");
    expect(memberDisplayName({ email: synthetic, user_id: userId }, vi)).toBe(
      "+33 6 21 40 00 02",
    );
  });
});
