import { screen, waitFor } from "@testing-library/react-native";

import ProjectMembersSection from "../../app/(app)/(tabs)/projects/[id]/members";
import type { ProjectMember } from "@/features/projects/members-api";
import {
  answerGet,
  ok,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

/**
 * D1: the site's account list opened by a worker (by address on the web build; the worker
 * shell has no Menu). Every row but the own comes with `email` and `phone` null. The screen
 * must not crash, must show no contact line for those rows, and must name a row without a
 * name by its role word (the badge's own word), never by an id and never with an empty label.
 */
let mockCurrent: Persona = persona("member");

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
  useAuth: () => ({ user: mockCurrent.user }),
}));

const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    PUT: jest.fn(),
    DELETE: jest.fn(),
  },
}));

const MEMBERS_PATH = "/api/v1/projects/{project_id}/members";

const WORKER_VIEW: ProjectMember[] = [
  {
    user_id: "u-member",
    display_name: "Long Phạm",
    email: "long@example.com",
    phone: "+33600000001",
    role_name: "member",
    joined_at: "2026-09-02T08:00:00Z",
  },
  {
    user_id: "u-named",
    display_name: "Minh Worker",
    email: null,
    phone: null,
    role_name: "member",
    joined_at: "2026-09-02T08:00:00Z",
  },
  {
    user_id: "u-nameless-manager",
    display_name: null,
    email: null,
    phone: null,
    role_name: "manager",
    joined_at: null,
  },
  {
    user_id: "u-nameless-member",
    display_name: null,
    email: null,
    phone: null,
    role_name: "member",
    joined_at: null,
  },
];

beforeEach(() => {
  mockCurrent = persona("member");
  mockGet.mockReset();
  const shared = answerGet(() => mockCurrent);
  mockGet.mockImplementation(
    async (path: string, options?: Parameters<typeof shared>[1]) =>
      path === MEMBERS_PATH
        ? ok({ members: WORKER_VIEW })
        : shared(path, options),
  );
});

describe("Thành viên of the site · D1 rows without contact", () => {
  it("renders every row: names, else the role word; no contact line for the others", async () => {
    await renderWithProviders(<ProjectMembersSection />);

    await waitFor(() =>
      expect(screen.getByTestId("member-name-u-named")).toBeTruthy(),
    );
    expect(screen.getByTestId("member-name-u-member")).toHaveTextContent(
      "Long Phạm",
    );
    expect(screen.getByTestId("member-name-u-named")).toHaveTextContent(
      "Minh Worker",
    );
    expect(
      screen.getByTestId("member-name-u-nameless-manager"),
    ).toHaveTextContent("Quản lý");
    expect(
      screen.getByTestId("member-name-u-nameless-member"),
    ).toHaveTextContent("Thành viên");
    // The own row keeps its contact; the others have none, and no id stands in for it.
    expect(screen.getByTestId("member-contact-u-member")).toBeTruthy();
    for (const id of ["u-named", "u-nameless-manager", "u-nameless-member"]) {
      expect(screen.queryByTestId(`member-contact-${id}`)).toBeNull();
      expect(screen.getByTestId(`member-name-${id}`)).not.toHaveTextContent(
        /#|u-nameless|@|\+33/,
      );
    }
  });
});
