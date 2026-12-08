/**
 * Labels for an account row: a company's attached users and a project's members. The API may
 * omit `email`/`display_name`/`phone` on older companies (see `AttachedUser`), and since D1 a
 * worker of a site gets the other members' e-mail and phone as null, so every caller needs the
 * same fallback chain. A phone sign-up's synthetic `phone-…@no-email…` address is never shown:
 * its phone number is (same rule as the project members list). A row is never labelled by an
 * id and never left empty: with no name and no contact it reads as its company role, in the
 * word the members table already shows on its badge (`companies.x.*`).
 */

import type { TFunction } from "i18next";

import { accountContact } from "@/lib/auth/user-display-name";

type MemberIdentity = {
  display_name?: string | null;
  email?: string | null;
  phone?: string | null;
  user_id: string;
  /** Company role of an attached user (`/companies/<id>/attached-users`). */
  role?: string | null;
  /** Company role of a project member (`/projects/<id>/members`). */
  role_name?: string | null;
};

const ROLE_WORDS = ["admin", "manager", "member"] as const;

/**
 * The members table's word for a company role ("Quản trị viên", "Quản lý", "Thành viên").
 * Any other or missing role reads as a member, the least an account on a site can be.
 */
export function memberRoleWord(
  role: string | null | undefined,
  t: TFunction,
): string {
  const known = ROLE_WORDS.find((word) => word === role) ?? "member";
  return t(`companies.x.${known}`);
}

/** Primary label: display name, else real e-mail, else phone, else the role word. */
export function memberDisplayName(
  member: MemberIdentity,
  t: TFunction,
): string {
  return (
    member.display_name?.trim() ||
    accountContact(member.email, member.phone) ||
    memberRoleWord(member.role ?? member.role_name, t)
  );
}

/** Secondary identifier shown next to the primary label: the e-mail or phone, else nothing. */
export function memberSecondaryLabel(member: MemberIdentity): string | null {
  return accountContact(member.email, member.phone);
}
