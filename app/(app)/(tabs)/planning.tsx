import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { useAuth } from "@/auth/auth-context";
import { useChatFabReserve } from "@/components/shell/chat-fab";
import { ProjectTopBar } from "@/components/shell/project-top-bar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EdgeFadeScrollView } from "@/components/ui/edge-fade-scroll-view";
import { Icon } from "@/components/ui/icon";
import { Card, EmptyState, ErrorState } from "@/components/ui/primitives";
import { showToast } from "@/components/ui/toast";
import { ScreenTitle } from "@/components/ui/typography";
import { shortDayMonth } from "@/features/dashboard/overview-cards";
import { useMembers } from "@/features/projects/members-api";
import { projectCan } from "@/features/projects/projects-api";
import { useSelectedProject } from "@/features/projects/selected-project";
import { TaskFormSheet } from "@/features/tasks/task-form-sheet";
import type { TaskFormSheetHandle } from "@/features/tasks/task-form-sheet";
import {
  BOARD_COLUMNS,
  useCreateTask,
  useDeleteTask,
  useMoveTask,
  useTasks,
  useUpdateTask,
} from "@/features/tasks/tasks-api";
import type { Task, TaskStatus } from "@/features/tasks/tasks-api";
import { memberDisplayName } from "@/lib/companies/member-display";
import { toIsoDate } from "@/lib/format/date";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { useTokens } from "@/theme/tokens";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

const PRIORITY_CLASS = {
  urgent: "text-negative",
  high: "text-warning-ink",
  medium: "text-muted",
  low: "text-muted",
} as const;

/**
 * Touch area of the lane tabs (L0-25). On the phone a tab is about 34.5 pt tall (`pt-2 pb-2.5`,
 * 14 px text, 2 pt line; 1rem = 14 pt), and a scroller cuts touches at its own edges, so hit
 * slop alone cannot reach past the row. The row's frame therefore starts 12 pt higher, inside
 * the 16 pt gap above it (empty paper), and its content 12 pt lower: the tabs stay where they
 * are drawn and take those 12 pt as slop, at least 46 pt in all. The cap on the scroller grows
 * by the same 12 (`max-h-11` was 44 px). Nothing is drawn differently.
 */
const LANE_REACH = 12;
const LANE_HIT_SLOP = { top: LANE_REACH } as const;

/**
 * Kế hoạch: lane tabs (underline + mono count), task list card, create / edit / move / delete.
 * Every company role gets this board (the backend gates list / create / edit / move on
 * `project:read`); only Delete needs `project:update`, so a member in worker mode sees the
 * same screen without that button.
 */
