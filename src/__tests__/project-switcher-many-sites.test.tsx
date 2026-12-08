import { render, screen, within } from "@testing-library/react-native";

import "@/i18n";
import { ProjectSwitcherSheet } from "@/components/shell/project-switcher-sheet";

/**
 * The owner has 11 sites. The switcher showed 5 in a fixed 340 px list and drew
 * "+ Công trình mới" straight under the half-cut 5th row, with no rule and no scroll cue, so it
 * read as covering that row. The list now scrolls inside the panel and the footer is pinned
 * outside it, behind a rule.
 */
jest.mock("@/components/shell/shell-context", () => ({
  useShell: () => ({
    sheet: "switcher",
    closeSheet: jest.fn(),
    tabBarHeight: 98,
  }),
}));
const mockEleven = Array.from({ length: 11 }, (_, i) => ({
  id: `p${i + 1}`,
  name: `Chantier ${i + 1}`,
  company_id: "c1",
  budget: 100000,
  spent: 1000 * (i + 1),
  user_count: 2,
}));
jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({
    projects: mockEleven,
    projectId: "p3",
    select: jest.fn(),
    refetch: jest.fn(),
  }),
}));
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: { id: "u1", permissions: [], companies: [] } }),
}));
// A company admin, who sees "+ Công trình mới".
jest.mock("@/auth/permissions", () => ({
  can: () => true,
  isCompanyAdminAnywhere: () => true,
}));
jest.mock("@/features/companies/companies-api", () => ({
  useMyCompanies: () => ({
    data: [{ id: "c1", role: "admin", is_primary: true }],
  }),
}));
jest.mock("@/features/projects/project-form-sheet", () => ({
  ProjectFormSheet: () => null,
}));
jest.mock("@/features/projects/projects-api", () => ({
  projectCan: () => true,
  useCreateProject: () => ({ mutate: jest.fn(), isPending: false }),
}));

const ROW = /^switcher-project-p\d+$/;

describe("project switcher with many sites", () => {
  it("scrolls all 11 sites and keeps '+ Công trình mới' outside the list", async () => {
    await render(<ProjectSwitcherSheet />);

    const list = screen.getByTestId("switcher-sheet-scroll");
    expect(within(list).getAllByTestId(ROW)).toHaveLength(11);
    expect(within(list).queryByTestId("switcher-new-project")).toBeNull();

    const footer = screen.getByTestId("switcher-new-project");
    expect(String(footer.props.className)).toMatch(/\bborder-t\b/);
    // Scroll cue and bounce: the list is the shell's sheet scroller, not a fixed box.
    expect(list.props.showsVerticalScrollIndicator).toBe(true);
    expect(list.props.bounces).not.toBe(false);
  });

  it("draws one rule between rows and lets the footer's rule close the list", async () => {
    await render(<ProjectSwitcherSheet />);

    const rows = within(
      screen.getByTestId("switcher-sheet-scroll"),
    ).getAllByTestId(ROW);
    for (const row of rows.slice(0, -1))
      expect(String(row.props.className)).toMatch(/\bborder-b\b/);
    expect(String(rows[rows.length - 1].props.className)).not.toMatch(
      /\bborder-b\b/,
    );
  });
});
