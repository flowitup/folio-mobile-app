import type { TFunction } from "i18next";

import { accountContact } from "@/lib/auth/user-display-name";
import { memberRoleWord } from "@/lib/companies/member-display";

type MemberLike = {
  user_id: string;
  email: string | null;
  display_name: string | null;
  phone?: string | null;
  role_name?: string | null;
};

/**
 * The worker form's "App account" option for a project member: name and contact, never
 * the synthetic `phone-…@no-email…` address a phone sign-up gets (its phone stands in).
 * With neither, the member's role word as the members table shows it, never the id.
 */
export function accountOptionLabel(member: MemberLike, t: TFunction): string {
  return (
    [member.display_name?.trim(), accountContact(member.email, member.phone)]
      .filter(Boolean)
      .join(" · ") || memberRoleWord(member.role_name, t)
  );
}
