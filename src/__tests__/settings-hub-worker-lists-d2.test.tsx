import { screen, waitFor } from "@testing-library/react-native";

import i18n from "@/i18n";
import SettingsHub from "../../app/(app)/(tabs)/settings/index";
import {
  WORKER_MINH,
  WORKER_TUAN,
  answerGet,
  callsTo,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * B8 = A, "ẩn hai danh sách của công ty" (Part B line 17 closed by it, SM ruling D2 of wave 6):
 * a worker, i.e. a member in worker mode on the selected site, does not see "Phương thức thanh
 * toán" and "Vai trò nhân công" in Cài đặt, and the hub does not read their counts. Client only:
 * nothing else changes. A member who is not linked to a worker row of the site keeps the normal
 * shell and both rows, and so does a company manager in worker mode, who may edit the roles.
 */
let mockPersona: Persona = persona("member");

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: mockPersona.user,
    signOut: jest.fn(),
    refreshUser: jest.fn(),
  }),
}));
jest.mock("@/theme/theme-preference", () => ({
  useThemePreference: () => ({ preference: "system" }),
}));
jest.mock("@/features/projects/selected-project", () => {
  const fixtures = jest.requireActual("./helpers/release-qa-fixtures");
  return {
    useSelectedProject: () => fixtures.selectedProject(mockPersona),
    useOptionalSelectedProject: () => fixtures.selectedProject(mockPersona),
  };
});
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

const WORKERS_PATH = "/api/v1/projects/{project_id}/workers";
const METHODS_PATH = "/api/v1/companies/{company_id}/payment-methods";
const ROLES_PATH = "/api/v1/labor/roles";

/** Renders the hub for `who`, the site's worker rows being `workers`; waits for both reads. */
async function renderHub(who: Persona, workers = [WORKER_MINH, WORKER_TUAN]) {
  mockPersona = who;
  mockGet.mockImplementation((path: string, options?: unknown) =>
    answerGet(() => mockPersona, { workers })(path, options as never),
  );
  const { queryClient } = await renderWithProviders(<SettingsHub />);
  // The company row's value is there once the company list has answered…
  expect(await screen.findByText("Folio QA")).toBeTruthy();
  // …and the site's worker rows have answered too: worker mode is decided, not pending.
  await waitFor(() => expect(callsTo(mockGet, WORKERS_PATH)).toHaveLength(1));
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
}

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});

beforeEach(() => {
  mockGet.mockReset();
});

it("a worker (member in worker mode): neither list in Cài đặt, and their counts are not read", async () => {
  await renderHub(persona("member"));

  // The rows a worker keeps are there…
  expect(screen.getByTestId("settings-companies")).toBeTruthy();
  expect(screen.getByTestId("settings-notifications")).toBeTruthy();
  // …the company's two lists are not.
  await waitFor(() =>
    expect(screen.queryByTestId("settings-payment-methods")).toBeNull(),
  );
  expect(screen.queryByTestId("settings-labor-roles")).toBeNull();
  expect(screen.queryByText("Phương thức thanh toán")).toBeNull();
  expect(screen.queryByText("Vai trò nhân công")).toBeNull();
  expect(callsTo(mockGet, METHODS_PATH)).toHaveLength(0);
  expect(callsTo(mockGet, ROLES_PATH)).toHaveLength(0);
});

it("a worker granted Xem lương người khác (view_pay) has neither list either (PO Q3)", async () => {
  const member = persona("member");
  // A D8 grant on this site only: in `my_permissions`, not in the company-wide matrix.
  await renderHub({
    ...member,
    scoped: [...member.scoped, "project:view_pay"],
  });

  await waitFor(() =>
    expect(screen.queryByTestId("settings-payment-methods")).toBeNull(),
  );
  expect(screen.queryByTestId("settings-labor-roles")).toBeNull();
  expect(callsTo(mockGet, METHODS_PATH)).toHaveLength(0);
  expect(callsTo(mockGet, ROLES_PATH)).toHaveLength(0);
});

it("a member not linked to a worker row of the site (normal shell) keeps both rows", async () => {
  await renderHub(persona("member"), [WORKER_TUAN]);

  expect(await screen.findByTestId("settings-payment-methods")).toBeTruthy();
  expect(screen.getByTestId("settings-labor-roles")).toBeTruthy();
});

it("a company manager in worker mode on this site keeps both rows: he may edit the roles", async () => {
  const manager = persona("manager", { deny: ["project:manage_labor"] });
  await renderHub(manager, [
    { ...WORKER_MINH, user_id: manager.user.id },
    WORKER_TUAN,
  ]);

  expect(await screen.findByTestId("settings-payment-methods")).toBeTruthy();
  expect(screen.getByTestId("settings-labor-roles")).toBeTruthy();
});
