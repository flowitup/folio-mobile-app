import { screen, waitFor } from "@testing-library/react-native";

import {
  callsTo,
  ok,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

import ExpensesTab from "../../app/(app)/(tabs)/expenses";
import type { Worker } from "@/features/labor/labor-types";

/**
 * B8 (po.md: "besides their own days and pay…"; worker pickers are not reachable in worker
 * mode). Worker mode · Lương reuses the salaries section, whose worker picker listed every row
 * of `GET /projects/<id>/workers`. A plain worker now gets his own row only and no picker; the
 * months read are his. A worker an administrator gave "Xem lương người khác"
 * (`project:view_pay`) keeps the picker and the crew, as the server answers him (PO Q3, wave 6:
 * the grant is not overridden on the phone).
 */
const PROJECT_ID = "p1";

const OWN: Worker = {
  id: "w-own",
  project_id: PROJECT_ID,
  name: "Minh Worker",
  phone: null,
  daily_rate: 150,
  is_active: true,
  created_at: "2026-03-01T08:00:00Z",
  user_id: "u-member",
};
const COLLEAGUE: Worker = {
  ...OWN,
  id: "w-colleague",
  name: "Tuan Colleague",
  daily_rate: 120,
  user_id: null,
};

let mockScoped: string[] = [];
let mockWorkers: Worker[] = [];

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "u-member",
      email: "member@example.com",
      permissions: ["project:read", "user:read"],
      companies: [],
    },
  }),
}));
jest.mock("@/components/shell/shell-context", () => ({
  ...jest.requireActual("@/components/shell/shell-context"),
  useShell: () => ({
    sheet: null,
    openSheet: jest.fn(),
    toggleSheet: jest.fn(),
    closeSheet: jest.fn(),
    tabBarHeight: 72,
    setTabBarHeight: jest.fn(),
  }),
}));
jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => {
    const project = {
      id: PROJECT_ID,
      name: "Chantier Arcueil",
      company_id: "c1",
      // No `project:manage_labor`: the worker shell.
      my_permissions: mockScoped,
    };
    return {
      projects: [project],
      project,
      projectId: PROJECT_ID,
      isPending: false,
      isError: false,
      refetch: jest.fn(),
      select: jest.fn(),
    };
  },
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

const INVOICES_PATH = "/api/v1/projects/{project_id}/invoices";

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockImplementation(async (path: string) => {
    switch (path) {
      case "/api/v1/projects/{project_id}":
        return ok({
          id: PROJECT_ID,
          company_id: "c1",
          my_permissions: mockScoped,
        });
      case "/api/v1/projects/{project_id}/workers":
        return ok({ workers: mockWorkers, total: mockWorkers.length });
      case "/api/v1/notifications":
        return ok({ items: [], attendance_pending: [] });
      case "/api/v1/projects/{project_id}/labor-monthly-summary":
        return ok({ rows: [] });
      case INVOICES_PATH:
        return ok({ invoices: [], total: 0 });
      default:
        return ok({});
    }
  });
});

/** The `worker_id` of every labor-payments read the section made. */
function invoiceWorkerIds(): unknown[] {
  return callsTo(mockGet, INVOICES_PATH).map(
    (call) =>
      (call[1] as { params: { query?: { worker_id?: string } } }).params.query
        ?.worker_id,
  );
}

it("a worker granted Xem lương người khác (view_pay) keeps the worker picker and the crew", async () => {
  mockScoped = [
    "project:read",
    "project:log_own_attendance",
    "project:view_pay",
  ];
  // As the server answers a view_pay caller: the site's whole crew.
  mockWorkers = [COLLEAGUE, OWN];

  await renderWithProviders(<ExpensesTab />);

  expect(await screen.findByTestId("worker-salary-title")).toBeTruthy();
  // The picker stays and opens, as before, on the first active row: the colleague.
  expect(await screen.findByTestId("salaries-worker")).toHaveTextContent(
    /Tuan Colleague/,
  );
  await waitFor(() => expect(invoiceWorkerIds()).toContain(COLLEAGUE.id));
});

it("a plain worker (the server lists only their row): no worker picker either", async () => {
  mockScoped = ["project:read", "project:log_own_attendance"];
  mockWorkers = [OWN];

  await renderWithProviders(<ExpensesTab />);

  expect(await screen.findByTestId("salaries-totals")).toBeTruthy();
  expect(screen.queryByTestId("salaries-worker")).toBeNull();
  await waitFor(() => expect(invoiceWorkerIds()).toContain(OWN.id));
});
