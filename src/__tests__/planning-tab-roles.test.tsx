import type { QueryClient } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";

import i18n from "@/i18n";
import PlanningTab from "../../app/(app)/(tabs)/planning";
import { FloatingTabBar } from "@/components/shell/floating-tab-bar";
import type { Task } from "@/features/tasks/tasks-api";
import {
  MATRIX,
  MEMBERS,
  callsTo,
  ok,
  renderWithProviders as renderShared,
  tabBarProps,
} from "./helpers/release-qa-fixtures";

/**
 * Planning per company role. The backend gates list / create / edit / move on `project:read`
 * and only `DELETE /tasks/{id}` on `project:update`, so a member in worker mode gets the same
 * board as a manager — a third tab next to Attendance / Salary — without the Delete button.
 */
const PROJECT_ID = "p1";
const MEMBER_SCOPED = [...MATRIX.member];
const MANAGER_SCOPED = [...MATRIX.manager];
let mockScopedPermissions: string[] = MEMBER_SCOPED;

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
  usePathname: () => "/",
}));

// The JWT-wide list deliberately carries `project:update` (as it does for a manager elsewhere):
// the project's scoped `my_permissions` must decide alone — OR-ing the JWT back in would
// resurrect Delete for a member (or for a D8-denied manager).
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      email: "member@example.com",
      permissions: ["project:read", "project:update", "user:read"],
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

const mockShowToast = jest.fn();
jest.mock("@/components/ui/toast", () => {
  const actual = jest.requireActual("@/components/ui/toast");
  return {
    ...actual,
    showToast: (...args: unknown[]) => {
      mockShowToast(...args);
      return actual.showToast(...args);
    },
  };
});

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPut = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
    PUT: (...args: unknown[]) => mockPut(...args),
    PATCH: (...args: unknown[]) => mockPatch(...args),
    DELETE: (...args: unknown[]) => mockDelete(...args),
  },
}));

function task(id: string, title: string, position: number): Task {
  return {
    id,
    project_id: PROJECT_ID,
    title,
    description: null,
    status: "todo",
    priority: "high",
    assignee_id: null,
    due_date: null,
    labels: [],
    position,
    created_by: "u9",
    created_at: "2026-09-09T08:00:00Z",
    updated_at: "2026-09-09T08:00:00Z",
  };
}
const TASKS = [task("t1", "Poser le carrelage", 1), task("t2", "Joints", 2)];

let queryClient: QueryClient | undefined;
/** The shared render, keeping the client so the gcTime timer can be cleared after each test. */
async function renderWithProviders(ui: ReactElement) {
  const rendered = await renderShared(ui);
  queryClient = rendered.queryClient;
  return rendered;
}

beforeEach(() => {
  for (const mock of [
    mockGet,
    mockPost,
    mockPut,
    mockPatch,
    mockDelete,
    mockShowToast,
  ])
    mock.mockReset();
  mockGet.mockImplementation(async (path: string) => {
    if (path === "/api/v1/projects/{project_id}/tasks")
      return ok({ tasks: TASKS });
    // The member of this suite is a worker of the project: the shell only restricts an
    // account a worker row is linked to (#100).
    if (path === "/api/v1/projects/{project_id}/workers")
      return ok({ workers: [{ id: "w1", user_id: "u1" }] });
    if (path === "/api/v1/projects/{project_id}/members")
      return ok({ members: MEMBERS });
    return ok({ notifications: [], items: [], total: 0 });
  });
  mockPost.mockImplementation(async () =>
    ok(task("t3", "Commander le sable", 3)),
  );
  mockPatch.mockImplementation(async () => ok({ ...TASKS[0], status: "done" }));
});

// `gcTime: 0` leaves a garbage-collection timer behind otherwise (jest open-handle warning).
afterEach(() => {
  queryClient?.clear();
});

