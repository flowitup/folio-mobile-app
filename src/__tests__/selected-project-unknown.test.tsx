import { act, render, screen, waitFor } from "@testing-library/react-native";
import { useEffect } from "react";
import { Text } from "react-native";

import "@/i18n";
import {
  SelectedProjectProvider,
  selectProjectOnNextShell,
  useSelectedProject,
} from "@/features/projects/selected-project";
import { SELECTED_PROJECT_KEY } from "@/features/projects/selected-project-key";

/**
 * A link, a notification or a tapped push can ask for a project the user cannot open (no
 * access, deleted). The shell still falls back to the stored or first project, as before, but
 * it now says so once instead of silently showing another site (J1-011). A list whose refresh
 * failed is not used to decide (S-6): it may lack a project created a moment ago.
 */
type ProjectsQuery = {
  data: { projects: { id: string }[]; total: number } | undefined;
  isFetching: boolean;
  isPending: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

let mockProjects: ProjectsQuery;
jest.mock("@/features/projects/projects-api", () => ({
  useProjects: () => mockProjects,
}));

const mockStore: Record<string, string> = {};
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => mockStore[key] ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockStore[key] = value;
  },
}));

const mockShowToast = jest.fn();
jest.mock("@/components/ui/toast", () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

const CANNOT_OPEN = "Không mở được công trình này.";

function loaded(...ids: string[]): ProjectsQuery {
  return {
    data: { projects: ids.map((id) => ({ id })), total: ids.length },
    isFetching: false,
    isPending: false,
    isError: false,
    refetch: jest.fn(),
  };
}

const shell: { select: (id: string) => void } = { select: () => undefined };
function Probe() {
  const { projectId, select } = useSelectedProject();
  useEffect(() => {
    shell.select = select;
  }, [select]);
  return <Text testID="selected">{projectId}</Text>;
}

function tree() {
  return (
    <SelectedProjectProvider>
      <Probe />
    </SelectedProjectProvider>
  );
}

async function renderShell() {
  const view = await render(tree());
  // Let the stored project load from the secure store.
  await act(async () => undefined);
  return view;
}

function selected() {
  return screen.getByTestId("selected").props.children as string;
}

beforeEach(() => {
  mockShowToast.mockClear();
  for (const key of Object.keys(mockStore)) delete mockStore[key];
  mockProjects = loaded("p1", "p2");
});

describe("SelectedProjectProvider: a project the user cannot open", () => {
  it("falls back to the stored project and says so once", async () => {
    mockStore[SELECTED_PROJECT_KEY] = "p2";
    const view = await renderShell();
    expect(selected()).toBe("p2");

    await act(() => shell.select("gone"));

    expect(selected()).toBe("p2");
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(CANNOT_OPEN, "error");

    // A refetch of the same list does not repeat it.
    mockProjects = loaded("p1", "p2");
    await view.rerender(tree());
    expect(mockShowToast).toHaveBeenCalledTimes(1);
  });

  it("opens a project of the list without a toast", async () => {
    await renderShell();

    await act(() => shell.select("p2"));

    expect(selected()).toBe("p2");
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it("waits for the list before deciding", async () => {
    mockProjects = { ...loaded(), data: undefined, isFetching: true };
    const view = await renderShell();

    await act(() => shell.select("p3"));
    expect(mockShowToast).not.toHaveBeenCalled();

    mockProjects = loaded("p1", "p3");
    await view.rerender(tree());

    expect(selected()).toBe("p3");
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it("answers a tapped push for an unknown project once the list has loaded", async () => {
    selectProjectOnNextShell("gone");
    mockProjects = { ...loaded(), data: undefined, isFetching: true };
    const view = await renderShell();
    expect(mockShowToast).not.toHaveBeenCalled();

    mockProjects = loaded("p1", "p2");
    await view.rerender(tree());

    await waitFor(() => expect(selected()).toBe("p1"));
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(CANNOT_OPEN, "error");
  });

  it("stays quiet when an opened project later leaves the list", async () => {
    const view = await renderShell();
    await act(() => shell.select("p2"));

    // Deleted, or the user was taken off it: the shell falls back as before, with no toast.
    mockProjects = loaded("p1");
    await view.rerender(tree());

    expect(selected()).toBe("p1");
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it("does not answer from a list whose refresh failed", async () => {
    const view = await renderShell();
    // A project was just created, but the refetch of the list failed: the old list is kept,
    // with the error, and the new project is not in it yet.
    mockProjects = { ...loaded("p1", "p2"), isError: true };
    await view.rerender(tree());
    await act(() => shell.select("new"));
    expect(mockShowToast).not.toHaveBeenCalled();

    // The next refresh succeeds and brings it.
    mockProjects = loaded("p1", "p2", "new");
    await view.rerender(tree());
    expect(selected()).toBe("new");
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it("answers once a refresh succeeds without the project", async () => {
    const view = await renderShell();
    mockProjects = { ...loaded("p1", "p2"), isError: true };
    await view.rerender(tree());
    await act(() => shell.select("gone"));
    expect(mockShowToast).not.toHaveBeenCalled();

    mockProjects = loaded("p1", "p2");
    await view.rerender(tree());
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith(CANNOT_OPEN, "error");
  });

  it("answers each new ask for an unknown project", async () => {
    await renderShell();

    await act(() => shell.select("gone"));
    await act(() => shell.select("gone"));

    expect(mockShowToast).toHaveBeenCalledTimes(2);
  });
});
