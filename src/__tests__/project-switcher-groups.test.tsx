/**
 * Site switcher (po.md row 13, design-spec §3.4 L33, J3-007, J2-018):
 * - grouped by company only for a user with sites in two or more companies, each company
 *   heading once; others keep the flat list;
 * - a search that folds accents and case, on the name and the address;
 * - a site named after its address shows a letter on its tile, not its house number, and a
 *   long name wraps instead of being cut.
 */

import {
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native";

import i18n from "@/i18n";
import {
  ProjectSwitcherSheet,
  projectInitial,
  switcherSections,
} from "@/components/shell/project-switcher-sheet";
import type { Project } from "@/features/projects/projects-api";

jest.mock("@/components/shell/shell-context", () => ({
  useShell: () => ({
    sheet: "switcher",
    closeSheet: jest.fn(),
    tabBarHeight: 98,
  }),
}));

let mockProjects: Partial<Project>[] = [];
jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({
    projects: mockProjects,
    projectId: "p1",
    select: jest.fn(),
    refetch: jest.fn(),
  }),
}));
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: { id: "u1", permissions: [], companies: [] } }),
}));
jest.mock("@/auth/permissions", () => ({
  can: () => false,
  isCompanyAdminAnywhere: () => false,
}));
let mockCompanies: { id: string; legal_name: string; role: string }[] = [];
jest.mock("@/features/companies/companies-api", () => ({
  useMyCompanies: () => ({ data: mockCompanies }),
}));
jest.mock("@/features/projects/project-form-sheet", () => ({
  ProjectFormSheet: () => null,
}));
jest.mock("@/features/projects/projects-api", () => ({
  projectCan: () => true,
  useCreateProject: () => ({ mutate: jest.fn(), isPending: false }),
}));

const site = (
  id: string,
  name: string,
  company_id: string,
  address: string | null = null,
): Partial<Project> => ({
  id,
  name,
  address,
  company_id,
  budget: 100000,
  spent: 1000,
  spent_invoiced: 1000,
  user_count: 2,
});

beforeEach(async () => {
  await i18n.changeLanguage("vi");
  mockCompanies = [
    { id: "c1", legal_name: "Folio Demo SARL", role: "admin" },
    { id: "c2", legal_name: "Xây Dựng Minh An", role: "manager" },
  ];
  mockProjects = [
    site("p1", "4 allée des Tilleuls", "c1"),
    site("p2", "Nhà 5 – Vitry", "c2", "5 rue de la Paix, Vitry"),
    site("p3", "Chantier Ivry", "c2"),
  ];
});

describe("projectInitial and switcherSections (pure)", () => {
  it("takes a letter, never a house number", () => {
    expect(projectInitial("4 allée des Tilleuls")).toBe("A");
    expect(projectInitial("Nhà 5 – Vitry")).toBe("N");
    expect(projectInitial("12 bis, 3e étage")).toBe("B");
    expect(projectInitial("123")).toBe("?");
  });

  it("groups only when the sites are in two or more companies", () => {
    const one = [site("a", "A", "c1"), site("b", "B", "c1")] as Project[];
    expect(switcherSections(one, one, mockCompanies)).toEqual([
      { key: "all", title: null, projects: one },
    ]);

    const two = mockProjects as Project[];
    const sections = switcherSections(two, two, mockCompanies);
    expect(sections.map((s) => [s.title, s.projects.map((p) => p.id)])).toEqual(
      [
        ["Folio Demo SARL", ["p1"]],
        ["Xây Dựng Minh An", ["p2", "p3"]],
      ],
    );
  });
});

describe("ProjectSwitcherSheet — L33, J3-007, J2-018", () => {
  it("shows each company once, as the heading of its sites", async () => {
    await render(<ProjectSwitcherSheet />);

    const list = screen.getByTestId("switcher-sheet-scroll");
    expect(within(list).getAllByText("Folio Demo SARL")).toHaveLength(1);
    expect(within(list).getAllByText("Xây Dựng Minh An")).toHaveLength(1);
    expect(
      screen.getByTestId("switcher-company-c2").props.accessibilityRole,
    ).toBe("header");
  });

  it("keeps the flat list for a user whose sites are all in one company", async () => {
    mockProjects = [
      site("p1", "Chantier A", "c1"),
      site("p2", "Chantier B", "c1"),
    ];
    await render(<ProjectSwitcherSheet />);

    expect(screen.queryByTestId("switcher-company-c1")).toBeNull();
    expect(screen.queryByText("Folio Demo SARL")).toBeNull();
  });

  it("finds a site without accents or case, by name or address", async () => {
    await render(<ProjectSwitcherSheet />);

    await fireEvent.changeText(screen.getByTestId("switcher-search"), "nha");
    expect(screen.getByTestId("switcher-project-p2")).toBeTruthy();
    expect(screen.queryByTestId("switcher-project-p1")).toBeNull();
    expect(screen.queryByTestId("switcher-project-p3")).toBeNull();
    // A company with no match left draws no heading.
    expect(screen.queryByTestId("switcher-company-c1")).toBeNull();

    await fireEvent.changeText(screen.getByTestId("switcher-search"), "PAIX");
    expect(screen.getByTestId("switcher-project-p2")).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId("switcher-search"), "xyz");
    expect(screen.getByTestId("switcher-no-match")).toHaveTextContent(
      "Không có công trình nào khớp với “xyz”.",
    );
  });

  it("draws a letter on the tile of an address-named site and lets its name wrap", async () => {
    await render(<ProjectSwitcherSheet />);

    const row = screen.getByTestId("switcher-project-p1");
    expect(within(row).getByText("A")).toBeTruthy();
    expect(within(row).queryByText("4")).toBeNull();
    expect(
      within(row).getByText("4 allée des Tilleuls").props.numberOfLines,
    ).toBe(2);
  });
});
