/**
 * Two rows that said too much or too little (T-42). A labor role printed its raw colour code
 * ("#7C3AED") under its name although the swatch already shows the colour (J1-016). A change
 * request in the bell read "Full day → Full day · +2 h" without the reason the worker typed,
 * which the web bell prints after a dash (J2-014). The Dự toán figure is covered in
 * chiffrage-dashboard.test.tsx.
 */

import { render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Metrics } from "react-native-safe-area-context";

import i18n from "@/i18n";
import { AttendanceRequestsSection } from "@/components/shell/attendance-requests-section";
import type { AttendancePending } from "@/features/notes/notes-api";
import LaborRolesScreen from "../../app/(app)/(tabs)/settings/labor-roles";

const SAFE_AREA_METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 360, height: 780 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const mockUser = {
  id: "u1",
  is_platform_ops: false,
  permissions: [],
  companies: [{ id: "c1", legal_name: "A", role: "manager" }],
};
const idle = () => ({ mutate: jest.fn(), isPending: false });

jest.mock("@/api/client", () => ({ api: {} }));
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({ user: mockUser }),
}));
jest.mock("@/features/companies/companies-api", () => ({
  ...jest.requireActual("@/features/companies/companies-api"),
  useMyCompanies: () => ({ data: [{ id: "c1", is_primary: true }] }),
}));
jest.mock("@/features/labor/labor-api", () => ({
  useLaborRoles: () => ({
    data: {
      roles: [
        { id: "r-lead", name: "Chef d'équipe", color: "#7C3AED" },
        {
          id: "r-main",
          name: "Thợ chính",
          color: "#3B82F6",
          slug: "tho_chinh",
        },
      ],
      palette: [],
    },
    isPending: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useCreateLaborRole: () => idle(),
  useUpdateLaborRole: () => idle(),
  useDeleteLaborRole: () => idle(),
  useValidateAttendance: () => idle(),
  useRejectAttendance: () => idle(),
  useDecideAttendanceChange: () => idle(),
}));
jest.mock("@/features/projects/selected-project", () => ({
  useOptionalSelectedProject: () => undefined,
}));
jest.mock("@/lib/query/use-refetch-on-focus", () => ({
  useRefetchOnFocus: jest.fn(),
}));
// Not a worker: the B8 gate of the screen lets this user in (its own suite covers it).
jest.mock("@/features/labor/use-worker-mode", () => ({
  useCompanyListsGate: () => ({ hidden: false, pending: false }),
}));

function item(over: Partial<AttendancePending>): AttendancePending {
  return {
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
    ...over,
  };
}

const CHANGE = item({
  kind: "attendance_change",
  entry_id: "e-change",
  note: "Đổ bê tông",
  proposed_shift_type: "full",
  proposed_supplement_hours: 2,
  proposed_note: "Ở lại đổ chape tới 19h",
});

describe("labor role rows", () => {
  beforeAll(() => i18n.changeLanguage("vi"));

  it("show the role name and the swatch, not the colour code", async () => {
    await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <LaborRolesScreen />
      </SafeAreaProvider>,
    );
    expect(screen.getByTestId("role-r-lead")).toBeTruthy();
    expect(screen.getByText("Chef d'équipe")).toBeTruthy();
    expect(screen.queryByText(/#7C3AED/i)).toBeNull();
    expect(screen.queryByText(/#3B82F6/i)).toBeNull();
  });
});

describe("bell attendance rows", () => {
  beforeAll(() => i18n.changeLanguage("en"));

  it("print the worker's reason after a change request", async () => {
    await render(<AttendanceRequestsSection items={[CHANGE]} />);
    const row = screen.getByTestId("attendance-pending-e-change");
    expect(row).toBeTruthy();
    expect(
      screen.getByText(/Full day · \+2 h — Ở lại đổ chape tới 19h$/),
    ).toBeTruthy();
    // The note of the day as it stands is not the reason of the change.
    expect(screen.queryByText(/Đổ bê tông/)).toBeNull();
  });

  it("print the worker's note after a day waiting for validation", async () => {
    await render(
      <AttendanceRequestsSection
        items={[item({ entry_id: "e-day", note: "Mưa, nghỉ lúc 15h" })]}
      />,
    );
    expect(screen.getByText(/Full day — Mưa, nghỉ lúc 15h$/)).toBeTruthy();
  });

  it("add nothing when the worker wrote nothing", async () => {
    await render(
      <AttendanceRequestsSection
        items={[
          item({ entry_id: "e-day", note: "  " }),
          { ...CHANGE, entry_id: "e-bare", proposed_note: null },
        ]}
      />,
    );
    expect(screen.queryByText(/ — /)).toBeNull();
  });
});
