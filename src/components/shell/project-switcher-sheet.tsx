import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { can, isCompanyAdminAnywhere } from "@/auth/permissions";
import { useShell } from "@/components/shell/shell-context";
import { ShellSheet, ShellSheetScroll } from "@/components/shell/shell-sheet";
import { Avatar } from "@/components/ui/avatar";
import { SearchInput } from "@/components/ui/input";
import { Eyebrow } from "@/components/ui/typography";
import { useMyCompanies } from "@/features/companies/companies-api";
import { ProjectFormSheet } from "@/features/projects/project-form-sheet";
import type { ProjectFormSheetHandle } from "@/features/projects/project-form-sheet";
import { projectCan, useCreateProject } from "@/features/projects/projects-api";
import type { Project } from "@/features/projects/projects-api";
import { useSelectedProject } from "@/features/projects/selected-project";
import { formatMoney } from "@/lib/format/money";
import {
  projectDisplayName,
  projectMatchesSearch,
  projectSecondaryLabel,
} from "@/lib/projects/project-display-name";

/**
 * J2-018: the letter on a site's tile. A site named after its address ("4 allée des Tilleuls")
 * drew its house number; the tile now takes the first letter of the name.
 */
export function projectInitial(name: string): string {
  const letter = Array.from(name).find((character) => /\p{L}/u.test(character));
  return letter ? letter.toLocaleUpperCase() : "?";
}

export type SwitcherSection = {
  key: string;
  /** Company name above the group; null in a flat list. */
  title: string | null;
  projects: Project[];
};

/**
 * L33 / J3-007 (design-spec §3.4, L2-M5): the switcher groups sites under their company only
 * for a user with sites in two or more companies; everyone else keeps today's flat list. Groups
 * follow the user's companies (primary first, then oldest), each name shown once; a site keeps
 * its place inside its group.
 */
export function switcherSections(
  all: readonly Project[],
  visible: readonly Project[],
  companies: readonly { id: string; legal_name?: string | null }[],
): SwitcherSection[] {
  const companyIds = new Set(all.map((project) => project.company_id ?? ""));
  if (companyIds.size < 2)
    return visible.length > 0
      ? [{ key: "all", title: null, projects: [...visible] }]
      : [];
  const order = [
    ...companies.map((company) => company.id),
    ...[...companyIds].filter(
      (id) => !companies.some((company) => company.id === id),
    ),
  ];
  return order
    .map((id) => ({
      key: id || "none",
      title: companies.find((company) => company.id === id)?.legal_name ?? "—",
      projects: visible.filter((project) => (project.company_id ?? "") === id),
    }))
    .filter((section) => section.projects.length > 0);
}

/**
 * Second line of a switcher row: members · budget state (README "Đổi công trình"); the
 * address is the row title, so it is not repeated here.
 * "Remaining" is budget − spent, the same figure as the overview headline.
 */
export function projectRowMeta(
  project: Project,
  t: (key: string, options?: Record<string, unknown>) => string,
  canSeeSpend = true,
): {
  meta: string;
  remain: string;
  tone: "ink" | "negative" | "muted";
  /** Share of the budget already spent; null when there is no budget to measure against. */
  pct: number | null;
} {
  // Amount from the invoice ledger (`spent_invoiced`, what the overview sums); `spent` only
  // tells whether money is visible to this caller at all.
  const spent = project.spent_invoiced ?? project.spent ?? 0;
  // A null spend is the backend hiding money from this caller (no `project:view_budget` /
  // spend permission): show nothing rather than assert a zero.
  const spendHidden = !canSeeSpend || project.spent == null;
  if (!canSeeSpend)
    return {
      meta: t("shell.membersCount", { count: project.user_count ?? 0 }),
      remain: "",
      tone: "muted",
      pct: null,
    };
  // The row title already shows the address (the project label), so the meta
  // line only carries the member count and budget state.
  const parts = [t("shell.membersCount", { count: project.user_count ?? 0 })];
  // A null budget is the backend hiding it from a caller without `project:view_budget`, not a
  // project without one: say nothing about the budget and draw no gauge against a figure we
  // were not given. Only a budget the caller can read, and that is zero, is really unset.
  if (project.budget == null)
    return {
      meta: parts.join(" · "),
      remain: spendHidden
        ? ""
        : t("shell.spentNoBudget", { amount: formatMoney(spent) }),
      tone: "muted",
      pct: null,
    };
  const budget = Number(project.budget);
  if (budget <= 0) {
    parts.push(t("shell.noBudget"));
    return {
      meta: parts.join(" · "),
      remain: t("shell.spentNoBudget", { amount: formatMoney(spent) }),
      tone: "muted",
      pct: 0,
    };
  }
  const remaining = budget - spent;
  if (remaining < 0) {
    parts.push(t("shell.overBudget"));
    return {
      meta: parts.join(" · "),
      remain: formatMoney(remaining),
      tone: "negative",
      pct: 100,
    };
  }
  const pct = Math.round((spent / budget) * 100);
  parts.push(t("shell.pctSpent", { pct }));
  return {
    meta: parts.join(" · "),
    remain: formatMoney(remaining),
    tone: "ink",
    pct,
  };
}

