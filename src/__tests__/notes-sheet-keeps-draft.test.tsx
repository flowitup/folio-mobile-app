import { QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import "@/i18n";
import {
  SAFE_AREA_METRICS,
  ok,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

import ProjectNotesSection from "../../app/(app)/(tabs)/projects/[id]/notes";

// J2-015 (T-23): a swipe or a tap outside closes the note sheet without saving, and nothing
// tells the screen (the bottom-sheet mock keeps the form rendered, so "dismiss" is a no-op
// here and "reopen" is pressing the same button again). What was typed must still be there;
// only a save, or opening another note to edit, starts the form over.
const PROJECT_ID = "p1";
/** The route's project id; S-7 changes it under a mounted screen. */
let mockProjectId = PROJECT_ID;

function note(id: string, title: string, description: string | null = null) {
  return {
    id,
    project_id: PROJECT_ID,
    created_by: "u1",
    title,
    description,
    category: "delivery",
    status: "open",
    created_at: "2026-03-02T08:00:00Z",
    updated_at: "2026-03-02T08:00:00Z",
  };
}

const NOTE_A = note("n1", "Livraison béton", "Camion à 7h");
const NOTE_B = note("n2", "Appel plombier");

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    navigate: jest.fn(),
    replace: jest.fn(),
  }),
  useLocalSearchParams: () => ({ id: mockProjectId }),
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
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: (...args: unknown[]) => mockPost(...args),
    PATCH: (...args: unknown[]) => mockPatch(...args),
  },
}));

beforeEach(() => {
  mockProjectId = PROJECT_ID;
  mockGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  mockGet.mockImplementation(async (path: string) => {
    if (path === "/api/v1/projects")
      return ok({
        projects: [
          {
            id: PROJECT_ID,
            name: "Chantier",
            my_permissions: ["project:read", "project:update"],
          },
          {
            id: "p2",
            name: "Autre chantier",
            my_permissions: ["project:read", "project:update"],
          },
        ],
        total: 2,
      });
    if (path.endsWith("/notes")) return ok({ items: [NOTE_A, NOTE_B] });
    return ok({});
  });
  mockPost.mockImplementation(
    async (_path: string, options: { body: object }) =>
      ok({ ...note("n3", ""), ...options.body }),
  );
  mockPatch.mockImplementation(
    async (_path: string, options: { body: object }) =>
      ok({ ...NOTE_A, ...options.body }),
  );
});

const title = () => screen.getByTestId("note-title").props.value;
const description = () => screen.getByTestId("note-description").props.value;
/** Label shown on the category field. */
const category = (label: string) =>
  within(screen.getByTestId("note-category")).getByText(label);

async function openNewNote() {
  await fireEvent.press(await screen.findByTestId("notes-create"));
}

async function openNote(id: string) {
  await fireEvent.press(await screen.findByTestId(`note-${id}`));
}

describe("note sheet keeps what was typed (T-23)", () => {
  it("keeps a new note's text after the sheet is closed without saving", async () => {
    await renderWithProviders(<ProjectNotesSection />);
    await openNewNote();
    await fireEvent.changeText(
      screen.getByTestId("note-title"),
      "Réception carrelage",
    );
    await fireEvent.changeText(
      screen.getByTestId("note-description"),
      "Palette au portail",
    );
    await fireEvent.press(screen.getByTestId("note-category-option-payment"));

    await openNewNote();

    expect(title()).toBe("Réception carrelage");
    expect(description()).toBe("Palette au portail");
    expect(category("Thanh toán")).toBeTruthy();
  });

  it("starts the new-note form over once the note is saved", async () => {
    await renderWithProviders(<ProjectNotesSection />);
    await openNewNote();
    await fireEvent.changeText(
      screen.getByTestId("note-title"),
      "Réception carrelage",
    );
    await fireEvent.press(screen.getByTestId("note-submit"));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][1].body).toMatchObject({
      title: "Réception carrelage",
    });
    // The form is not emptied while the sheet slides away, only at the next open.
    await waitFor(() => expect(title()).toBe("Réception carrelage"));

    await openNewNote();

    expect(title()).toBe("");
    expect(description()).toBe("");
    expect(category("Chung")).toBeTruthy();
  });

  it("keeps the new-note draft while another note is edited", async () => {
    await renderWithProviders(<ProjectNotesSection />);
    await openNewNote();
    await fireEvent.changeText(
      screen.getByTestId("note-title"),
      "Réception carrelage",
    );

    await openNote(NOTE_A.id);
    expect(title()).toBe(NOTE_A.title);
    expect(description()).toBe(NOTE_A.description);

    await openNewNote();
    expect(title()).toBe("Réception carrelage");
  });

  it("keeps a note's unsaved changes until another note is opened", async () => {
    await renderWithProviders(<ProjectNotesSection />);
    await openNote(NOTE_A.id);
    await fireEvent.changeText(
      screen.getByTestId("note-title"),
      "Livraison béton reportée",
    );

    // Closed without saving, then the same note again (a new note in between).
    await openNewNote();
    expect(title()).toBe("");
    await openNote(NOTE_A.id);
    expect(title()).toBe("Livraison béton reportée");
    expect(description()).toBe(NOTE_A.description);

    // Another note opened to edit: the first note's changes are dropped.
    await openNote(NOTE_B.id);
    expect(title()).toBe(NOTE_B.title);
    await openNote(NOTE_A.id);
    expect(title()).toBe(NOTE_A.title);
  });

  it("opens a saved note from the note, not from the saved form", async () => {
    await renderWithProviders(<ProjectNotesSection />);
    await openNote(NOTE_A.id);
    await fireEvent.changeText(
      screen.getByTestId("note-title"),
      "Livraison béton reportée",
    );
    await fireEvent.press(screen.getByTestId("note-submit"));
    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0][1].body).toMatchObject({
      title: "Livraison béton reportée",
    });
    await waitFor(() =>
      expect(
        mockGet.mock.calls.filter(([path]) => String(path).endsWith("/notes")),
      ).toHaveLength(2),
    );

    await openNote(NOTE_A.id);

    // The list still answers with the old title in this mock: the form follows the note.
    expect(title()).toBe(NOTE_A.title);
  });

  it("does not carry a draft to another project (S-7)", async () => {
    const view = await renderWithProviders(<ProjectNotesSection />);
    await openNewNote();
    await fireEvent.changeText(
      screen.getByTestId("note-title"),
      "Réception carrelage",
    );

    // The same screen gets another project's id.
    mockProjectId = "p2";
    await view.rerender(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <QueryClientProvider client={view.queryClient}>
          <ProjectNotesSection />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );

    await openNewNote();
    expect(title()).toBe("");
    await fireEvent.changeText(
      screen.getByTestId("note-title"),
      "Appel grutier",
    );
    await fireEvent.press(screen.getByTestId("note-submit"));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][1]).toMatchObject({
      params: { path: { project_id: "p2" } },
      body: { title: "Appel grutier" },
    });
  });
});
