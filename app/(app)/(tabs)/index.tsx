import { useRouter } from "expo-router";
import { Fragment, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { ProjectTopBar } from "@/components/shell/project-top-bar";
import { FontScaleRelayout } from "@/components/ui/font-scale-relayout";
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
import {
  HOME_FIRST_BLOCK,
  homeBlockOrder,
} from "@/features/dashboard/home-order";
import {
  FourMonthSpendCard,
  useFourMonthCardState,
} from "@/features/dashboard/four-month-spend-card";
import { NeedsActionCard } from "@/features/dashboard/needs-action-card";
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
  bankCreditDrawnTotal,
  computeBankReleaseMetrics,
  computeClientPayments,
  computeNotBankMoney,
} from "@/lib/dashboard/bank-release-metrics";
import { buildFourMonthSpend } from "@/lib/dashboard/four-month-spend";
import { countWorkersOnSite } from "@/lib/dashboard/weather";
import { groupAgendaTasks } from "@/lib/dashboard/overview-agenda";
import {
  buildMonthlySpendSeries,
  buildTypeMonthlyBuckets,
  computeBankOutstanding,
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
 * Tổng quan (design 1b, L34): the money card (ink hero: remaining figure, ring gauge, quick
 * actions), "Hôm nay", "Cần xử lý" (wages owed and the two refund figures), the month, the
 * week's agenda. The first two cards follow HOME_FIRST_BLOCK (B10 = A: money first).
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
  // "Chờ ngân hàng hoàn" is new on the phone: it goes to whoever sees the bank pill on the
  // web's site overview today (labor, pay or expenses right). Owner question 5, team default.
  const seesBankRefund = canManageLabor || canViewPay || canManageInvoices;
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
  const list = invoices.data;
  const rows = useMemo(() => list?.invoices ?? [], [list]);
  const fundsReleased = list?.funds_released_total ?? 0;
  const budgetValue = project?.budget == null ? null : Number(project.budget);
  const metrics = useMemo(() => {
    const spentTotal = computeSpentTotal(rows);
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
      // The bank side overlaps the company side (B-126): two figures, never added.
      pendingBank: computeBankOutstanding(rows),
      // Labor paid without a worker settles nobody's pay: the unpaid tile says it apart.
      laborUnassigned: rows
        .filter((row) => row.type === "labor" && !row.worker_id)
        .reduce((sum, row) => sum + row.total_amount, 0),
      // Every client payment on a facture, ticked or not: the hero's "Khách đã trả" line.
      clientPayments: computeClientPayments(list, rows),
      // Manual "Giải ngân" rows flagged "Không phải tiền NH" (po.md §14.8): apart, not deducted.
      notBankMoney: computeNotBankMoney(list, rows),
      // "Chưa giải ngân", rule A (owner, 2026-12-08, po.md §14): the bank credit minus what the
      // server counts as drawn (manual releases, bank refunds, client payments ticked "Ngân hàng
      // đã hoàn cho khách"). Read from the API like the web, never summed here.
      bank: computeBankReleaseMetrics(budgetValue, bankCreditDrawnTotal(list)),
      buckets: buildTypeMonthlyBuckets(rows, 6, referenceDate),
      // S3-MOB-14 "Chi 4 tháng": the same rows, the same day, the hero's own "Đã chi".
      fourMonths: list
        ? buildFourMonthSpend(rows, referenceDate, spentTotal)
        : null,
    };
  }, [list, rows, budgetValue, fundsReleased, referenceDate]);
  const fourMonthState = useFourMonthCardState(invoices, businessDay);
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

  // The company refunds page lists only companies the user administers: open it on this
  // project's company, else stay on the project's expenses.
  const openRefunds = () => {
    if (!project) return;
    if (project.company_id && isCompanyAdmin(user, project.company_id))
      router.push(
        `/billing/refundable?company=${encodeURIComponent(project.company_id)}`,
      );
    else router.navigate("/(app)/(tabs)/expenses");
  };
  const firstBlocks = homeBlockOrder(HOME_FIRST_BLOCK, canSeeSpend);
  // The money card leaves the ink hero only when "Hôm nay" goes first (the other order).
  const moneyInSheet =
    firstBlocks[0] === "today" && firstBlocks.includes("money");
  const moneyCard =
    ready && project ? (
      <OverviewHero
        budget={metrics.budget}
        spentTotal={metrics.spentTotal}
        spentByCredits={
          invoices.data?.company_spent_total ?? project.spent_by_credits ?? 0
        }
        spentPersonal={
          invoices.data?.personal_spent_total ?? project.spent_personal ?? 0
        }
        bankRemaining={
          canViewBudget && metrics.bank.hasCredit
            ? metrics.bank.remaining
            : null
        }
        clientPaid={canViewBudget ? metrics.clientPayments.total : 0}
        // "Khách đã trả" opens the Chi phí list on the releases, where the client payments are.
        onOpenClientPayments={() => openExpenses({ type: "released_funds" })}
        notBankMoney={
          canViewBudget ? metrics.notBankMoney : { total: 0, count: 0 }
        }
        onAddInvoice={() => router.push(`/projects/${projectId}/invoices/new`)}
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
        // S3-MOB-13: the (i) beside the hero's label reads the same list answer as the hero.
        spendExplainer={{
          answer: invoices.data,
          siteName: project.name,
          laborUnpaid: project.labor_unpaid,
          onRetry: () => void invoices.refetch(),
          onOpenExpenses: () => openExpenses(),
        }}
        // S3-MOB-13: the (i) after "Chưa giải ngân" reads the same list answer as that line; its
        // two links open the Chi phí list on "Giải ngân", as "Khách đã trả" does.
        bankExplainer={{
          credit: budgetValue,
          meta: invoices.data,
          rows,
          siteName: project.name,
          onRetry: () => void invoices.refetch(),
          onOpenReleases: () => openExpenses({ type: "released_funds" }),
          onOpenClientPayments: () => openExpenses({ type: "released_funds" }),
        }}
      />
    ) : null;
  // On ink above the sheet when the money card comes first (the order shipped).
  const heroMoney = moneyInSheet ? null : moneyCard;
  // "Hôm nay" needs only the site: it does not wait for the expense list.
  const todayCard = project ? (
    <TodayOnSiteCard
      address={project.address}
      // Attendance is scoped to the caller's own worker without labor or pay access, so
      // a head count would read "no worker on site" on a busy site.
      workersOnSite={canPayLabor ? workersOnSite : undefined}
      onLog={canManageLabor ? logToday : undefined}
    />
  ) : null;

  return (
    <InkSheetScreen
      refreshControl={pullToRefresh}
      bottomPadding={bottomPadding}
      header={<ProjectTopBar tone="ink" />}
      hero={
        moneyCard ? (
          heroMoney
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
      {project ? (
        <>
          {firstBlocks.map((block) =>
            block === "today" ? (
              <Fragment key="today">{todayCard}</Fragment>
            ) : moneyInSheet && moneyCard ? (
              <View
                key="money"
                testID="overview-money-card"
                className="overflow-hidden rounded-[20px] bg-ink-block"
              >
                {moneyCard}
              </View>
            ) : null,
          )}
          {canSeeSpend ? (
            <>
              <NeedsActionCard
                laborUnpaid={project.labor_unpaid ?? 0}
                laborUnassigned={metrics.laborUnassigned}
                companyRefund={metrics.pendingCompany}
                bankRefund={seesBankRefund ? metrics.pendingBank : null}
                onPayLabor={payLabor}
                onOpenCompanyRefunds={openRefunds}
                // No bank-side filter exists on the phone yet: the bank row opens the same
                // pair of lists as the company row (no new page).
                onOpenBankRefunds={openRefunds}
                // "Lương chưa trả" comes with the site; the two refund figures wait for the
                // expense list: a skeleton per row, or "Không tải được…" with "Thử lại".
                refundsState={
                  invoices.data
                    ? "ready"
                    : invoices.isError
                      ? "error"
                      : "loading"
                }
                onRetryRefunds={() => void invoices.refetch()}
              />
              {ready ? (
                <>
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
            </>
          ) : null}
          {ready ? (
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
          ) : null}
          {/* S3-MOB-14: after every approved block, so none of them moves (po.md §17.9).
              Owner, admin and site manager; worker mode has its own tab. No "Xem bằng sơ đồ"
              until the phone diagrams (S3-MOB-15) are in the same build. */}
          {canSeeSpend ? (
            <FourMonthSpendCard
              state={fourMonthState}
              spend={metrics.fourMonths}
              referenceDate={referenceDate}
              onRetry={() => void invoices.refetch()}
            />
          ) : null}
        </>
      ) : null}
    </InkSheetScreen>
  );
}

/**
 * Worker mode (no project:manage_labor) replaces this tab with the worker's own view. S4-H-4:
 * mounted again when the phone's text size changes (FontScaleRelayout), so no line keeps the
 * height measured at the old size.
 */
export default function OverviewTab() {
  const { workerMode } = useWorkerMode();
  return (
    <FontScaleRelayout>
      {workerMode ? <WorkerAttendanceTab /> : <OverviewTabContent />}
    </FontScaleRelayout>
  );
}
