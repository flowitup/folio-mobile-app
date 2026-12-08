import type { QueryClient } from "@tanstack/react-query";
import { fireEvent, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";

import i18n from "@/i18n";
import PlanningTab from "../../app/(app)/(tabs)/planning";
import type { ProjectMember } from "@/features/projects/members-api";
import type { Task } from "@/features/tasks/tasks-api";
import {
  MATRIX,
  ok,
  renderWithProviders as renderShared,
} from "./helpers/release-qa-fixtures";

/**
 * D1 (owner card 17:36Z): a worker of the site gets only names and roles from the server, so
 * every other row of `/projects/<id>/members` comes with `email` and `phone` null (the own row
 * stays whole). Kế hoạch must still name every assignee, on the card and in the picker: the
 * name, else the role word the members table shows ("Quản trị viên", "Quản lý", "Thành viên"),
 * never an id, never an empty label, and no crash on the null contacts. Admins and managers
 * get the contacts as before: a row without a name then reads as its e-mail, as before.
 */
const PROJECT_ID = "p1";
let mockScopedPermissions: string[] = [...MATRIX.member];

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
    setParams: jest.fn(),
  }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
  usePathname: () => "/planning",
}));

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      email: "long@example.com",
      permissions: ["project:read", "user:read"],
      companies: [{ id: "c1", name: "ANN ECO", role: "member" }],
    },
  }),
}));

jest.mock("@/components/shell/shell-context", () => ({
  ...jest.requireActual("@/components/shell/shell-context"),
  useShell: () => ({
    sheet: null,
    closeSheet: jest.fn(),
    openSheet: jest.fn(),
    toggleSheet: jest.fn(),
    tabBarHeight: 0,
    setTabBarHeight: jest.fn(),
  }),
}));

jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({
    projectId: PROJECT_ID,
    project: {
      id: PROJECT_ID,
      name: "Chantier Arcueil",
      my_permissions: mockScopedPermissions,
    },
    projects: [],
    isPending: false,
    isError: false,
    refetch: jest.fn(),
    select: jest.fn(),
  }),
}));

const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    PUT: jest.fn(),
    PATCH: jest.fn(),
    DELETE: jest.fn(),
  },
}));

function member(
  user_id: string,
  role_name: string,
  display_name: string | null,
  contact: { email: string | null; phone: string | null } = {
    email: null,
    phone: null,
  },
): ProjectMember {
  return {
    user_id,
    display_name,
    role_name,
    joined_at: "2026-09-01T08:00:00Z",
    ...contact,
  };
}

/** The answer a worker of the site gets: the own row whole, everyone else without contact. */
const WORKER_VIEW: ProjectMember[] = [
  member("u1", "member", "Long Phạm", {
    email: "long@example.com",
    phone: "+33600000001",
  }),
  member("u-named", "member", "Minh Worker"),
  member("u-nameless-member", "member", null),
  member("u-nameless-manager", "manager", null),
  member("u-nameless-admin", "admin", null),
];

function task(id: string, assignee_id: string | null, position: number): Task {
  return {
    id,
    project_id: PROJECT_ID,
    title: `Task ${id}`,
    description: null,
    status: "todo",
    priority: "medium",
    assignee_id,
    due_date: null,
    labels: [],
    position,
    created_by: "u9",
    created_at: "2026-09-09T08:00:00Z",
    updated_at: "2026-09-09T08:00:00Z",
  };
}
const TASKS = [
  task("t1", "u-nameless-member", 1),
  task("t2", "u-nameless-manager", 2),
  task("t3", "u-named", 3),
  task("t4", "u-nameless-admin", 4),
];

function answer(members: ProjectMember[]) {
  return async (path: string) => {
    if (path === "/api/v1/projects/{project_id}/tasks")
      return ok({ tasks: TASKS });
    if (path === "/api/v1/projects/{project_id}/workers")
      return ok({ workers: [{ id: "w1", user_id: "u1" }] });
    if (path === "/api/v1/projects/{project_id}/members")
      return ok({ members });
    return ok({ notifications: [], items: [], total: 0 });
  };
}

