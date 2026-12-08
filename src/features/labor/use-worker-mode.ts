import { useAuth } from "@/auth/auth-context";
import { isCompanyAdminOrManager } from "@/auth/permissions";
import { useWorkers } from "@/features/labor/labor-api";
import type { Project } from "@/features/projects/projects-api";
import {
  useOptionalSelectedProject,
  useSelectedProject,
} from "@/features/projects/selected-project";
import {
  isRestrictedMember,
  isWorkerMode,
  needsWorkerLink,
} from "@/lib/labor/worker-mode";

/**
 * Whether the selected project shows the restricted worker shell (own attendance, own salary,
 * own profile, task board; no Menu).
 *
 * Two inputs: the project list payload (`my_permissions`) with the JWT permissions decides
 * whether the user manages labor — a manager is never in worker mode, so the roster is not even
 * requested for them — and, for everyone else, the project's workers say whether this account is
 * linked to one (#100). The workers list is the query the worker tabs already run, so the shell
 * shares its cache and the answer flips as soon as the project switcher changes.
 *
 * No flash for a worker: until that roster answers, a non-manager stays in the worker shell (see
 * `isWorkerMode`), and `pending` says the answer is not final yet. An unlinked member is the only
 * one who moves, once, when the roster comes back without their row.
 */
export function useWorkerMode(): { workerMode: boolean; pending: boolean } {
  const { project, projectId } = useSelectedProject();
  return useWorkerModeOn(project, projectId);
}

function useWorkerModeOn(
  project: Project | undefined,
  projectId: string,
): { workerMode: boolean; pending: boolean } {
  const { user } = useAuth();
  const candidate = needsWorkerLink(project, user);
  const workers = useWorkers(projectId, candidate);
  return {
    workerMode: isWorkerMode(project, user, workers.data),
    pending: candidate && workers.isPending,
  };
}

/**
 * Whether Cài đặt hides the company's two lists, "Phương thức thanh toán" and "Vai trò nhân công"
 * (B8 = A: "ẩn hai danh sách của công ty"; Part B line 17 is closed by it, SM ruling D2): true for
 * a worker, i.e. worker mode on the selected site, who is not an admin or manager of that site's
 * company. Client only: both routes still answer and no right changes; whoever may edit one of the
 * lists (a company admin or manager, platform ops) is never hidden from it. Like worker mode, a
 * roster still loading keeps the rows hidden, so a worker never sees them flash. Outside the shell
 * (no selected project) nothing is hidden.
 */
export function useHidesCompanyLists(): boolean {
  return useCompanyListsGate().hidden;
}

/**
 * `useHidesCompanyLists` for the two screens themselves, which a worker can still open by
 * address (a typed URL on the web build, a deep link): `pending` is true while the answer can
 * still change (the site list or this user's roster is loading), so a screen waits instead of
 * showing a worker the list for a moment, or sending an unlinked member away too early.
 */
export function useCompanyListsGate(): { hidden: boolean; pending: boolean } {
  const { user } = useAuth();
  const selected = useOptionalSelectedProject();
  const project = selected?.project;
  const { workerMode, pending } = useWorkerModeOn(
    project,
    selected?.projectId ?? "",
  );
  const hidden =
    workerMode && !isCompanyAdminOrManager(user, project?.company_id);
  return {
    hidden,
    pending: Boolean(selected?.isPending) || (hidden && pending),
  };
}

/**
 * Whether the selected project's labor and money screens are closed to this user (a member
 * with no linked worker and no labor/pay permission): see `isRestrictedMember`.
 */
export function useRestrictedMember(): boolean {
  const { user } = useAuth();
  const { project } = useSelectedProject();
  const { workerMode, pending } = useWorkerMode();
  return isRestrictedMember(project, user, workerMode, pending);
}
