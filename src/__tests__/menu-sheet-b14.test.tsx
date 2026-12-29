/**
 * Menu sheet rows (po.md row 13 and B14, design-spec §3.4 L31):
 * - the site tools in the owner's order of use: Dự toán, Thư viện sản phẩm, Ghi chú,
 *   "Ảnh & tài liệu" (at the Tài liệu place), Kho thiết bị last; then Lương, Thành viên,
 *   "Cài đặt công trình";
 * - the company part: Báo giá & hóa đơn first, "Hoàn tiền" its own row without an amount,
 *   Thành viên công ty;
 * - nothing of today is lost: 12 rows become 11 (three rows are one, "Hoàn tiền" is new), and
 *   the three former rows are the tabs of "Ảnh & tài liệu", which opens on Ảnh;
 * - "Ẩn mục" still hides.
 */

import {
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";

import {
  MEDIA_TABS,
  SITE_TOOLS_ORDER,
  mediaEntryTab,
  visibleMediaTabs,
} from "@/components/shell/menu-order";
import { MenuSheet } from "@/components/shell/menu-sheet";
import i18n from "@/i18n";
import { ok, renderWithProviders } from "./helpers/release-qa-fixtures";

const PROJECT_ID = "p1";
const COMPANY_ID = "c1";

const mockPush = jest.fn();
const mockCloseSheet = jest.fn();
let mockHidden: string[] = [];

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    navigate: jest.fn(),
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => ({ id: "p1" }),
  useFocusEffect: () => undefined,
}));

// The owner: administrator of the company of the site.
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      email: "owner@example.com",
      permissions: ["project:read", "project:update", "project:create"],
      companies: [{ id: "c1", legal_name: "Folio Demo SARL", role: "admin" }],
    },
  }),
}));

jest.mock("@/components/shell/shell-context", () => ({
  ...jest.requireActual("@/components/shell/shell-context"),
  useShell: () => ({
    sheet: "menu",
    closeSheet: mockCloseSheet,
    openSheet: jest.fn(),
    toggleSheet: jest.fn(),
    tabBarHeight: 0,
    setTabBarHeight: jest.fn(),
  }),
}));

const OWNER_PERMISSIONS = [
  "project:read",
  "project:update",
  "project:manage_labor",
  "project:manage_invoices",
  "project:view_budget",
];

jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({
    projectId: "p1",
    project: { id: "p1", company_id: "c1", my_permissions: OWNER_PERMISSIONS },
    projects: [],
    isPending: false,
    isError: false,
    refetch: jest.fn(),
    select: jest.fn(),
  }),
}));

const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));

jest.mock("@/api/authed-fetch", () => ({
  authedFetch: jest.fn(async () => ({
    ok: true,
    json: async () => ({ items: [], total: 0, page: 1, per_page: 25 }),
  })),
}));

beforeEach(async () => {
  jest.clearAllMocks();
  mockHidden = [];
  await i18n.changeLanguage("vi");
  mockGet.mockImplementation(async (path: string) => {
    if (path === "/api/v1/projects")
      return ok({
        projects: [
          {
            id: PROJECT_ID,
            name: "Nhà 5 – Vitry",
            company_id: COMPANY_ID,
            my_permissions: OWNER_PERMISSIONS,
          },
        ],
        total: 1,
      });
    if (path === "/api/v1/companies")
      return ok({
        items: [
          {
            company: {
              id: COMPANY_ID,
              legal_name: "Folio Demo SARL",
              hidden_sections: mockHidden,
              created_at: "2026-01-01T00:00:00Z",
            },
            access: {
              role: "admin",
              is_primary: true,
              attached_at: "2026-01-01T00:00:00Z",
            },
            permissions: [],
          },
        ],
      });
    return ok({});
  });
});

function rowIds(containerTestId: string): string[] {
  const container = screen.getByTestId(containerTestId);
  return within(container)
    .getAllByRole("button")
    .map((row) => String(row.props.testID));
}

