import i18n from "@/i18n";
import { accountOptionLabel } from "@/lib/labor/account-option-label";

const t = i18n.getFixedT("vi");

describe("accountOptionLabel", () => {
  it("shows the phone, not the synthetic address, of a phone-only member", () => {
    expect(
      accountOptionLabel(
        {
          user_id: "u1",
          email: "phone-33621600101@no-email.folio.flowitup.com",
          display_name: "QA Phone Only",
          phone: "+33621600101",
        },
        t,
      ),
    ).toBe("QA Phone Only · +33 6 21 60 01 01");
  });

  it("falls back to the number the synthetic address was built from", () => {
    expect(
      accountOptionLabel(
        {
          user_id: "u1",
          email: "phone-33621600101@no-email.folio.flowitup.com",
          display_name: null,
        },
        t,
      ),
    ).toBe("+33 6 21 60 01 01");
  });

  it("keeps a real e-mail next to the name", () => {
    expect(
      accountOptionLabel(
        {
          user_id: "u2",
          email: "dave@example.com",
          display_name: "Dave",
          phone: "+33600000000",
        },
        t,
      ),
    ).toBe("Dave · dave@example.com");
  });

  it("D1: no name and no contact reads as the role word, never the id", () => {
    expect(
      accountOptionLabel(
        {
          user_id: "11111111-2222-3333-4444-555555555555",
          email: null,
          display_name: null,
          phone: null,
          role_name: "manager",
        },
        t,
      ),
    ).toBe("Quản lý");
    expect(
      accountOptionLabel(
        { user_id: "u3", email: null, display_name: "Lan", phone: null },
        t,
      ),
    ).toBe("Lan");
  });
});