const REMAIN_CLASS = {
  ink: "text-ink",
  negative: "text-negative",
  muted: "text-muted",
} as const;

// The new-project form asked for from outside the sheet (the empty Home's "Create a project"):
// the sheet opens it as soon as it is shown.
let newProjectRequested = false;

/** Open the switcher straight on its new-project form. */
export function openNewProjectForm(
  openSheet: (sheet: "switcher") => void,
): void {
  newProjectRequested = true;
  openSheet("switcher");
}

/** "Đổi công trình" sheet: every project with its remaining budget, current row highlighted, "+ new". */
export function ProjectSwitcherSheet() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { sheet, closeSheet } = useShell();
  const { projects, projectId, select, refetch } = useSelectedProject();
  // The list is cached for the whole session: a project the user was assigned to since the
  // last fetch would stay missing until the app came back to the foreground.
  const open = sheet === "switcher";
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (open) refetch();
    // A search typed last time does not hide sites the next time the sheet opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset on open, by design
    if (open) setQuery("");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch is rebuilt every render
  }, [open]);
  const createProject = useCreateProject();
  const companies = useMyCompanies();
  const form = useRef<ProjectFormSheetHandle>(null);
  // `project:create` is not project-scoped (there is no project yet), so this checks the
  // JWT-wide permission directly; a company admin without that legacy permission on the JWT
  // can still create a project (D8 company-scoped grant), hence the `isCompanyAdminAnywhere`
  // fallback.
  const canCreate = can(user, "project:create") || isCompanyAdminAnywhere(user);
  useEffect(() => {
    if (!open || !newProjectRequested) return;
    newProjectRequested = false;
    if (canCreate) form.current?.open();
  }, [open, canCreate]);
  // The matrix only grants `project:create` to a company admin — a new project is created
  // inside that company (creator auto-assigned manager, D6). An admin of several companies
  // picks it in the form, which defaults to the primary one.
  const adminCompanies = (companies.data ?? []).filter(
    (c) => c.role === "admin",
  );
  const ownerCompanyId =
    adminCompanies.find((c) => c.is_primary)?.id ??
    adminCompanies[0]?.id ??
    null;
  // Search folds accents and case ("vitry" finds "Vitry", "nha" finds "Nhà"), on the name and
  // the address. Shown from two sites on.
  const showSearch = projects.length > 1;
  const visible = projects.filter((project) =>
    projectMatchesSearch(project, query),
  );
  const sections = switcherSections(
    projects,
    visible,
    companies.data ?? user?.companies ?? [],
  );

  return (
    <>
      <ShellSheet open={open} testID="switcher-sheet">
        <Eyebrow className="mb-2">
          {t("shell.projectsCount", { count: projects.length })}
        </Eyebrow>
        {showSearch ? (
          <SearchInput
            testID="switcher-search"
            value={query}
            onChangeText={setQuery}
            placeholder={t("project.searchPlaceholder")}
            accessibilityLabel={t("project.searchPlaceholder")}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            clearButtonMode="while-editing"
            className="mb-2"
          />
        ) : null}
        {/* The list takes the room the panel has (11 sites do not fit) and scrolls; "+ new"
            stays pinned under it behind a rule, never over a half-cut row. */}
        <View className="shrink overflow-hidden rounded-xl border border-line bg-card">
          <ShellSheetScroll testID="switcher-sheet-scroll">
            {sections.length === 0 && query.trim() ? (
              <Text
                testID="switcher-no-match"
                className="px-3.5 py-4 font-sans text-[14px] text-muted"
              >
                {t("shellSheets.noProjectMatch", { q: query.trim() })}
              </Text>
            ) : null}
            {sections.map((section) => (
              <View key={section.key}>
                {section.title ? (
                  <Text
                    testID={`switcher-company-${section.key}`}
                    accessibilityRole="header"
                    className="border-b border-line bg-paper-2 px-3.5 pb-1.5 pt-2.5 font-sans-medium text-[13px] text-muted"
                  >
                    {section.title}
                  </Text>
                ) : null}
                {section.projects.map((project, index) => {
                  const row = projectRowMeta(
                    project,
                    t,
                    projectCan(
                      project,
                      "project:view_budget",
                      user?.permissions,
                    ) ||
                      projectCan(
                        project,
                        "project:manage_invoices",
                        user?.permissions,
                      ),
                  );
                  const current = project.id === projectId;
                  // The footer's rule (or the card's border), or the next company's heading,
                  // closes a group.
                  const last = index === section.projects.length - 1;
                  const name = projectDisplayName(project);
                  return (
                    <Pressable
                      key={project.id}
                      testID={`switcher-project-${project.id}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: current }}
                      onPress={() => {
                        select(project.id);
                        closeSheet();
                      }}
                      className={`min-h-[56px] flex-row items-center gap-3 px-3.5 py-3 active:opacity-70 ${last ? "" : "border-b border-line"} ${current ? "bg-paper-2" : ""}`}
                    >
                      <Avatar
                        name={name}
                        initial={projectInitial(name)}
                        size={34}
                        square
                      />
                      <View className="min-w-0 flex-1">
                        <View className="flex-row items-start justify-between">
                          {/* J2-018: a long site name wraps once instead of being cut. */}
                          <Text
                            className="min-w-0 flex-1 font-sans-medium text-[15px] leading-[20px] text-ink"
                            numberOfLines={2}
                          >
                            {name}
                          </Text>
                          {row.remain ? (
                            <Text
                              className={`ml-2 font-sans-semibold text-[14px] leading-[20px] ${REMAIN_CLASS[row.tone]}`}
                              style={{ fontVariant: ["tabular-nums"] }}
                            >
                              {row.remain}
                            </Text>
                          ) : null}
                        </View>
                        {projectSecondaryLabel(project) ? (
                          <Text
                            testID={`switcher-project-address-${project.id}`}
                            className="font-sans text-[13px] leading-[18px] text-muted"
                            numberOfLines={1}
                          >
                            {projectSecondaryLabel(project)}
                          </Text>
                        ) : null}
                        {row.pct !== null ? (
                          <View className="mt-[5px] h-[3px] overflow-hidden rounded-sm bg-paper-2">
                            <View
                              className={`h-[3px] ${row.tone === "negative" ? "bg-negative" : "bg-ink"}`}
                              style={{ width: `${row.pct}%` }}
                            />
                          </View>
                        ) : null}
                        <Text
                          className="mt-1 font-sans text-[12px] leading-[16px] text-muted"
                          numberOfLines={1}
                        >
                          {row.meta}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ShellSheetScroll>
          {canCreate ? (
            <Pressable
              testID="switcher-new-project"
              accessibilityRole="button"
              onPress={() => form.current?.open()}
              className="border-t border-line px-3.5 py-3 active:opacity-70"
            >
              <Text className="font-sans-medium text-[14px] text-accent-ink">
                {t("shell.newProject")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ShellSheet>
      <ProjectFormSheet
        ref={form}
        submitting={createProject.isPending}
        companies={adminCompanies}
        onSubmit={(values) =>
          createProject.mutate(
            {
              address: values.address,
              name: values.name || null,
              budget: values.budget ?? null,
              budget_source: values.budget_source ?? null,
              company_id: values.company_id ?? ownerCompanyId,
            },
            {
              onSuccess: (created) => {
                form.current?.close();
                select(created.id);
                closeSheet();
              },
            },
          )
        }
      />
    </>
  );
}
