import { screen, waitFor } from "@testing-library/react-native";
import type { ComponentType } from "react";
import { StyleSheet } from "react-native";

import "@/i18n";
import OverviewTab from "../../app/(app)/(tabs)/index";
import ExpensesTab from "../../app/(app)/(tabs)/expenses";
import LaborTab from "../../app/(app)/(tabs)/labor";
import PlanningTab from "../../app/(app)/(tabs)/planning";
import {
  CHAT_FAB_RESERVE,
  PROJECT_TAB_PATHS,
} from "@/components/shell/chat-fab";
import type { Worker } from "@/features/labor/labor-types";
import {
  WORKER_TUAN,
  WORKERS,
  answerGet,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * The chat button floats over the four project tabs and is mounted after the screen, so a row
 * left under it cannot be tapped (J1-009, J2-020, J3-005, D2-007, D3-018, J2-010). Every screen
 * any role gets on those tabs ends its scroll content with the button's room. Before this, the
 * worker's Lương and Hồ sơ tabs and the reserved-area tab did not.
 */
let mockPersona: Persona = persona("manager");
let mockWorkers: Worker[] = WORKERS;
let mockChat = true;

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
  usePathname: () => "/",
}));

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockPersona.user }),
}));

jest.mock("@/features/dashboard/weather-api", () => ({
  useSiteWeather: () => ({ data: null, isPending: false, isError: false }),
}));

jest.mock("@/components/shell/shell-context", () => {
  const fixtures = jest.requireActual("./helpers/release-qa-fixtures");
  return {
    ...jest.requireActual("@/components/shell/shell-context"),
    useShell: () => fixtures.SHELL,
  };
});

jest.mock("@/features/projects/selected-project", () => {
  const fixtures = jest.requireActual("./helpers/release-qa-fixtures");
  return { useSelectedProject: () => fixtures.selectedProject(mockPersona) };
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

/** The screen each path of the chat button renders. */
const ROUTES: Record<string, ComponentType> = {
  "/": OverviewTab,
  "/expenses": ExpensesTab,
  "/labor": LaborTab,
  "/planning": PlanningTab,
};

/** Who sees which screen on those paths: full shell, worker shell, reserved area. */
const VIEWERS: Record<string, () => { who: Persona; workers: Worker[] }> = {
  manager: () => ({ who: persona("manager"), workers: WORKERS }),
  // Linked to Minh: worker mode (own attendance, salary, profile).
  worker: () => ({ who: persona("member"), workers: WORKERS }),
  // Linked to nobody, no pay access: the labor and money tabs are reserved.
  "unlinked member": () => ({ who: persona("member"), workers: [WORKER_TUAN] }),
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockImplementation((path: string, options?: unknown) =>
    answerGet(() => mockPersona, { chat: mockChat, workers: mockWorkers })(
      path,
      options as never,
    ),
  );
});

/** Bottom paddings of the rendered views and scroll contents. */
function bottomPaddings(): number[] {
  return screen.container
    .queryAll(() => true)
    .flatMap((node) =>
      [node.props.style, node.props.contentContainerStyle].map(
        (style) => StyleSheet.flatten(style)?.paddingBottom,
      ),
    )
    .filter((value): value is number => typeof value === "number");
}

it("covers every path the chat button floats over", () => {
  expect(Object.keys(ROUTES).sort()).toEqual([...PROJECT_TAB_PATHS].sort());
});

describe.each(Object.keys(ROUTES))("%s", (path) => {
  it.each(Object.keys(VIEWERS))(
    "ends the %s's screen with the chat button's room",
    async (viewer) => {
      const { who, workers } = VIEWERS[viewer]();
      mockPersona = who;
      mockWorkers = workers;
      mockChat = true;
      const Screen = ROUTES[path];
      await renderWithProviders(<Screen />);

      await waitFor(() => expect(bottomPaddings()).toContain(CHAT_FAB_RESERVE));
    },
  );
});

describe("without chat", () => {
  it.each([
    ["/expenses", "worker"],
    ["/labor", "worker"],
    ["/expenses", "unlinked member"],
  ])("%s keeps its own end padding for the %s", async (path, viewer) => {
    const { who, workers } = VIEWERS[viewer]();
    mockPersona = who;
    mockWorkers = workers;
    mockChat = false;
    const Screen = ROUTES[path];
    const { queryClient } = await renderWithProviders(<Screen />);

    // Every request answered, the feature flags included.
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(bottomPaddings()).not.toContain(CHAT_FAB_RESERVE);
  });
});
