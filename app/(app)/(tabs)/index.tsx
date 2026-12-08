import { useRouter } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { ProjectTopBar } from "@/components/shell/project-top-bar";
import { InkSheetScreen } from "@/components/ui/ink-sheet-screen";
import { useChatFabReserve } from "@/components/shell/chat-fab";
import { ErrorState } from "@/components/ui/primitives";
import { useAuth } from "@/auth/auth-context";
import { isCompanyAdmin } from "@/auth/permissions";
import {
  AgendaCard,
  MonthSpendCard,
  TypeTrendsCard,
} from "@/features/dashboard/overview-cards";
import { OverviewDueTiles } from "@/features/dashboard/overview-due-tiles";
import { OverviewHero } from "@/features/dashboard/overview-hero";
import { NoProjectYet } from "@/features/dashboard/no-project-yet";
import { TodayOnSiteCard } from "@/features/dashboard/today-on-site-card";
import { useInvoices } from "@/features/invoices/invoices-api";
import { useLaborEntries } from "@/features/labor/labor-api";
import { WorkerAttendanceTab } from "@/features/labor/worker-attendance-tab";
import { useWorkerMode } from "@/features/labor/use-worker-mode";
import { useSelectedProject } from "@/features/projects/selected-project";
import { useProjectCan } from "@/features/projects/use-project-can";
import { useTasks } from "@/features/tasks/tasks-api";
import {
  computeBankReleaseMetrics,
  computeClientPaid,
} from "@/lib/dashboard/bank-release-metrics";
import { countWorkersOnSite } from "@/lib/dashboard/weather";
import { groupAgendaTasks } from "@/lib/dashboard/overview-agenda";
import {
  buildMonthlySpendSeries,
  buildTypeMonthlyBuckets,
  computeBudgetMetrics,
  computeMonthDelta,
  computeMonthToDateDelta,
  computePendingRefunds,
  computeSpentTotal,
} from "@/lib/dashboard/overview-metrics";
import { businessToday, parseIsoDate, toIsoDate } from "@/lib/format/date";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { INK_BLOCK } from "@/theme/tokens";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

/**
 * Tổng quan (design 1b): ink hero — remaining figure, ring gauge, quick actions — then the paper
 * sheet: due tiles, this month's spend by type, this week's agenda, today on site.
 */
function OverviewTabContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const { project, projectId, isPending, isError, refetch } =
    useSelectedProject();
  const invoices = useInvoices(projectId);
  const tasks = useTasks(projectId);
  const pullToRefresh = usePullToRefresh([refreshKeys.projects], {
    onInk: true,
  });
  const { user } = useAuth();
  // Financing side of the project: the backend nulls `budget` and zeroes every
  // released-funds total without `project:view_budget`, so the hero drops the
  // figures measured against them instead of drawing them from zeros.
  const canViewBudget = useProjectCan(projectId, "project:view_budget");
  // Recording an invoice — an expense or a release of funds — is `project:manage_invoices`
  // on the backend, so the two quick actions that open the invoice form need it too.
  const canManageInvoices = useProjectCan(projectId, "project:manage_invoices");
  // A manager keeps the spend side without the budget; a plain member sees no money at all
  // (the backend answers zeros, not nulls, so the permission is the only reliable signal).
  const canSeeSpend = canViewBudget || canManageInvoices;
  // The labor payments segment is empty for a caller who can neither record nor see pay.
  const canManageLabor = useProjectCan(projectId, "project:manage_labor");
  const canViewPay = useProjectCan(projectId, "project:view_pay");
  const canPayLabor = canManageLabor || canViewPay;
  useRefetchOnFocus(invoices.refetch);
  useRefetchOnFocus(tasks.refetch);

  // Keyed on the calendar day so an app left open across midnight moves on with it.
  const todayIso = toIsoDate(new Date());
  // "This month" is the business's (Paris) month, as on the web dashboard.
  const businessDay = businessToday();
  const referenceDate = useMemo(
    () => parseIsoDate(businessDay) ?? new Date(),
    [businessDay],
  );
  const todayEntries = useLaborEntries(projectId, todayIso, todayIso);
  useRefetchOnFocus(todayEntries.refetch);
  const workersOnSite = useMemo(
    () => countWorkersOnSite(todayEntries.data, todayIso),
    [todayEntries.data, todayIso],
  );
  const rows = useMemo(() => invoices.data?.invoices ?? [], [invoices.data]);
  const fundsReleased = invoices.data?.funds_released_total ?? 0;
  const budgetValue = project?.budget == null ? null : Number(project.budget);
  const metrics = useMemo(() => {
    const spentTotal = computeSpentTotal(rows);
    const clientPaid = computeClientPaid(rows);
    const series = buildMonthlySpendSeries(rows, 6, referenceDate);
    return {
      spentTotal,
      budget: computeBudgetMetrics(budgetValue, spentTotal, fundsReleased),
      // The percentage compares days 1–today of both months, like the web.
      monthDelta: {
        ...computeMonthDelta(series),
        deltaPct: computeMonthToDateDelta(rows, referenceDate).deltaPct,
      },
      pendingCompany: computePendingRefunds(rows),
      // Labor paid without a worker settles nobody's pay: the unpaid tile says it apart.
      laborUnassigned: rows
        .filter((row) => row.type === "labor" && !row.worker_id)
        .reduce((sum, row) => sum + row.total_amount, 0),
      // A client's payment on a facture is booked as a release and counts against the bank
      // credit like every other release (owner's call, 2026-11-24; same as web and the API).
      // The hero still says it apart on its own "client paid" line.
      clientPaid,
      bank: computeBankReleaseMetrics(budgetValue, fundsReleased),
      buckets: buildTypeMonthlyBuckets(rows, 6, referenceDate),
    };
  }, [rows, budgetValue, fundsReleased, referenceDate]);
  const agenda = useMemo(
    () => groupAgendaTasks(tasks.data ?? [], referenceDate),
    [tasks.data, referenceDate],
  );

  const ready = Boolean(project && invoices.data);
  // The last agenda line must clear the floating chat button.
  const bottomPadding = useChatFabReserve();
  // A chart mark opens the expenses it adds up: its month, and its type when it has one.
  const openExpenses = (filters: { month?: string; type?: string } = {}) =>
    router.navigate({
      pathname: "/(app)/(tabs)/expenses",
      params: { ...filters, focus: Date.now().toString() },
    });
  // The labor tab applies `segment` from an effect keyed on the params it receives, so a
  // repeated tap must carry a value that changed — otherwise the second one is a no-op once
  // the user has moved to another segment themselves.
  const payLabor = () =>
    router.navigate({
      pathname: "/(app)/(tabs)/labor",
      params: { segment: "payments", focus: Date.now().toString() },
    });
  // "Today on site" opens today's (Paris) attendance: `log=1` asks the labor tab to present the
  // log sheet once the day is selected; once someone is logged, `log=edit` shows the day's card
  // with the entries to correct instead.
  const logToday = () =>
    router.navigate({
      pathname: "/(app)/(tabs)/labor",
      params: {
        segment: "calendar",
        day: businessToday(),
        log: workersOnSite ? "edit" : "1",
        focus: Date.now().toString(),
      },
    });

  return (
    <InkSheetScreen
      refreshControl={pullToRefresh}
      bottomPadding={bottomPadding}
      header={<ProjectTopBar tone="ink" />}
      hero={
        ready && project ? (
          <OverviewHero
            budget={metrics.budget}
            spentTotal={metrics.spentTotal}
            spentByCredits={
              invoices.data?.company_spent_total ??
              project.spent_by_credits ??
              0
            }
            spentPersonal={
              invoices.data?.personal_spent_total ?? project.spent_personal ?? 0
            }
            bankRemaining={
              canViewBudget && metrics.bank.hasCredit
                ? metrics.bank.remaining
                : null
            }
            clientPaid={canViewBudget ? metrics.clientPaid : 0}
            onAddInvoice={() =>
              router.push(`/projects/${projectId}/invoices/new`)
            }
            onAddRelease={() =>
              router.push({
                pathname: `/projects/${projectId}/invoices/new`,
                params: { type: "released_funds" },
              })
            }
            onPayLabor={payLabor}
            canViewBudget={canViewBudget}
            canManageInvoices={canManageInvoices}
            canPayLabor={canPayLabor}
            showMoney={canSeeSpend}
          />
        ) : (
          <View className="h-24 items-center justify-center">
            {isPending || (project && invoices.isPending) ? (
              <ActivityIndicator color={INK_BLOCK.text} />
            ) : null}
          </View>
        )
      }
    >
      {isError && !project ? (
        <ErrorState
          message={t("home.loadError")}
          retryLabel={t("common.retry")}
          onRetry={refetch}
        />
      ) : null}
      {!isPending && !isError && !project ? <NoProjectYet /> : null}
      {project && invoices.isError && !invoices.data ? (
        <ErrorState
          message={t("dashboard.loadError")}
          retryLabel={t("common.retry")}
          onRetry={() => void invoices.refetch()}
        />
      ) : null}
      {ready && project ? (
        <>
          {canSeeSpend ? (
            <>
              <OverviewDueTiles
                laborUnpaid={project.labor_unpaid ?? 0}
                laborUnassigned={metrics.laborUnassigned}
                pendingRefundCount={metrics.pendingCompany.count}
                pendingRefundTotal={metrics.pendingCompany.total}
                onPayLabor={payLabor}
                onOpenRefunds={() =>
                  // The company refunds page lists only companies the user administers:
                  // open it on this project's company, else stay on the project's expenses.
                  project.company_id && isCompanyAdmin(user, project.company_id)
                    ? router.push(
                        `/billing/refundable?company=${encodeURIComponent(project.company_id)}`,
                      )
                    : router.navigate("/(app)/(tabs)/expenses")
                }
              />
              <MonthSpendCard
                buckets={metrics.buckets}
                currentMonthKey={metrics.monthDelta.current.key}
                totalCurrent={metrics.monthDelta.current.total}
                totalDeltaPct={metrics.monthDelta.deltaPct}
                onOpenExpenses={openExpenses}
              />
              <TypeTrendsCard
                buckets={metrics.buckets}
                onOpenExpenses={openExpenses}
              />
            </>
          ) : null}
          <AgendaCard
            groups={agenda}
            onOpenPlanning={() => router.navigate("/(app)/(tabs)/planning")}
            onOpenTask={(task) =>
              router.navigate({
                pathname: "/(app)/(tabs)/planning",
                params: { task: task.id, project: projectId ?? undefined },
              })
            }
          />
          <TodayOnSiteCard
            address={project.address}
            // Attendance is scoped to the caller's own worker without labor or pay access, so
            // a head count would read "no worker on site" on a busy site.
            workersOnSite={canPayLabor ? workersOnSite : undefined}
            onLog={canManageLabor ? logToday : undefined}
          />
        </>
      ) : null}
    </InkSheetScreen>
  );
}

/** Worker mode (no project:manage_labor) replaces this tab with the worker's own view. */
export default function OverviewTab() {
  const { workerMode } = useWorkerMode();
  return workerMode ? <WorkerAttendanceTab /> : <OverviewTabContent />;
}
