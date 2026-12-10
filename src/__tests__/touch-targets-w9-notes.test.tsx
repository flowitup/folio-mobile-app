import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import "@/i18n";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { ok, renderWithProviders } from "./helpers/release-qa-fixtures";

import ProjectNotesSection from "../../app/(app)/(tabs)/projects/[id]/notes";

/**
 * Wave 9 (Android round 4, uiautomator bounds): Ghi chú's category chips were 22 dp tall and a
 * note's "Đánh dấu xong / Xóa" 18 dp. Each is now a frame of at least the platform's touch
 * minimum (`BUTTON_MIN_HEIGHT.sm`: 44 pt iOS, 48 dp Android and the web build), never a hit
 * slop; the chip and the word are drawn as before inside it.
 */
const MIN = BUTTON_MIN_HEIGHT.sm;
const PROJECT_ID = "p1";
const NOTE = {
  id: "n1",
  project_id: PROJECT_ID,
  created_by: "u2",
  title: "Livraison béton",
  description: null,
  category: "delivery",
  status: "open",
  created_at: "2026-03-02T08:00:00Z",
  updated_at: "2026-03-02T08:00:00Z",
};

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => ({ id: "p1" }),
  useFocusEffect: () => undefined,
}));

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      email: "manager@example.com",
      permissions: ["project:read", "user:read"],
      companies: [],
    },
  }),
}));

const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: { GET: (...args: unknown[]) => mockGet(...args) },
}));

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockImplementation(async (path: string) => {
    if (path === "/api/v1/projects")
      return ok({
        projects: [
          {
            id: PROJECT_ID,
            name: "Chantier",
            my_permissions: ["project:read", "project:update"],
          },
        ],
        total: 1,
      });
    if (path.endsWith("/notes")) return ok({ items: [NOTE] });
    return ok({});
  });
});

function flat(testID: string) {
  const node = screen.getByTestId(testID);
  expect(typeof node.props.style).not.toBe("function");
  return { node, style: StyleSheet.flatten(node.props.style) ?? {} };
}

describe("Ghi chú touch frames (wave 9)", () => {
  it("draws each category chip's frame at the touch minimum, the pill inside it unchanged", async () => {
    await renderWithProviders(<ProjectNotesSection />);
    await screen.findByTestId("notes-cat-all");
    for (const value of ["all", "delivery"]) {
      const { node, style } = flat(`notes-cat-${value}`);
      expect(style).toMatchObject({ minHeight: MIN, justifyContent: "center" });
      expect(node.props.className ?? "").not.toMatch(/\bpy-1\b/);
      expect(node.props.hitSlop).toBeUndefined();
      expect(
        screen.getByTestId(`notes-cat-${value}-pill`).props.className,
      ).toMatch(/\brounded-full border px-3 py-1\b/);
    }
    const { node, style } = flat("notes-categories");
    expect(node.props.className ?? "").not.toMatch(/max-h-/);
    expect(style.flexGrow).toBe(0);
    expect(style.flexShrink).toBe(0);
    await fireEvent.press(screen.getByTestId("notes-cat-delivery"));
    expect(
      screen.getByTestId("notes-cat-delivery-pill").props.className,
    ).toMatch(/\bborder-primary bg-primary\b/);
  });

  it("draws a note's 'Đánh dấu xong' and 'Xóa' at the touch minimum, both ways", async () => {
    await renderWithProviders(<ProjectNotesSection />);
    await screen.findByTestId(`note-toggle-${NOTE.id}`);
    for (const id of [`note-toggle-${NOTE.id}`, `note-delete-${NOTE.id}`]) {
      const { node, style } = flat(id);
      expect(style).toMatchObject({
        minHeight: MIN,
        minWidth: MIN,
        justifyContent: "center",
      });
      expect(node.props.hitSlop).toBeUndefined();
    }
  });
});