export default function PlanningTab() {
  const { t } = useTranslation();
  const bottomPadding = useChatFabReserve();
  const tokens = useTokens();
  const { projectId, project } = useSelectedProject();
  const { user } = useAuth();
  const canDelete = projectCan(project, "project:update", user?.permissions);
  const tasks = useTasks(projectId);
  // Assignee options: the people assigned to the project, readable by every role.
  const members = useMembers(projectId);
  const create = useCreateTask(projectId);
  // Silent: an edit that also changes the lane toasts once, after the move.
  const update = useUpdateTask(projectId, { silent: true });
  const move = useMoveTask(projectId);
  const remove = useDeleteTask(projectId);
  useRefetchOnFocus(tasks.refetch);
  const pullToRefresh = usePullToRefresh([refreshKeys.projects]);

  const [lane, setLane] = useState<TaskStatus>("todo");
  const [deleting, setDeleting] = useState<Task | null>(null);
  const form = useRef<TaskFormSheetHandle>(null);
  const router = useRouter();
  // `?task=<id>` (the home agenda's rows, a bell entry or a push): open that task on its lane
  // once the board has it. `project` (bell and push) waits until the shell has switched to the
  // task's project; a task that no longer exists says so. The parameters are then dropped so
  // the same entry can open it again.
  const { task: taskParam, project: projectParam } = useLocalSearchParams<{
    task?: string;
    project?: string;
  }>();
  useEffect(() => {
    if (!taskParam || !projectId || tasks.isPending || tasks.isFetching) return;
    if (projectParam && projectParam !== projectId) return;
    router.setParams({ task: undefined, project: undefined });
    const target = (tasks.data ?? []).find((x) => x.id === taskParam);
    if (!target) {
      showToast(t("tasks.notFound"), "error");
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLane(target.status);
    form.current?.open(target, target.status);
  }, [
    taskParam,
    projectParam,
    projectId,
    tasks.data,
    tasks.isPending,
    tasks.isFetching,
    router,
    t,
  ]);

  const byLane = useMemo(() => {
    const map = new Map<TaskStatus, Task[]>(BOARD_COLUMNS.map((s) => [s, []]));
    for (const task of [...(tasks.data ?? [])].sort(
      (a, b) => a.position - b.position,
    ))
      map.get(task.status)?.push(task);
    return map;
  }, [tasks.data]);
  const laneTasks = byLane.get(lane) ?? [];
  // Name, else contact, else the role word: a worker gets the others' e-mail and phone as
  // null (D1), and an account without a name must still read as someone, never as nothing.
  const assignees = (members.data ?? []).map((member) => ({
    value: member.user_id,
    label: memberDisplayName(member, t),
  }));
  // An assignee missing from the project's members (a company admin reads every project)
  // still shows, as "someone outside the project team".
  const assigneeLabel = (task: Task) =>
    !task.assignee_id
      ? null
      : (assignees.find((option) => option.value === task.assignee_id)?.label ??
        (members.data ? t("tasks.assigneeOther") : null));
  // Day/month this year, day/month/year otherwise; an open task past its date
  // reads in red (and says so to screen readers).
  const today = toIsoDate(new Date());
  const dueLabel = (due: string) =>
    due.slice(0, 4) === today.slice(0, 4)
      ? shortDayMonth(due)
      : `${shortDayMonth(due)}/${due.slice(0, 4)}`;
  const indexOf = (task: Task) =>
    (byLane.get(task.status) ?? []).findIndex((x) => x.id === task.id);

  function shift(task: Task, direction: -1 | 1) {
    const siblings = byLane.get(task.status) ?? [];
    const target = siblings[indexOf(task) + direction];
    if (!target) return;
    // The API names the neighbours the card ends up with: moving up puts the card that
    // was above it BELOW it (`after_id`), moving down puts the one below ABOVE it.
    move.mutate(
      direction < 0
        ? { taskId: task.id, status: task.status, afterId: target.id }
        : { taskId: task.id, status: task.status, beforeId: target.id },
    );
  }

  return (
    <View className="flex-1 bg-paper">
      <ProjectTopBar />
      <ScrollView
        refreshControl={pullToRefresh}
        className="flex-1"
        contentContainerClassName="px-4 pt-3.5"
        // The last row must clear the floating chat button.
        contentContainerStyle={{ gap: 16, paddingBottom: bottomPadding }}
      >
        <View className="flex-row items-center justify-between">
          <ScreenTitle testID="planning-title" className="text-2xl">
            {t("tabs.planning")}
          </ScreenTitle>
          {project ? (
            <Pressable
              testID="task-create"
              accessibilityRole="button"
              onPress={() => form.current?.open(null, lane)}
              className="h-[34px] items-center justify-center rounded-lg bg-ink px-3 active:opacity-70"
            >
              <Text className="font-sans-semibold text-[13px] text-on-ink">
                + {t("planning.newTask")}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Five lanes do not fit a phone: the cut edge fades so "Bị chặn" and "Xong" read as
            further along the row, not as missing. */}
        <EdgeFadeScrollView
          testID="planning-lanes"
          className="-mx-4 -mt-[12px] border-b border-line"
          scrollClassName="max-h-[56px]"
          contentContainerClassName="flex-row gap-[18px] px-4 pt-[12px]"
          fadeColor={tokens.paper}
        >
          {BOARD_COLUMNS.map((value) => {
            const active = lane === value;
            return (
              <Pressable
                key={value}
                testID={`lane-${value}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                hitSlop={LANE_HIT_SLOP}
                onPress={() => setLane(value)}
                className={`flex-row items-center gap-1.5 border-b-2 pb-2.5 pt-2 ${active ? "border-ink" : "border-transparent"}`}
              >
                <Text
                  className={`text-[14px] ${active ? "font-sans-semibold text-ink" : "font-sans-medium text-muted"}`}
                >
                  {t(`tasks.status.${value}`)}
                </Text>
                <Text className="font-mono-regular text-[11px] text-muted">
                  {byLane.get(value)?.length ?? 0}
                </Text>
              </Pressable>
            );
          })}
        </EdgeFadeScrollView>

        {!projectId ? <EmptyState message={t("dashboard.noProjects")} /> : null}
        {/* isLoading, not isPending: without a project the query is disabled and
            stays pending forever. */}
        {tasks.isLoading ? (
          <ActivityIndicator className="mt-6" color={tokens.ink} />
        ) : null}
        {tasks.isError ? (
          <ErrorState
            message={t("tasks.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => void tasks.refetch()}
          />
        ) : null}
        {projectId &&
        !tasks.isPending &&
        !tasks.isError &&
        laneTasks.length === 0 ? (
          <EmptyState message={t("tasks.none")} />
        ) : null}
        {laneTasks.length > 0 ? (
          <Card padded={false} className="overflow-hidden" testID="task-list">
            {laneTasks.map((task) => {
              const done = task.status === "done";
              return (
                <Pressable
                  key={task.id}
                  testID={`task-${task.id}`}
                  accessibilityRole="button"
                  onPress={() => form.current?.open(task, lane)}
                  className="flex-row items-start gap-3 border-b border-line px-3.5 py-3 active:opacity-70"
                >
                  <Pressable
                    testID={`task-toggle-${task.id}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: done }}
                    hitSlop={8}
                    onPress={() =>
                      move.mutate({
                        taskId: task.id,
                        status: done ? "todo" : "done",
                      })
                    }
                    className={`mt-px h-[18px] w-[18px] items-center justify-center rounded-[5px] border-[1.5px] border-line-2 ${done ? "bg-positive-tint" : ""}`}
                  >
                    {done ? (
                      <Icon name="check" size={11} color={tokens.positive} />
                    ) : null}
                  </Pressable>
                  <View className="min-w-0 flex-1">
                    <Text
                      className={`font-sans-medium text-[14px] text-ink ${done ? "line-through" : ""}`}
                    >
                      {task.title}
                    </Text>
                    <View className="mt-[3px] flex-row items-center gap-2">
                      {task.due_date ? (
                        <Text
                          testID={`task-due-${task.id}`}
                          accessibilityLabel={
                            !done && task.due_date.slice(0, 10) < today
                              ? `${dueLabel(task.due_date)}, ${t("dashboard.agenda.overdue")}`
                              : undefined
                          }
                          className={`font-mono-regular text-[11.5px] ${!done && task.due_date.slice(0, 10) < today ? "text-negative" : "text-muted"}`}
                        >
                          {dueLabel(task.due_date)}
                        </Text>
                      ) : null}
                      <Text
                        className={`font-sans-medium text-[11.5px] ${PRIORITY_CLASS[task.priority]}`}
                      >
                        {t(`tasks.priority.${task.priority}`)}
                      </Text>
                      {assigneeLabel(task) ? (
                        <Text
                          testID={`task-assignee-${task.id}`}
                          className="font-sans text-[11.5px] text-muted"
                          numberOfLines={1}
                        >
                          {assigneeLabel(task)}
                        </Text>
                      ) : null}
                      {task.labels.length > 0 ? (
                        <Text
                          className="font-sans text-[11.5px] text-muted"
                          numberOfLines={1}
                        >
                          {task.labels.join(" · ")}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <Icon name="more-vertical" size={18} color={tokens.muted2} />
                </Pressable>
              );
            })}
          </Card>
        ) : null}
      </ScrollView>

      <TaskFormSheet
        ref={form}
        submitting={create.isPending || update.isPending}
        assignees={assignees}
        canDelete={canDelete}
        canMoveUp={(task) => indexOf(task) > 0}
        canMoveDown={(task) =>
          indexOf(task) < (byLane.get(task.status)?.length ?? 0) - 1
        }
        onMove={shift}
        onDelete={setDeleting}
        onSubmit={(values, editing) => {
          if (editing)
            update.mutate(
              {
                taskId: editing.id,
                title: values.title,
                description: values.description,
                priority: values.priority,
                due_date: values.due_date,
                labels: values.labels,
                assignee_id: values.assignee_id,
              },
              {
                onSuccess: () => {
                  if (values.status !== editing.status)
                    move.mutate({ taskId: editing.id, status: values.status });
                  else showToast(t("common.saved"), "success");
                  form.current?.close();
                },
              },
            );
          else
            create.mutate(values, { onSuccess: () => form.current?.close() });
        }}
      />
      <ConfirmDialog
        visible={deleting !== null}
        title={t("tasks.deleteConfirm", { title: deleting?.title ?? "" })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        loading={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          remove.mutate(
            { taskId: deleting.id },
            { onSettled: () => setDeleting(null) },
          )
        }
      />
    </View>
  );
}