let queryClient: QueryClient | undefined;
async function renderWithProviders(ui: ReactElement) {
  const rendered = await renderShared(ui);
  queryClient = rendered.queryClient;
  return rendered;
}

beforeEach(async () => {
  mockGet.mockReset();
  mockScopedPermissions = [...MATRIX.member];
  await i18n.changeLanguage("vi");
});

afterEach(() => {
  queryClient?.clear();
});

afterAll(async () => {
  await i18n.changeLanguage("vi");
});

const NO_ID_OR_CONTACT = /#|u-nameless|@|\+33/;

describe("Kế hoạch · D1, a worker gets names and roles only", () => {
  it("names every assignee on the cards: the name, else the members table's role word", async () => {
    mockGet.mockImplementation(answer(WORKER_VIEW));
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    const expected: Record<string, string> = {
      t1: "Thành viên",
      t2: "Quản lý",
      t3: "Minh Worker",
      t4: "Quản trị viên",
    };
    for (const [id, label] of Object.entries(expected)) {
      const line = await screen.findByTestId(`task-assignee-${id}`);
      expect(line).toHaveTextContent(label);
      expect(line).not.toHaveTextContent(NO_ID_OR_CONTACT);
    }
    // The same words as the members table's badge (`companies.x.*`): nothing new.
    expect(screen.getByTestId("task-assignee-t1")).toHaveTextContent(
      i18n.t("companies.x.member"),
    );
  });

  it("offers every member in the picker with a label, none empty, none an id or a contact", async () => {
    mockGet.mockImplementation(answer(WORKER_VIEW));
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    await fireEvent.press(screen.getByTestId("task-t1"));
    // The sheet opens on the task's own assignee, by its role word.
    expect(screen.getByTestId("task-assignee")).toHaveTextContent(
      "Thành viên",
      { exact: false },
    );
    await fireEvent.press(screen.getByTestId("task-assignee"));

    const options: Record<string, string> = {
      u1: "Long Phạm",
      "u-named": "Minh Worker",
      "u-nameless-member": "Thành viên",
      "u-nameless-manager": "Quản lý",
      "u-nameless-admin": "Quản trị viên",
    };
    for (const [userId, label] of Object.entries(options)) {
      const option = screen.getByTestId(`task-assignee-option-${userId}`);
      expect(within(option).getByText(label)).toBeTruthy();
      expect(option).not.toHaveTextContent(NO_ID_OR_CONTACT);
    }
  });

  it("reads the role words in French and English too (the existing fr / en strings)", async () => {
    mockGet.mockImplementation(answer(WORKER_VIEW));
    await i18n.changeLanguage("fr");
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");
    expect(await screen.findByTestId("task-assignee-t1")).toHaveTextContent(
      "Membre",
    );
    expect(screen.getByTestId("task-assignee-t2")).toHaveTextContent("Manager");
    expect(screen.getByTestId("task-assignee-t4")).toHaveTextContent("Admin");
    queryClient?.clear();

    await i18n.changeLanguage("en");
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");
    expect(await screen.findByTestId("task-assignee-t1")).toHaveTextContent(
      "Member",
    );
  });

  it("an admin or manager still reads a nameless member by contact, as before D1", async () => {
    mockScopedPermissions = [...MATRIX.manager];
    mockGet.mockImplementation(
      answer([
        member("u-nameless-member", "member", null, {
          email: "lan@example.com",
          phone: "+33600000002",
        }),
        member("u-nameless-manager", "manager", null, {
          email: "phone-33600000003@no-email.folio.flowitup.com",
          phone: "+33600000003",
        }),
      ]),
    );
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    expect(await screen.findByTestId("task-assignee-t1")).toHaveTextContent(
      "lan@example.com",
    );
    // A phone sign-up reads as its number, never as the synthetic address.
    expect(screen.getByTestId("task-assignee-t2")).toHaveTextContent(
      "+33 6 00 00 00 03",
    );
  });
});