describe("menu order (pure)", () => {
  it("is the owner's B14 order, Kế hoạch being a tab of the bar", () => {
    expect(SITE_TOOLS_ORDER).toEqual([
      "chiffrage",
      "library",
      "notes",
      "media",
      "inventory",
    ]);
    expect(MEDIA_TABS).toEqual(["documents", "photos", "analyses"]);
  });

  it("opens 'Ảnh & tài liệu' on Ảnh, else on the first tab left; no tab, no row", () => {
    const none = new Set<string>();
    expect(
      mediaEntryTab(visibleMediaTabs({ canUpdateProject: true, hidden: none })),
    ).toBe("photos");
    expect(
      mediaEntryTab(
        visibleMediaTabs({
          canUpdateProject: true,
          hidden: new Set(["photos"]),
        }),
      ),
    ).toBe("documents");
    expect(visibleMediaTabs({ canUpdateProject: false, hidden: none })).toEqual(
      ["photos", "analyses"],
    );
    expect(
      mediaEntryTab(
        visibleMediaTabs({
          canUpdateProject: false,
          hidden: new Set(["photos", "analyses"]),
        }),
      ),
    ).toBeNull();
  });
});

describe("MenuSheet — B14 and L31", () => {
  it("lists the site tools in the owner's order, then the site's own rows", async () => {
    await renderWithProviders(<MenuSheet />);
    await screen.findByTestId("menu-refunds");

    expect(rowIds("menu-project-rows")).toEqual([
      "menu-section-chiffrage",
      "menu-library",
      "menu-section-notes",
      "menu-section-media",
      "menu-inventory",
      "menu-section-salaries",
      "menu-section-members",
      "menu-section-settings",
    ]);
    expect(rowIds("menu-company-rows")).toEqual([
      "menu-billing",
      "menu-refunds",
      "menu-company-members",
      "menu-company-labor-days",
    ]);
  });

  it("goes from 12 rows to 11, plus the company labor row, and keeps every destination", async () => {
    await renderWithProviders(<MenuSheet />);
    await screen.findByTestId("menu-refunds");

    expect(
      rowIds("menu-project-rows").length + rowIds("menu-company-rows").length,
    ).toBe(12); // 11 rows + "Nhân công theo công trường" (company admins)
    for (const gone of [
      "menu-section-documents",
      "menu-section-photos",
      "menu-section-analyses",
    ])
      expect(screen.queryByTestId(gone)).toBeNull();
  });

  it("names the rows as approved and opens 'Ảnh & tài liệu' on Ảnh", async () => {
    await renderWithProviders(<MenuSheet />);
    await screen.findByTestId("menu-refunds");
    const media = screen.getByTestId("menu-section-media");

    expect(within(media).getByText("Ảnh & tài liệu")).toBeTruthy();
    expect(screen.getByText("Cài đặt công trình")).toBeTruthy();
    const refunds = screen.getByTestId("menu-refunds");
    expect(within(refunds).getByText("Hoàn tiền")).toBeTruthy();
    expect(
      within(refunds).getByText("Công ty hoàn · ngân hàng hoàn"),
    ).toBeTruthy();
    // No amount on the "Hoàn tiền" row.
    expect(within(refunds).queryByText(/€/)).toBeNull();

    await fireEvent.press(media);
    expect(mockPush).toHaveBeenLastCalledWith(`/projects/${PROJECT_ID}/photos`);
    await fireEvent.press(refunds);
    expect(mockPush).toHaveBeenLastCalledWith("/billing/refundable");
    expect(mockCloseSheet).toHaveBeenCalledTimes(2);
  });

  it("still hides what the company hides ('Ẩn mục')", async () => {
    mockHidden = ["chiffrage", "photos", "library"];
    await renderWithProviders(<MenuSheet />);
    await screen.findByTestId("menu-refunds");
    await waitFor(() =>
      expect(screen.queryByTestId("menu-section-chiffrage")).toBeNull(),
    );
    const media = screen.getByTestId("menu-section-media");

    expect(screen.queryByTestId("menu-library")).toBeNull();
    // Ảnh is hidden: the row opens on the first tab left, Tài liệu.
    await fireEvent.press(media);
    expect(mockPush).toHaveBeenLastCalledWith(
      `/projects/${PROJECT_ID}/documents`,
    );
  });
});
