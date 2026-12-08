import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { backOr } from "@/lib/navigation/back-or";
import InvoiceDetailScreen from "../../app/(app)/(tabs)/projects/[id]/invoices/[invoiceId]/index";
import {
  INVOICE_MATERIALS,
  PROJECT_ID,
  answerGet,
  callsTo,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

/**
 * Leaving a screen after a save or a delete. A screen opened by a deep link or a push has no
 * history, so a bare `router.back()` did nothing: the deleted expense stayed on screen with
 * live actions. `backOr` replaces it with its parent list instead.
 */
function fakeRouter(canGoBack: boolean) {
  return {
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: jest.fn(() => canGoBack),
  };
}

describe("backOr", () => {
  it("goes back where the user came from when there is history", () => {
    const router = fakeRouter(true);
    backOr(router, "/billing");
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("replaces the screen with its parent list when there is no history", () => {
    const router = fakeRouter(false);
    backOr(router, "/billing");
    expect(router.replace).toHaveBeenCalledWith("/billing");
    expect(router.back).not.toHaveBeenCalled();
  });
});

const mockRouter = {
  push: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => false),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({
    id: "p1",
    invoiceId: "materials",
  }),
  useFocusEffect: () => undefined,
  useNavigation: () => ({ dispatch: jest.fn() }),
}));

const mockPersona = persona("manager");
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockPersona.user }),
}));

jest.mock("@/components/shell/shell-context", () => {
  const fixtures = jest.requireActual("./helpers/release-qa-fixtures");
  return {
    ...jest.requireActual("@/components/shell/shell-context"),
    useShell: () => fixtures.SHELL,
  };
});

jest.mock("expo-print", () => ({ printToFileAsync: jest.fn() }));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => false),
  shareAsync: jest.fn(),
}));
jest.mock("@/lib/files/pick", () => ({
  captureImage: jest.fn(),
  pickDocuments: jest.fn(),
  pickImages: jest.fn(),
}));

const mockGet = jest.fn();
const mockDelete = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    PUT: jest.fn(),
    PATCH: jest.fn(),
    DELETE: (...args: unknown[]) => mockDelete(...args),
  },
}));

describe("invoice detail · delete after a deep link", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouter.canGoBack.mockReturnValue(false);
    mockGet.mockImplementation(answerGet(() => mockPersona));
    mockDelete.mockImplementation(async () => ok(null));
  });

  it("lands on the expenses list instead of staying on the deleted expense", async () => {
    // The route params above name these fixtures (a mock factory cannot import them).
    expect([PROJECT_ID, INVOICE_MATERIALS.id]).toEqual(["p1", "materials"]);
    await renderWithProviders(<InvoiceDetailScreen />);

    await fireEvent.press(await screen.findByTestId("invoice-delete"));
    await fireEvent.press(screen.getByTestId("confirm-ok"));

    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/(tabs)/expenses"),
    );
    expect(
      callsTo(
        mockDelete,
        "/api/v1/projects/{project_id}/invoices/{invoice_id}",
      ),
    ).toHaveLength(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("still goes back to the list it came from when there is history", async () => {
    mockRouter.canGoBack.mockReturnValue(true);
    await renderWithProviders(<InvoiceDetailScreen />);

    await fireEvent.press(await screen.findByTestId("invoice-delete"));
    await fireEvent.press(screen.getByTestId("confirm-ok"));

    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
