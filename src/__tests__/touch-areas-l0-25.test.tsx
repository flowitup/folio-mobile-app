import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import i18n from "@/i18n";
import PlanningTab from "../../app/(app)/(tabs)/planning";
import ProjectNotesSection from "../../app/(app)/(tabs)/projects/[id]/notes";
import {
  ATTENDANCE_ACTION_HIT_SLOP,
  AttendanceRequestsSection,
} from "@/components/shell/attendance-requests-section";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import type { AttendancePending } from "@/features/notes/notes-api";
import {
  answerGet,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

/**
 * L0-25: three small touch areas get hit slop, as T-38 did on the top bar. Nothing is drawn
 * differently, the areas do not overlap, and each reaches 44 pt on the phone (48 for the bell's
 * two pills, the Android size).
 *
 * Geometry is the phone's, not Expo web's: NativeWind compiles 1rem to 14 pt on iOS and Android
 * (`inlineRem`, default 14), so `h-8` is 28 pt and `gap-2` 7 pt there. Hit slop only exists on
 * the phone (react-native-web's Pressable ignores it), and a parent cuts a child's touch area at
 * its own edges unless it carries the slop too (a scroller always cuts).
 */
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => ({ id: "p1" }),
  useFocusEffect: () => undefined,
  usePathname: () => "/planning",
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

jest.mock("@/features/projects/selected-project", () => {
  const fixtures = jest.requireActual("./helpers/release-qa-fixtures");
  return {
    useSelectedProject: () => fixtures.selectedProject(mockPersona),
    useOptionalSelectedProject: () => undefined,
  };
});

jest.mock("@/features/projects/use-project-can", () => ({
  useProjectCan: () => true,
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

type Slop = { top?: number; bottom?: number; left?: number; right?: number };
const slopOf = (testID: string) =>
  (screen.getByTestId(testID).props.hitSlop ?? {}) as Slop;
const classOf = (testID: string) =>
  screen.getByTestId(testID).props.className as string;
const styleOf = (testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style) as Record<
    string,
    unknown
  >;

const REM = 14;
const IOS_MIN = 44;
const ANDROID_MIN = 48;

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});

afterAll(async () => {
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  mockGet.mockImplementation((path: string, options?: unknown) =>
    answerGet(() => mockPersona)(path, options as never),
  );
});

describe("bell: 'Duyệt' and 'Từ chối'", () => {
  const ITEM: AttendancePending = {
    kind: "attendance_pending",
    entry_id: "e1",
    project_id: "p1",
    project_name: "Nhà 5 – Vitry",
    worker_id: "w1",
    worker_name: "Nguyễn Văn Minh",
    date: "2026-11-24",
    shift_type: "full",
    supplement_hours: 0,
    note: null,
    submitted_at: "2026-11-24T18:00:00Z",
  };
  /** `h-8` pills. */
  const PILL = 2 * REM;
  /** Room inside the request: `py-3` below the pills; `gap-2` and the 11.5 px text above. */
  const ROOM_BELOW = 0.75 * REM;
  const ROOM_ABOVE = 0.5 * REM + 11.5;

  async function renderSection() {
    await renderWithProviders(<AttendanceRequestsSection items={[ITEM]} />);
  }

  it("keeps the layout the slop is computed for", async () => {
    await renderSection();
    expect(classOf("attendance-pending-e1")).toMatch(/\bgap-2\b/);
    expect(classOf("attendance-pending-e1")).toMatch(/\bpy-3\b/);
    for (const testID of ["attendance-validate-e1", "attendance-reject-e1"])
      expect(classOf(testID)).toMatch(/\bh-8\b/);
  });

  it("gives each pill a touch height of 48 pt, inside the request", async () => {
    await renderSection();
    for (const testID of ["attendance-validate-e1", "attendance-reject-e1"]) {
      const slop = slopOf(testID);
      expect(slop).toEqual(ATTENDANCE_ACTION_HIT_SLOP);
      const height = PILL + (slop.top ?? 0) + (slop.bottom ?? 0);
      expect(height).toBeGreaterThanOrEqual(IOS_MIN);
      expect(height).toBeGreaterThanOrEqual(ANDROID_MIN);
      // Never past the request's own edges, so never onto the next request.
      expect(slop.bottom ?? 0).toBeLessThanOrEqual(ROOM_BELOW);
      expect(slop.top ?? 0).toBeLessThanOrEqual(ROOM_ABOVE);
    }
    // The row does not cut the pills' areas at its own edges.
    expect(slopOf("attendance-actions-e1")).toEqual(ATTENDANCE_ACTION_HIT_SLOP);
  });

  it("keeps 8 pt between the two areas", async () => {
    await renderSection();
    // `gap-[8px]` is 8 pt on the phone (`gap-2` was 7), and no side slop eats into it.
    expect(classOf("attendance-actions-e1")).toMatch(/\bgap-\[8px\]/);
    expect(slopOf("attendance-validate-e1").right ?? 0).toBe(0);
    expect(slopOf("attendance-reject-e1").left ?? 0).toBe(0);
  });
});

describe("Ghi chú: '＋'", () => {
  /**
   * Button `sm` is at least 44 pt (iOS) or 48 dp (Android) high with 12 at each side (S3-MOB-2,
   * T-38); the search field beside it is at least 48. Jest runs as iOS: the smaller case.
   */
  const BUTTON = BUTTON_MIN_HEIGHT.sm;
  const ROW = 48;
  /** The fullwidth plus is about 1 em of the 13 px label; count three quarters of it. */
  const WIDTH = 2 * 12 + 0.75 * 13;
  /** `gap-2` to the search field; the screen's `p-4` right of the button. */
  const GAP = 0.5 * REM;
  const PADDING = REM;

  async function renderNotes() {
    await renderWithProviders(<ProjectNotesSection />);
    await screen.findByTestId("notes-create");
  }

  it("keeps the layout the slop is computed for", async () => {
    await renderNotes();
    expect(styleOf("notes-create")).toMatchObject({
      minHeight: BUTTON,
      paddingHorizontal: 12,
    });
    expect(classOf("notes-search")).toMatch(/\bmin-h-\[48px\]/);
    expect(classOf("notes-toolbar")).toMatch(/\bgap-2\b/);
    expect(classOf("notes-toolbar")).toMatch(/\bitems-center\b/);
  });

  it("gives the button a touch area of at least 44×44 pt", async () => {
    await renderNotes();
    const slop = slopOf("notes-create");
    const row = slopOf("notes-toolbar");
    const offset = (ROW - BUTTON) / 2;
    const height =
      BUTTON +
      Math.min(slop.top ?? 0, offset + (row.top ?? 0)) +
      Math.min(slop.bottom ?? 0, offset + (row.bottom ?? 0));
    expect(height).toBeGreaterThanOrEqual(IOS_MIN);
    // The button ends the row: its right slop needs the row's.
    const width =
      WIDTH + (slop.left ?? 0) + Math.min(slop.right ?? 0, row.right ?? 0);
    expect(width).toBeGreaterThanOrEqual(IOS_MIN);
  });

  it("does not reach the search field or past the screen padding", async () => {
    await renderNotes();
    expect(slopOf("notes-create").left ?? 0).toBeLessThanOrEqual(GAP);
    expect(slopOf("notes-toolbar").right ?? 0).toBeLessThanOrEqual(PADDING);
    // Above and below the row: the screen's `p-4` and the row's `mb-3`.
    expect(slopOf("notes-toolbar").top ?? 0).toBeLessThanOrEqual(PADDING);
    expect(slopOf("notes-toolbar").bottom ?? 0).toBeLessThanOrEqual(0.75 * REM);
  });
});

describe("Kế hoạch: lane tabs", () => {
  /** `pt-2 pb-2.5`, a 2 pt line, and the 14 px label (at least 1.2 em tall). */
  const TAB = 0.5 * REM + 0.625 * REM + 2 + 1.2 * 14;
  /** The screen's `gap: 16` above the row. */
  const GAP_ABOVE = 16;

  async function renderPlanning() {
    await renderWithProviders(<PlanningTab />);
    await screen.findByTestId("lane-done");
  }

  it("reaches 44 pt inside the row's scroller, which grows upwards by the same amount", async () => {
    await renderPlanning();
    const scroller = screen.getByTestId("planning-lanes");
    const lanes = {
      // The frame around the scroller (EdgeFadeScrollView's `className`).
      className: scroller.parent?.props.className as string,
      scrollClassName: scroller.props.className as string,
      contentContainerClassName: scroller.props
        .contentContainerClassName as string,
    };
    const reach = Number(/-mt-\[(\d+)px\]/.exec(lanes.className)?.[1]);
    // The frame starts `reach` higher and the tabs `reach` lower: drawn where they were.
    expect(lanes.contentContainerClassName).toMatch(
      new RegExp(`\\bpt-\\[${reach}px\\]`),
    );
    // The cap on the scroller grows by the same amount (`max-h-11` was 44 px).
    expect(lanes.scrollClassName).toContain(`max-h-[${44 + reach}px]`);
    // Inside the empty gap under the title row.
    expect(reach).toBeLessThan(GAP_ABOVE);

    for (const lane of ["backlog", "todo", "in_progress", "blocked", "done"]) {
      expect(classOf(`lane-${lane}`)).toMatch(/\bpb-2\.5 pt-2\b/);
      const slop = slopOf(`lane-${lane}`);
      // The scroller cuts at its edges: only the room it was given counts.
      const height = TAB + Math.min(slop.top ?? 0, reach);
      expect(height).toBeGreaterThanOrEqual(IOS_MIN);
      // Nothing sideways: the tabs sit 18 px apart and keep that.
      expect(slop.left ?? 0).toBe(0);
      expect(slop.right ?? 0).toBe(0);
    }
  });
});
