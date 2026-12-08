import { screen, waitFor } from "@testing-library/react-native";

import i18n from "@/i18n";
import LaborRolesScreen from "../../app/(app)/(tabs)/settings/labor-roles";
import PaymentMethodsScreen from "../../app/(app)/(tabs)/settings/payment-methods";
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
 * B8 = A, SM ruling D2 (TL should-fix of 16:22Z): Cài đặt has no row for "Phương thức thanh
 * toán" or "Vai trò nhân công" for a worker, but both screens still opened by address (a typed
 * URL on the web build, a deep link). A worker who lands on one is sent back to Cài đặt without
 * the list being read; while the worker's roster loads the screen waits. Client only: an admin,
 * and a member not linked to a worker row, open both screens as before.
 */
let mockPersona: Persona = persona("member");
const mockRedirect = jest.fn();

jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockPersona.user, refreshUser: jest.fn() }),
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

/** `who` on the site whose worker rows are `workers`; every GET answered by the fixtures. */
function serve(who: Persona, workers = [WORKER_MINH, WORKER_TUAN]) {
  mockPersona = who;
  mockGet.mockImplementation((path: string, options?: unknown) =>
    answerGet(() => mockPersona, { workers })(path, options as never),
  );
}

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});

beforeEach(() => {
  mockGet.mockReset();
  mockRedirect.mockReset();
});

describe.each([
  ["Phương thức thanh toán", PaymentMethodsScreen, METHODS_PATH],
  ["Vai trò nhân công", LaborRolesScreen, ROLES_PATH],
])("%s, opened by address", (title, Screen, listPath) => {
  it("a worker is sent back to Cài đặt, and the list is not read", async () => {
    serve(persona("member"));
    const { queryClient } = await renderWithProviders(<Screen />);

    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith("/settings"));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(callsTo(mockGet, WORKERS_PATH)).toHaveLength(1);
    expect(callsTo(mockGet, listPath)).toHaveLength(0);
    expect(screen.queryByText(title)).toBeNull();
  });

  it("while the worker's roster loads, the screen waits: no list, no redirect yet", async () => {
    serve(persona("member"));
    // The roster never answers in this test.
    mockGet.mockImplementation((path: string, options?: unknown) =>
      path === WORKERS_PATH
        ? new Promise(() => undefined)
        : answerGet(() => mockPersona)(path, options as never),
    );
    await renderWithProviders(<Screen />);

    expect(
      await screen.findByTestId(
        listPath === METHODS_PATH ? "pm-gate-pending" : "roles-gate-pending",
      ),
    ).toBeTruthy();
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(callsTo(mockGet, listPath)).toHaveLength(0);
  });

  it("an admin opens it as before", async () => {
    serve(persona("admin"));
    await renderWithProviders(<Screen />);

    await waitFor(() =>
      expect(callsTo(mockGet, listPath).length).toBeGreaterThan(0),
    );
    expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("a member not linked to a worker row of the site opens it as before", async () => {
    serve(persona("member"), [WORKER_TUAN]);
    await renderWithProviders(<Screen />);

    await waitFor(() =>
      expect(callsTo(mockGet, listPath).length).toBeGreaterThan(0),
    );
    expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
