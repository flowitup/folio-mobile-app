/**
 * J1-011 / iOS 6 (po.md §7.1): an unknown or forbidden site id on any sub-route (notes
 * included) shows "Không tìm thấy công trình" with "Về Tổng quan", never an endless "Thử lại".
 * A site missing from a cached list is asked for once more before that.
 */

import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import {
  SAFE_AREA_METRICS,
  ok,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

import ProjectLayout from "../../app/(app)/(tabs)/projects/[id]/_layout";

const mockReplace = jest.fn();
let mockId = "p1";
let mockPath = "/projects/p1/notes";

jest.mock("expo-router", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    Stack: () => <MockText testID="section-stack">stack</MockText>,
    useLocalSearchParams: () => ({ id: mockId }),
    usePathname: () => mockPath,
    useNavigation: () => ({
      isFocused: () => true,
      addListener: () => () => undefined,
    }),
    useRouter: () => ({
      replace: mockReplace,
      push: jest.fn(),
      back: jest.fn(),
      canGoBack: () => true,
      navigate: jest.fn(),
    }),
  };
});

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      email: "owner@example.com",
      permissions: ["project:read", "project:update"],
      companies: [],
    },
  }),
}));

const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));

let mockProjectIds: string[][] = [];

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage("vi");
  mockId = "p1";
  mockPath = "/projects/p1/notes";
  mockProjectIds = [["p1"]];
  let call = 0;
  mockGet.mockImplementation(async (path: string) => {
    if (path === "/api/v1/projects") {
      const ids =
        mockProjectIds[Math.min(call, mockProjectIds.length - 1)] ?? [];
      call += 1;
      return ok({
        projects: ids.map((id) => ({
          id,
          name: `Site ${id}`,
          my_permissions: [],
        })),
        total: ids.length,
      });
    }
    if (path === "/api/v1/companies") return ok({ items: [] });
    return ok({});
  });
});

function projectsCalls() {
  return mockGet.mock.calls.filter((c) => c[0] === "/api/v1/projects").length;
}

describe("projects/[id] layout — unknown site", () => {
  it("shows the section of a site the user can open", async () => {
    await renderWithProviders(<ProjectLayout />);

    expect(await screen.findByTestId("section-stack")).toBeTruthy();
    expect(screen.queryByTestId("unknown-project")).toBeNull();
    expect(projectsCalls()).toBe(1);
  });

  it("says 'Không tìm thấy công trình' with 'Về Tổng quan' for an unknown id on Ghi chú", async () => {
    mockId = "zzz";
    mockPath = "/projects/zzz/notes";
    await renderWithProviders(<ProjectLayout />);

    expect(await screen.findByTestId("unknown-project")).toBeTruthy();
    expect(screen.getByText("Không tìm thấy công trình")).toBeTruthy();
    expect(screen.queryByTestId("section-stack")).toBeNull();
    // The bar keeps its back arrow but names no section of a site that is not there.
    expect(screen.getByTestId("header-back")).toBeTruthy();
    expect(screen.queryByText("Ghi chú")).toBeNull();
    expect(screen.queryByText("Tổng quan")).toBeNull();
    // The list was asked for again before saying so.
    expect(projectsCalls()).toBe(2);

    await fireEvent.press(screen.getByTestId("unknown-project-home"));
    expect(mockReplace).toHaveBeenCalledWith("/");
    expect(
      screen.getByTestId("unknown-project-home-label").props.children,
    ).toBe("Về Tổng quan");
  });

  it("opens a site shared a moment ago once the list knows it", async () => {
    mockId = "p2";
    mockPath = "/projects/p2/photos";
    mockProjectIds = [["p1"], ["p1", "p2"]];
    await renderWithProviders(<ProjectLayout />);

    expect(await screen.findByTestId("section-stack")).toBeTruthy();
    await waitFor(() => expect(projectsCalls()).toBe(2));
    expect(screen.queryByTestId("unknown-project")).toBeNull();
  });

  it("asks again for a second id in the same layout before calling it unknown", async () => {
    mockId = "zzz";
    mockPath = "/projects/zzz/notes";
    // 1st list: p1; recheck for zzz: p1; recheck for p3 (shared meanwhile): p1 and p3.
    mockProjectIds = [["p1"], ["p1"], ["p1", "p3"]];
    const view = await renderWithProviders(<ProjectLayout />);
    expect(await screen.findByTestId("unknown-project")).toBeTruthy();
    expect(projectsCalls()).toBe(2);

    mockId = "p3";
    mockPath = "/projects/p3/photos";
    // Same providers, same query cache: the layout stays mounted with the next id.
    await view.rerender(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <QueryClientProvider client={view.queryClient}>
          <ProjectLayout />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );

    // Not "unknown" on the spot because the first id used up its recheck: p3 gets its own.
    expect(screen.queryByTestId("unknown-project")).toBeNull();
    expect(await screen.findByTestId("section-stack")).toBeTruthy();
    await waitFor(() => expect(projectsCalls()).toBeGreaterThanOrEqual(3));
    expect(screen.queryByTestId("unknown-project")).toBeNull();
  });

  it("does not call a failed list an unknown site", async () => {
    mockId = "zzz";
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/api/v1/projects") throw new Error("offline");
      return ok({});
    });
    await renderWithProviders(<ProjectLayout />);

    expect(await screen.findByTestId("section-stack")).toBeTruthy();
    expect(screen.queryByTestId("unknown-project")).toBeNull();
  });
});