describe("planning tab · member (worker mode)", () => {
  beforeEach(() => {
    mockScopedPermissions = MEMBER_SCOPED;
  });

  it("renders the board with the project's tasks and the create button", async () => {
    await renderWithProviders(<PlanningTab />);

    expect(await screen.findByTestId("task-list")).toBeTruthy();
    expect(screen.getByText("Poser le carrelage")).toBeTruthy();
    expect(screen.getByText("Joints")).toBeTruthy();
    expect(screen.getByTestId("task-create")).toBeTruthy();
    expect(
      callsTo(mockGet, "/api/v1/projects/{project_id}/tasks")[0]?.[1],
    ).toEqual({ params: { path: { project_id: PROJECT_ID } } });
  });

  it("opens a task for editing without a Delete button (DELETE needs project:update)", async () => {
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    await fireEvent.press(screen.getByTestId("task-t1"));

    expect(screen.getByTestId("task-submit")).toBeTruthy();
    expect(screen.getByTestId("task-up-t1")).toBeTruthy();
    expect(screen.getByTestId("task-down-t1")).toBeTruthy();
    expect(screen.queryByTestId("task-delete-t1")).toBeNull();
  });

  it("creates a task from the sheet (POST needs only project:read)", async () => {
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    await fireEvent.press(screen.getByTestId("task-create"));
    await fireEvent.changeText(
      screen.getByTestId("task-title"),
      "Commander le sable",
    );
    await fireEvent.press(screen.getByTestId("task-submit"));

    await waitFor(() =>
      expect(
        callsTo(mockPost, "/api/v1/projects/{project_id}/tasks"),
      ).toHaveLength(1),
    );
    expect(
      callsTo(mockPost, "/api/v1/projects/{project_id}/tasks")[0][1],
    ).toEqual({
      params: { path: { project_id: PROJECT_ID } },
      body: {
        title: "Commander le sable",
        description: null,
        priority: "medium",
        status: "todo",
        due_date: null,
        labels: [],
        assignee_id: null,
      },
    });
  });

  it("marks a task done through the move route", async () => {
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    await fireEvent.press(screen.getByTestId("task-toggle-t1"));

    await waitFor(() =>
      expect(callsTo(mockPatch, "/api/v1/tasks/{task_id}/move")).toHaveLength(
        1,
      ),
    );
    expect(callsTo(mockPatch, "/api/v1/tasks/{task_id}/move")[0][1]).toEqual({
      params: { path: { task_id: "t1" } },
      body: { status: "done", before_id: null, after_id: null },
    });
  });

  it("gets Planning as a worker tab next to Attendance / Salary / Profile, still no Menu", async () => {
    await renderWithProviders(<FloatingTabBar {...tabBarProps()} />);

    // The roster has to answer before the Menu is ruled out for good.
    await waitFor(() => expect(screen.queryByTestId("tab-menu")).toBeNull());
    expect(screen.getByTestId("tab-index")).toBeTruthy();
    expect(screen.getByTestId("tab-expenses")).toBeTruthy();
    expect(screen.getByTestId("tab-labor")).toBeTruthy();
    expect(screen.getByTestId("tab-planning")).toBeTruthy();
    expect(screen.queryByTestId("tab-menu")).toBeNull();
    expect(screen.getByTestId("tab-planning").props.accessibilityLabel).toBe(
      i18n.t("tabs.planning"),
    );
  });
});

describe("planning tab · assignee (#101)", () => {
  beforeEach(() => {
    mockScopedPermissions = MEMBER_SCOPED;
    mockPut.mockImplementation(async () =>
      ok({ ...TASKS[0], assignee_id: "u-member" }),
    );
  });

  it("sends the picked project member as the assignee on create", async () => {
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    await fireEvent.press(screen.getByTestId("task-create"));
    await fireEvent.changeText(
      screen.getByTestId("task-title"),
      "Commander le sable",
    );
    await fireEvent.press(await screen.findByTestId("task-assignee"));
    await fireEvent.press(screen.getByTestId("task-assignee-option-u-member"));
    await fireEvent.press(screen.getByTestId("task-submit"));

    await waitFor(() =>
      expect(
        callsTo(mockPost, "/api/v1/projects/{project_id}/tasks"),
      ).toHaveLength(1),
    );
    expect(
      (
        callsTo(mockPost, "/api/v1/projects/{project_id}/tasks")[0][1] as {
          body: { assignee_id: string | null };
        }
      ).body.assignee_id,
    ).toBe("u-member");
  });

  it("sends the assignee on edit too, and unassigns through the clear row", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/api/v1/projects/{project_id}/tasks")
        return ok({ tasks: [{ ...TASKS[0], assignee_id: "u-member" }] });
      if (path === "/api/v1/projects/{project_id}/workers")
        return ok({ workers: [{ id: "w1", user_id: "u1" }] });
      if (path === "/api/v1/projects/{project_id}/members")
        return ok({ members: MEMBERS });
      return ok({ notifications: [], items: [], total: 0 });
    });
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    // The card names whoever holds the task, so the board reads without opening the sheet.
    expect(await screen.findByTestId("task-assignee-t1")).toHaveTextContent(
      "Minh Worker",
    );

    await fireEvent.press(screen.getByTestId("task-t1"));
    await fireEvent.press(await screen.findByTestId("task-assignee"));
    await fireEvent.press(screen.getByTestId("task-assignee-option-none"));
    await fireEvent.press(screen.getByTestId("task-submit"));

    await waitFor(() =>
      expect(callsTo(mockPut, "/api/v1/tasks/{task_id}")).toHaveLength(1),
    );
    expect(
      (
        callsTo(mockPut, "/api/v1/tasks/{task_id}")[0][1] as {
          body: { assignee_id: string | null };
        }
      ).body.assignee_id,
    ).toBeNull();
  });

  it("shows an assignee outside the project's members instead of 'Unassigned'", async () => {
    // A company admin reads every project, so the API accepts them as assignee, but
    // `/members` lists only the people assigned to the project.
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/api/v1/projects/{project_id}/tasks")
        return ok({ tasks: [{ ...TASKS[0], assignee_id: "u-admin" }] });
      if (path === "/api/v1/projects/{project_id}/workers")
        return ok({ workers: [{ id: "w1", user_id: "u1" }] });
      if (path === "/api/v1/projects/{project_id}/members")
        return ok({ members: MEMBERS });
      return ok({ notifications: [], items: [], total: 0 });
    });
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    const other = i18n.t("tasks.assigneeOther");
    expect(await screen.findByTestId("task-assignee-t1")).toHaveTextContent(
      other,
    );

    await fireEvent.press(screen.getByTestId("task-t1"));
    // The Select's chevron icon renders a glyph next to the label.
    expect(screen.getByTestId("task-assignee")).toHaveTextContent(other, {
      exact: false,
    });
    await fireEvent.press(screen.getByTestId("task-submit"));

    await waitFor(() =>
      expect(callsTo(mockPut, "/api/v1/tasks/{task_id}")).toHaveLength(1),
    );
    expect(
      (
        callsTo(mockPut, "/api/v1/tasks/{task_id}")[0][1] as {
          body: { assignee_id: string | null };
        }
      ).body.assignee_id,
    ).toBe("u-admin");
  });
});

