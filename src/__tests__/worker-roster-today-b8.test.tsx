import { fireEvent, screen } from "@testing-library/react-native";

import { WorkerAttendanceTab } from "@/features/labor/worker-attendance-tab";
import { formatDate } from "@/lib/format/date";
import {
  ENTRIES,
  TODAY,
  WORKED_DAY_A,
  answerGet,
  callsTo,
  containing,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

/**
 * B8 (S3-MOB-11; po.md B8, PO ruling 15:29Z in po-check-wave5 Q2): in worker mode the block
 * "Đội trên công trình — <ngày>" is today's crew only. The server (S3-BE-8) lists the people
 * logged today on this site, and on another day only the worker's own line, so on another day
 * the block is not drawn and the day card shows the worker's own day, as before.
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

/** The dates the roster was asked for. */
function rosterDates(): (string | undefined)[] {
  return callsTo(mockGet, ROSTER_PATH).map(
    (call) =>
      (call[1] as { params: { query?: { date?: string } } }).params.query?.date,
  );
}

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockImplementation((path: string, options?: unknown) =>
    answerGet(() => mockPersona, { entries: ENTRIES })(path, options as never),
  );
});

it("today: the block shows today's crew, read for today", async () => {
  await renderWithProviders(<WorkerAttendanceTab />);

  const block = await screen.findByTestId("worker-roster");
  expect(block).toHaveTextContent(
    containing(`Đội trên công trình — ${formatDate(TODAY)}`),
  );
  expect(await screen.findByText("Tuan Worker")).toBeTruthy();
  expect(rosterDates().length).toBeGreaterThan(0);
  expect(rosterDates().every((date) => date === TODAY)).toBe(true);
});

it("another day: no crew block, the day card shows that day, no roster read for it", async () => {
  expect(WORKED_DAY_A).not.toBe(TODAY);
  await renderWithProviders(<WorkerAttendanceTab />);
  await screen.findByTestId("worker-roster");

  await fireEvent.press(await screen.findByTestId("worker-entry-e-minh-1"));

  expect(screen.getByTestId("worker-log-card")).toHaveTextContent(
    containing(formatDate(WORKED_DAY_A)),
  );
  expect(screen.queryByTestId("worker-roster")).toBeNull();
  expect(screen.queryByText(/Đội trên công trình/)).toBeNull();
  expect(screen.queryByText(/xếp lịch/)).toBeNull();
  expect(rosterDates().every((date) => date === TODAY)).toBe(true);
});
