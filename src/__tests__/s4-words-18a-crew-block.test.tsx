import { fireEvent, screen } from "@testing-library/react-native";

import { WorkerAttendanceTab } from "@/features/labor/worker-attendance-tab";
import type { RosterRow } from "@/features/labor/roster-api";
import {
  ENTRIES,
  ROSTER,
  TODAY,
  WORKED_DAY_A,
  answerGet,
  containing,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

/**
 * S4-W-1 [18A] (owner 2026-12-08 20:26Z; PO round 1, row 30): worker.status.absent reads
 * "Chưa chấm" because its one place on the phone is the crew block "Đội trên công trình",
 * drawn for today only (B8). This pins both halves: today a crew member with no entry yet
 * reads "Chưa chấm", and on another day the block, and so the word, is not drawn. If a later
 * screen draws this status for a past day, it takes the web rule (row 7) instead.
 */
const mockPersona = persona("member");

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
  useAuth: () => ({ user: mockPersona.user }),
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

const ROSTER_PATH = "/api/v1/projects/{project_id}/labor/roster";

/** Today's crew with one more person nobody has logged yet: the API says `absent`. */
const ROSTER_WITH_NOT_LOGGED: RosterRow[] = [
  ...ROSTER,
  { worker_id: "w-not-logged", name: "Thợ C", status: "absent", hours: 0, day_type: null },
];

beforeEach(() => {
  mockGet.mockReset();
  const fallback = answerGet(() => mockPersona, { entries: ENTRIES });
  mockGet.mockImplementation((path: string, options?: unknown) =>
    path === ROSTER_PATH
      ? Promise.resolve(ok({ rows: ROSTER_WITH_NOT_LOGGED }))
      : fallback(path, options as never),
  );
});

it("today: a crew member with no entry yet reads \"Chưa chấm\", never \"Vắng mặt\"", async () => {
  await renderWithProviders(<WorkerAttendanceTab />);

  const block = await screen.findByTestId("worker-roster");
  expect(await screen.findByText("Thợ C")).toBeTruthy();
  expect(block).toHaveTextContent(containing("Chưa chấm"));
  expect(screen.queryByText(/Vắng mặt/)).toBeNull();
});

it("another day: the crew block is not drawn, so neither word shows", async () => {
  expect(WORKED_DAY_A).not.toBe(TODAY);
  await renderWithProviders(<WorkerAttendanceTab />);
  await screen.findByTestId("worker-roster");

  await fireEvent.press(await screen.findByTestId("worker-entry-e-minh-1"));

  expect(screen.queryByTestId("worker-roster")).toBeNull();
  expect(screen.queryByText("Thợ C")).toBeNull();
  expect(screen.queryByText(/Chưa chấm/)).toBeNull();
  expect(screen.queryByText(/Vắng mặt/)).toBeNull();
});
