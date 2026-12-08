import * as SecureStore from "expo-secure-store";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";

import { showToast } from "@/components/ui/toast";
import { useProjects } from "@/features/projects/projects-api";
import type { Project } from "@/features/projects/projects-api";
import { SELECTED_PROJECT_KEY } from "@/features/projects/selected-project-key";

type SelectedProjectValue = {
  projects: Project[];
  project: Project | undefined;
  /** Empty string while nothing is selected (no projects yet, or still loading). */
  projectId: string;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
  select: (id: string) => void;
};

const SelectedProjectContext = createContext<SelectedProjectValue | null>(null);

// Project chosen from outside the shell (a tapped push names its project).
let pendingProjectId: string | null = null;
let mountedSelect: ((id: string) => void) | null = null;
export function selectProjectOnNextShell(id: string): void {
  if (mountedSelect) mountedSelect(id);
  else pendingProjectId = id;
}

/**
 * The project the shell is showing: picked in the top-bar switcher, persisted across launches,
 * falls back to the first project of the list. Every tab reads it instead of a route param.
 */
export function SelectedProjectProvider({ children }: PropsWithChildren) {
  const { t } = useTranslation();
  const projects = useProjects();
  const [stored, setStored] = useState<string | null>(null);
  // A project asked for before the shell mounted (tapped push) wins over the stored one.
  const [chosen, setChosen] = useState<string | null>(() => {
    const initial = pendingProjectId;
    pendingProjectId = null;
    return initial;
  });
  // Each ask for a project (a link, a notification, a tapped push, the switcher), checked once
  // against the list when it has loaded.
  const [request, setRequest] = useState<{ id: string } | null>(() =>
    chosen ? { id: chosen } : null,
  );
  const checked = useRef<{ id: string } | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(SELECTED_PROJECT_KEY)
      .catch(() => null)
      .then((value) => setStored(value));
  }, []);

  const select = useCallback((id: string) => {
    setChosen(id);
    setRequest({ id });
    void SecureStore.setItemAsync(SELECTED_PROJECT_KEY, id).catch(
      () => undefined,
    );
  }, []);
  useEffect(() => {
    mountedSelect = select;
    return () => {
      mountedSelect = null;
    };
  }, [select]);

  const list = useMemo(() => projects.data?.projects ?? [], [projects.data]);
  const project =
    list.find((p) => p.id === chosen) ??
    list.find((p) => p.id === stored) ??
    list[0];

  // One the user cannot open (no access, deleted) still falls back to the stored or first
  // project, but a toast says so once instead of silently showing another site. A list whose
  // refresh failed is the old one (a project created a moment ago is not in it yet): the check
  // waits for a refresh that succeeds.
  useEffect(() => {
    if (!request || request === checked.current) return;
    if (!projects.data || projects.isFetching || projects.isError) return;
    checked.current = request;
    if (!list.some((p) => p.id === request.id))
      showToast(t("notFound.project"), "error");
  }, [request, list, projects.data, projects.isFetching, projects.isError, t]);

  const value = useMemo<SelectedProjectValue>(
    () => ({
      projects: list,
      project,
      projectId: project?.id ?? "",
      isPending: projects.isPending,
      isError: projects.isError,
      refetch: () => void projects.refetch(),
      select,
    }),
    [list, project, projects, select],
  );

  return (
    <SelectedProjectContext.Provider value={value}>
      {children}
    </SelectedProjectContext.Provider>
  );
}

export function useSelectedProject(): SelectedProjectValue {
  const context = useContext(SelectedProjectContext);
  if (!context)
    throw new Error(
      "useSelectedProject must be used inside SelectedProjectProvider",
    );
  return context;
}

/** The selected project, or undefined outside the shell (screens that also render standalone). */
export function useOptionalSelectedProject(): SelectedProjectValue | undefined {
  return useContext(SelectedProjectContext) ?? undefined;
}
