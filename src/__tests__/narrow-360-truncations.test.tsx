import { fireEvent, render, screen } from "@testing-library/react-native";
import { Profiler } from "react";
import { Text } from "react-native";

import i18n from "@/i18n";
import PlanningTab from "../../app/(app)/(tabs)/planning";
import { FrenchPhoneField } from "@/components/auth/french-phone-field";
import { EdgeFadeScrollView } from "@/components/ui/edge-fade-scroll-view";
import { WorkerAttendanceTab } from "@/features/labor/worker-attendance-tab";
import {
  answerGet,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * 360 dp truncations (J1-021, J2-017, D2-011, D2-009, J1-022): the Kế hoạch lane row is cut
 * with no cue, the worker-mode title is squeezed by the month pill, and the phone field ran
 * past the screen edge in the browser build. Jest has no layout engine, so the row widths of a
 * 360 dp phone are fed in through the layout and scroll events the scroller listens to.
 */
let mockPersona: Persona = persona("manager");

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
  usePathname: () => "/planning",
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

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});

afterAll(async () => {
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockImplementation((path: string, options?: unknown) =>
    answerGet(() => mockPersona)(path, options as never),
  );
});

/** A 360 dp phone: the row is 360 wide, its five lanes 480. */
async function layOut(testID: string, width: number, contentWidth: number) {
  const scroller = screen.getByTestId(testID);
  await fireEvent(scroller, "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 44 } },
  });
  await fireEvent(scroller, "contentSizeChange", contentWidth, 44);
  return scroller;
}

async function scrollTo(testID: string, x: number) {
  await fireEvent.scroll(screen.getByTestId(testID), {
    nativeEvent: {
      contentOffset: { x, y: 0 },
      contentSize: { width: 480, height: 44 },
      layoutMeasurement: { width: 360, height: 44 },
    },
  });
}

describe("edge fade scroller", () => {
  async function renderRow() {
    await render(
      <EdgeFadeScrollView testID="row" fadeColor="#f5f1ea">
        <Text>Việc tồn đọng · Cần làm · Đang làm · Bị chặn · Xong</Text>
      </EdgeFadeScrollView>,
    );
  }

  it("fades the right edge while the row runs past it", async () => {
    await renderRow();
    await layOut("row", 360, 480);

    expect(screen.getByTestId("row-fade-right")).toBeTruthy();
    expect(screen.queryByTestId("row-fade-left")).toBeNull();
  });

  it("moves the fade to the left edge once scrolled to the end", async () => {
    await renderRow();
    await layOut("row", 360, 480);
    await scrollTo("row", 120);

    expect(screen.queryByTestId("row-fade-right")).toBeNull();
    expect(screen.getByTestId("row-fade-left")).toBeTruthy();
  });

  it("draws no fade when everything fits", async () => {
    await renderRow();
    await layOut("row", 412, 380);

    expect(screen.queryByTestId("row-fade-right")).toBeNull();
    expect(screen.queryByTestId("row-fade-left")).toBeNull();
  });

  it("never takes the taps meant for the row", async () => {
    await renderRow();
    await layOut("row", 360, 480);

    expect(screen.getByTestId("row-fade-right").props.pointerEvents).toBe(
      "none",
    );
  });

  it("re-renders on scroll only when an edge changes (S-8)", async () => {
    const commits = jest.fn();
    await render(
      <Profiler id="row" onRender={commits}>
        <EdgeFadeScrollView testID="row" fadeColor="#f5f1ea">
          <Text>Việc tồn đọng · Cần làm · Đang làm · Bị chặn · Xong</Text>
        </EdgeFadeScrollView>
      </Profiler>,
    );
    await layOut("row", 360, 480);
    // Leaving the start cuts the left edge: one re-render.
    await scrollTo("row", 30);
    expect(screen.getByTestId("row-fade-left")).toBeTruthy();
    const settled = commits.mock.calls.length;

    // Scrolling on between the two edges changes nothing on screen, so it does not re-render
    // per scroll event (React may render once more to see the flags did not change).
    for (const x of [40, 50, 60, 70, 80, 90, 100, 110])
      await scrollTo("row", x);
    expect(commits.mock.calls.length - settled).toBeLessThanOrEqual(1);

    // Reaching the end takes the right fade away.
    await scrollTo("row", 120);
    expect(commits.mock.calls.length).toBeGreaterThan(settled);
    expect(screen.queryByTestId("row-fade-right")).toBeNull();
  });
});

describe("Kế hoạch at 360 dp", () => {
  it("shows that the lane row scrolls", async () => {
    mockPersona = persona("manager");
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("lane-done");
    await layOut("planning-lanes", 360, 480);

    expect(screen.getByTestId("planning-lanes-fade-right")).toBeTruthy();
    // Every lane is still in the row, the cut ones included.
    for (const lane of ["backlog", "todo", "in_progress", "blocked", "done"]) {
      expect(screen.getByTestId(`lane-${lane}`)).toBeTruthy();
    }
  });
});

describe("worker mode title at 360 dp", () => {
  it("lets the month pill wrap under the title instead of squeezing it", async () => {
    mockPersona = persona("member");
    await renderWithProviders(<WorkerAttendanceTab />);
    const header = await screen.findByTestId("worker-attendance-header");

    expect(header.props.className).toMatch(/\bflex-wrap\b/);
    // The title block keeps its own width (no flex-1 squeezing it to make room for the pill).
    const titleBlock = screen.getByTestId("worker-attendance-title").parent;
    expect(titleBlock?.props.className ?? "").not.toMatch(/\bflex-1\b/);
    expect(screen.getByTestId("worker-month")).toBeTruthy();
  });
});

describe("phone field at 360 dp", () => {
  it("lets the number input shrink inside its box", async () => {
    await render(
      <FrenchPhoneField value="" onChangeText={jest.fn()} testID="phone" />,
    );
    const input = screen.getByTestId("phone");

    expect(input.props.className).toMatch(/\bmin-w-0\b/);
    expect(input.parent?.props.className).toMatch(/\bmin-w-0\b/);
  });
});