describe("planning tab · edit toasts", () => {
  beforeEach(() => {
    mockScopedPermissions = MEMBER_SCOPED;
    mockPut.mockImplementation(async () => ok(TASKS[0]));
  });

  async function editT1(status?: string) {
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");
    await fireEvent.press(screen.getByTestId("task-t1"));
    if (status) {
      await fireEvent.press(screen.getByTestId("task-status"));
      await fireEvent.press(screen.getByTestId(`task-status-option-${status}`));
    }
    await fireEvent.press(screen.getByTestId("task-submit"));
  }

  it("toasts Saved once when an edit also moves the task to another lane", async () => {
    await editT1("done");

    await waitFor(() =>
      expect(callsTo(mockPatch, "/api/v1/tasks/{task_id}/move")).toHaveLength(
        1,
      ),
    );
    await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
    expect(mockShowToast.mock.calls).toEqual([
      [i18n.t("common.saved"), "success"],
    ]);
  });

  it("toasts Saved once for an edit that keeps the lane", async () => {
    await editT1();

    await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
    expect(mockShowToast.mock.calls).toEqual([
      [i18n.t("common.saved"), "success"],
    ]);
    expect(callsTo(mockPatch, "/api/v1/tasks/{task_id}/move")).toHaveLength(0);
  });
});

describe("planning tab · manager", () => {
  beforeEach(() => {
    mockScopedPermissions = MANAGER_SCOPED;
  });

  it("keeps the Delete button in the edit sheet", async () => {
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    await fireEvent.press(screen.getByTestId("task-t1"));

    expect(screen.getByTestId("task-delete-t1")).toBeTruthy();
  });

  it("keeps the four project tabs plus the Menu", async () => {
    await renderWithProviders(<FloatingTabBar {...tabBarProps()} />);

    expect(screen.getByTestId("tab-labor")).toBeTruthy();
    expect(screen.getByTestId("tab-planning")).toBeTruthy();
    expect(screen.getByTestId("tab-menu")).toBeTruthy();
  });
});

describe("planning tab · due dates (Mac #47)", () => {
  beforeEach(() => {
    mockScopedPermissions = MANAGER_SCOPED;
    jest.useFakeTimers({
      now: new Date("2026-10-16T10:00:00Z"),
      doNotFake: ["nextTick", "setImmediate"],
    });
  });
  afterEach(() => jest.useRealTimers());

  it("shows the year outside the current one and colours an open overdue task", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/api/v1/projects/{project_id}/tasks")
        return ok({
          tasks: [
            { ...task("t1", "En retard", 1), due_date: "2026-10-10" },
            { ...task("t2", "L'an prochain", 2), due_date: "2027-01-05" },
          ],
        });
      if (path === "/api/v1/projects/{project_id}/members")
        return ok({ members: MEMBERS });
      return ok({ notifications: [], items: [], total: 0 });
    });
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("task-list");

    const overdue = screen.getByTestId("task-due-t1");
    expect(overdue).toHaveTextContent("10/10");
    expect(overdue.props.className).toContain("text-negative");
    expect(screen.getByTestId("task-due-t2")).toHaveTextContent("05/01/2027");
    expect(screen.getByTestId("task-due-t2").props.className).toContain(
      "text-muted",
    );
  });
});
