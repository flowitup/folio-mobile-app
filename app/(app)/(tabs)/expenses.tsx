import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { ProjectTopBar } from "@/components/shell/project-top-bar";
import { useChatFabReserve } from "@/components/shell/chat-fab";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { ChipRow, Segmented } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { InkFigure, InkSheetScreen } from "@/components/ui/ink-sheet-screen";
import { MonthPicker, shortMonthLabel } from "@/components/ui/month-picker";
import { EmptyState, ErrorState } from "@/components/ui/primitives";
import { useBillingAccess } from "@/features/companies/companies-api";
import {
  deltaColor,
  formatDelta,
  monthInSentence,
} from "@/features/dashboard/overview-cards";
import {
  ExpenseMonthCard,
  MonthSectionHeader,
  PendingRefundBanner,
  PurseCard,
  PurseCardRow,
} from "@/features/invoices/expense-cards";
import { companyPurseCardSpent } from "@/features/explainer/site-spent-explainer";
import { ExpenseChartsView } from "@/features/invoices/expense-charts-view";
import { InvoiceExportSheet } from "@/features/invoices/invoice-export-sheet";
import type { InvoiceType } from "@/features/invoices/invoice-types";
import { useInvoices } from "@/features/invoices/invoices-api";
import { WorkerSalaryTab } from "@/features/labor/worker-salary-tab";
import { RestrictedArea } from "@/features/labor/restricted-area";
import {
  useRestrictedMember,
  useWorkerMode,
} from "@/features/labor/use-worker-mode";
import { useSelectedProject } from "@/features/projects/selected-project";
import { useProjectCan } from "@/features/projects/use-project-can";
import {
  businessToday,
  formatMonth,
  parseIsoDate,
  shiftMonth,
} from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import {
  EXPENSE_PERIOD_ALL,
  buildExpenseCharts,
} from "@/lib/invoices/expense-charts";
import { buildPursesSummary } from "@/lib/invoices/expense-purses";
import { owedAmount, useOwedWorkers } from "@/features/labor/owed-api";
import {
  groupInvoicesByMonth,
  ledgerTypeOf,
} from "@/lib/invoices/group-invoices-by-month";
import { computeMonthToDateDelta } from "@/lib/dashboard/overview-metrics";
import { buildSiteMoney } from "@/lib/dashboard/site-money";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { DARK, INK_BLOCK, useTokens } from "@/theme/tokens";
import { useInkStatusBar } from "@/theme/use-ink-status-bar";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

type Filter = "all" | Exclude<InvoiceType, "return">;
/**
 * Sprint 5 (owner's choice B, then 09/12/2026 23:50): the charts of the site, shown first, or
 * the ledger as before. The switch lists them in that order: "Biểu đồ | Sổ chi".
 */
type ExpensesView = "ledger" | "charts";
const EXPENSES_VIEWS: ExpensesView[] = ["charts", "ledger"];

/**
 * Wave 9 (Android round 4, uiautomator bounds): the ink header's "+ Chi phí" pill was 38 dp
 * (`h-11`, 1rem = 14 pt on the phone). It is now drawn at least the platform's touch minimum
 * (44 pt iOS, 48 dp Android and the web build), like the home hero's buttons (wave 7, item 5).
 * Object style, never a function (css-interop).
 */
const ADD_EXPENSE_TOUCH = { minHeight: BUTTON_MIN_HEIGHT.sm } as const;

const FILTERS: Filter[] = [
  "all",
  "released_funds",
  "labor",
  "materials_services",
  "others",
];
/** Same chips minus the financing side, for a caller without `project:view_budget`. */
const SPEND_ONLY_FILTERS: Filter[] = FILTERS.filter(
  (value) => value !== "released_funds",
);

/**
 * Chi phí (design 1b): ink header — project ▾, Fraunces title, month stepper — and hero with the
 * selected month's total, count + delta, outlined purse cards; then the paper sheet: type chips,
 * refund banner, the selected month's rows (headless) and older months under section headers,
 * export button. An accent "+ Chi phí" button beside the month total creates an expense — no
 * floating button over the rows, so no amount ever sits under it (P-11).
 */
function ExpensesTabContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const tokens = useTokens();
  // This screen builds its own ink header, so it owns the bar over it.
  useInkStatusBar(true);
  const { projectId, project } = useSelectedProject();
  const [filter, setFilter] = useState<Filter>("all");
  // A bar or a type tapped on the overview opens this tab on its month and type. The link
  // carries a changing `focus` nonce so the same bar tapped again re-applies them.
  const params = useLocalSearchParams<{
    month?: string;
    type?: string;
    focus?: string;
  }>();
  // Opens on "Biểu đồ" (owner, 09/12/2026), for a caller who has the switch; a link to rows of
  // the ledger (`focus`) opens "Sổ chi" from the first frame. The choice is not remembered
  // from one visit to the next. Without the switch this state is not read: `chartsOn` is false.
  const [view, setView] = useState<ExpensesView>(() =>
    params.focus ? "ledger" : "charts",
  );
  // "Chi theo tháng" and the cards that follow it: every month since the first expense entered,
  // one column per calendar month (owner, 10/12/2026: no year choice).
  // Opens on the business's (Paris) month, the one the overview calls "this month".
  const [month, setMonth] = useState(() => businessToday().slice(0, 7));
  useEffect(() => {
    if (!params.focus) return;
    // The link is to rows of the ledger: it shows them, whatever view was left open.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setView("ledger");
    if (params.month && /^\d{4}-\d{2}$/.test(params.month))
      setMonth(params.month);
    setFilter(
      params.type && (FILTERS as string[]).includes(params.type)
        ? (params.type as Filter)
        : "all",
    );
  }, [params.month, params.type, params.focus]);
  const invoices = useInvoices(projectId);
  const canViewBudget = useProjectCan(projectId, "project:view_budget");
  // Writing an invoice needs `project:manage_invoices`; without it the form would only walk
  // the user into a 403 on submit, so the "+" never appears.
  const canManageInvoices = useProjectCan(projectId, "project:manage_invoices");
  // The backend exports invoices only for a full project view (manage_labor or view_pay, as
  // its labor scope rule); a restricted member would only get a 403 from the sheet.
  const canManageLabor = useProjectCan(projectId, "project:manage_labor");
  const canViewPay = useProjectCan(projectId, "project:view_pay");
  const canExport = canManageLabor || canViewPay;
  const billing = useBillingAccess();
  // The last row (the export button) must clear the floating chat button.
  const bottomPadding = useChatFabReserve();
  useRefetchOnFocus(invoices.refetch);
  const pullToRefresh = usePullToRefresh([refreshKeys.projects], {
    onInk: true,
  });
  const exportSheet = useRef<BottomSheetModal>(null);

  const rows = useMemo(() => invoices.data?.invoices ?? [], [invoices.data]);
  const allMonths = useMemo(() => groupInvoicesByMonth(rows), [rows]);
  // The stepper cannot go past the newest month that has data (or the current month).
  const thisMonth = businessToday().slice(0, 7);
  const latestMonth =
    allMonths[0] && allMonths[0].monthKey > thisMonth
      ? allMonths[0].monthKey
      : thisMonth;
  // Type filtering is client-side (README "Chi phí"): one list fetch, chips just narrow it.
  // The list shows the selected month first, then the older months.
  const months = useMemo(() => {
    const filtered =
      filter === "all"
        ? rows
        : rows.filter((inv) => ledgerTypeOf(inv) === filter);
    return groupInvoicesByMonth(filtered)
      .filter((group) => group.monthKey <= month)
      .map((group) => ({
        monthKey: group.monthKey,
        // "All" heads the month with its spend (releases left out). With a chip
        // on, the header adds up exactly the rows listed under it, so the
        // released-funds chip shows the releases rather than 0.
        total:
          filter === "all"
            ? group.expenseSubtotal
            : group.categories.reduce((sum, c) => sum + c.subtotal, 0),
        // One date order for the whole card: the type groups have no header here, so
        // listing them back to back made the dates look shuffled.
        invoices: group.categories
          .flatMap((category) => category.items)
          .sort(
            (a, b) =>
              b.issue_date.localeCompare(a.issue_date) ||
              b.invoice_number.localeCompare(a.invoice_number),
          ),
      }))
      .filter((group) => group.invoices.length > 0);
  }, [rows, filter, month]);
  const summary = useMemo(() => buildPursesSummary(rows), [rows]);
  // "Biểu đồ" is for a caller who sees the site's totals today (`project:view_budget`): a site
  // manager keeps the page exactly as it was, with no switch and no new sum (owner's rule).
  const chartsOn = canViewBudget && view === "charts";
  const today = businessToday();
  const charts = useMemo(
    () =>
      canViewBudget && invoices.data
        ? buildExpenseCharts(
            rows,
            parseIsoDate(today) ?? new Date(),
            invoices.data.spent_by_purse_and_type,
            EXPENSE_PERIOD_ALL,
          )
        : null,
    [canViewBudget, invoices.data, rows, today],
  );
  const headline = useMemo(() => {
    // The figure above it is the month's SPEND — `expenseSubtotal` leaves the release
    // rows out — so the count beside it has to leave them out too, or a month with one
    // disbursement reads "4 items" next to a total that only adds up three of them.
    // Counts say what they cover, like the web dashboard: "7 dépenses · 2 avoirs".
    const current = allMonths.find((m) => m.monthKey === month);
    const totalOf = (key: string) =>
      allMonths.find((m) => m.monthKey === key)?.expenseSubtotal ?? 0;
    const previous = shiftMonth(month, -1);
    const total = totalOf(month);
    const previousTotal = totalOf(previous);
    return {
      total,
      count: (current?.expenseCount ?? 0) - (current?.returnCount ?? 0),
      returns: current?.returnCount ?? 0,
      released: current?.releasedSubtotal ?? 0,
      previous,
      // The running month compares days 1–today of both months, like the overview
      // and the web; a finished month compares whole months.
      deltaPct:
        month === thisMonth
          ? computeMonthToDateDelta(
              rows,
              parseIsoDate(businessToday()) ?? new Date(),
            ).deltaPct
          : previousTotal > 0
            ? Math.round(((total - previousTotal) / previousTotal) * 100)
            : null,
    };
  }, [allMonths, month, rows, thisMonth]);
  const meta = invoices.data;
  // Without `project:view_budget` the backend strips the release rows and
  // zeroes these totals, so the purse cards — spend as a share of what was
  // released — are hidden rather than drawn against zero.
  const releasedPersonal = meta?.funds_released_personal_total ?? 0;
  const releasedCompany =
    meta?.funds_released_company_total ??
    (meta?.funds_released_total ?? 0) - releasedPersonal;
  // Company purse spend = company-paid expenses + cash handed out to people (as on
  // the web): the handover left the company's hands, even though what it pays for
  // is booked elsewhere. The month headline and total expenses leave it out. The sum is
  // `companyPurseCardSpent`, the one the home hero's (i) sheet quotes (S3-MOB-13).
  const cashAdvanced = meta?.company_cash_advanced_total ?? 0;
  // The two purse cards' own numbers, named once: "Sổ chi" draws them in its cards and
  // "Biểu đồ" prints them in its first block, so both views show the same amounts.
  const companyPurseSpent = meta
    ? companyPurseCardSpent(meta, summary.company.spent)
    : 0;
  const personalPurseSpent =
    meta?.personal_spent_total ?? summary.personal.spent;
  const purses = useMemo(
    () =>
      meta && canViewBudget
        ? {
            company: {
              name: meta.company_name ?? null,
              released: releasedCompany,
              spent: companyPurseSpent,
              cashAdvanced,
            },
            personal: { released: releasedPersonal, spent: personalPurseSpent },
            unassigned:
              summary.unassigned.count > 0
                ? {
                    count: summary.unassigned.count,
                    spent: summary.unassigned.spent,
                  }
                : null,
          }
        : null,
    [
      meta,
      canViewBudget,
      releasedCompany,
      companyPurseSpent,
      cashAdvanced,
      releasedPersonal,
      personalPurseSpent,
      summary.unassigned.count,
      summary.unassigned.spent,
    ],
  );
  // "Số liệu công trình" under the purses: the home's own three figures, from the home's own
  // rules on this same list answer (`buildSiteMoney`) and the site's "Lương chưa trả". Owner and
  // admin only, as the purse block.
  const budgetValue = project?.budget == null ? null : Number(project.budget);
  const laborUnpaid = project?.labor_unpaid ?? 0;
  const hasProject = Boolean(project);
  // "/ tổng" after "Lương chưa trả" (owner, 10/12): the wages earned, all months, from the same
  // answer the (i) of that figure reads; nothing when the server has no month table.
  const owed = useOwedWorkers(projectId ?? "", canViewBudget && hasProject);
  const laborEarned = owed.data?.by_month
    ? Math.round(
        owed.data.by_month.reduce((sum, m) => sum + owedAmount(m.earned), 0) *
          100,
      ) / 100
    : null;
  const siteMoney = useMemo(() => {
    if (!meta || !hasProject || !canViewBudget) return null;
    const money = buildSiteMoney(meta, rows, budgetValue);
    return {
      remaining: money.budget.hasDenominator ? money.budget.left : null,
      remainingTotal: money.budget.hasDenominator
        ? money.budget.denominator
        : null,
      bankRemaining: money.bank.hasCredit ? money.bank.remaining : null,
      bankCredit: money.bank.hasCredit ? budgetValue : null,
      laborUnpaid,
      laborEarned,
    };
  }, [
    meta,
    hasProject,
    canViewBudget,
    rows,
    budgetValue,
    laborUnpaid,
    laborEarned,
  ]);
  // The (i) sheet's two links, and the home's "Khách đã trả": the ledger on "Giải ngân".
  const openReleases = () => {
    setMonth(latestMonth);
    setFilter("released_funds");
    setView("ledger");
  };
  // One button, one place at a time: beside the month total on "Sổ chi" (as before), beside the
  // title on "Biểu đồ", which has no month total.
  const addExpense =
    project && canManageInvoices ? (
      <Pressable
        testID="invoices-create"
        accessibilityRole="button"
        accessibilityLabel={t("invoices.addExpenseA11y")}
        onPress={() => router.push(`/projects/${projectId}/invoices/new`)}
        className="flex-row items-center gap-1.5 rounded-full bg-ink-block-accent pl-3 pr-4 active:opacity-80"
        style={ADD_EXPENSE_TOUCH}
      >
        <Icon name="plus" size={18} color={INK_BLOCK.bg} />
        <Text
          className="font-sans-semibold text-[14px]"
          style={{ color: INK_BLOCK.bg }}
          numberOfLines={1}
        >
          {t("invoices.addExpense")}
        </Text>
      </Pressable>
    ) : null;

  return (
    <View className="flex-1">
      <InkSheetScreen
        refreshControl={pullToRefresh}
        gap={14}
        bottomPadding={bottomPadding}
        scrollResetKey={chartsOn ? "charts" : "ledger"}
        header={
          <View className="bg-ink-block">
            <ProjectTopBar tone="ink" />
            <View className="flex-row items-center gap-2 pb-1 pl-5 pr-4 pt-3">
              <Text
                testID="expenses-title"
                className="min-w-0 flex-1 font-serif-medium text-[26px] leading-[30px] text-on-ink-block"
                numberOfLines={1}
              >
                {t("tabs.expenses")}
              </Text>
              {chartsOn ? (
                addExpense
              ) : (
                <MonthPicker
                  compact
                  tone="ink"
                  testID="expenses-month"
                  value={month}
                  max={latestMonth}
                  onChange={setMonth}
                  prevLabel={t("expenses.prevMonth")}
                  nextLabel={t("expenses.nextMonth")}
                />
              )}
            </View>
            {canViewBudget ? (
              <View className="px-4 pb-3 pt-2">
                <Segmented<ExpensesView>
                  testID="expenses-view"
                  tone="ink"
                  accessibilityLabel={t("expenseCharts.viewA11y")}
                  value={view}
                  onChange={setView}
                  options={EXPENSES_VIEWS.map((value) => ({
                    value,
                    label: t(
                      value === "ledger"
                        ? "expenseCharts.viewLedger"
                        : "expenseCharts.viewCharts",
                    ),
                  }))}
                />
              </View>
            ) : null}
          </View>
        }
        hero={
          chartsOn ? null : (
            <View className="px-5 pb-[22px] pt-[18px]">
              {invoices.isPending ? (
                <ActivityIndicator className="my-6" color={INK_BLOCK.text} />
              ) : null}
              {meta ? (
                <>
                  <View className="flex-row items-center gap-3">
                    <View className="min-w-0 flex-1">
                      <InkFigure
                        amount={
                          filter === "released_funds"
                            ? headline.released
                            : headline.total
                        }
                        size={36}
                        testID="expenses-total"
                      />
                    </View>
                    {addExpense}
                  </View>
                  {filter === "released_funds" ? (
                    <Text
                      testID="expenses-total-caption"
                      className="mt-1 font-sans text-[12.5px] leading-[17px] text-ink-block-muted"
                    >
                      {t("invoices.summary.releasedTotal")}
                    </Text>
                  ) : headline.count === 0 ? (
                    // Nothing spent in the month: say it, not "0 khoản chi · −100 %" (L0-18).
                    <Text
                      testID="expenses-total-caption"
                      className="mt-1 font-sans text-[12.5px] leading-[17px] text-ink-block-muted"
                    >
                      {t(
                        "invoices.summary.noSpendInMonth",
                        monthInSentence(month),
                      )}
                      {headline.returns > 0
                        ? ` · ${t("expenses.returnsCount", { count: headline.returns })}`
                        : ""}
                    </Text>
                  ) : (
                    <Text
                      testID="expenses-total-caption"
                      className="mt-1 font-sans text-[12.5px] leading-[17px] text-ink-block-muted"
                      accessibilityLabel={
                        // "—" alone says nothing to a screen reader (L0-18).
                        headline.deltaPct == null
                          ? [
                              t("expenses.spendCount", {
                                count: headline.count,
                              }),
                              ...(headline.returns > 0
                                ? [
                                    t("expenses.returnsCount", {
                                      count: headline.returns,
                                    }),
                                  ]
                                : []),
                              t("invoices.summary.noComparison"),
                            ].join(" · ")
                          : undefined
                      }
                    >
                      {t("expenses.spendCount", { count: headline.count })}
                      {headline.returns > 0
                        ? ` · ${t("expenses.returnsCount", { count: headline.returns })}`
                        : ""}{" "}
                      ·{" "}
                      <Text
                        style={{ color: deltaColor(headline.deltaPct, DARK) }}
                      >
                        {formatDelta(headline.deltaPct)}
                      </Text>{" "}
                      {t("invoices.summary.vsMonth", {
                        delta: "",
                        month: shortMonthLabel(headline.previous),
                      }).trim()}
                    </Text>
                  )}
                  {canViewBudget ? (
                    <PurseCardRow>
                      <PurseCard
                        testID="expenses-purse-company"
                        label={
                          meta.company_name ??
                          t("invoices.summary.companyPurse")
                        }
                        released={releasedCompany}
                        spent={companyPurseSpent}
                        cashAdvanced={cashAdvanced}
                        tone="company"
                      />
                      <PurseCard
                        testID="expenses-purse-personal"
                        label={t("invoices.summary.personalPurse")}
                        released={releasedPersonal}
                        spent={personalPurseSpent}
                        tone="personal"
                      />
                    </PurseCardRow>
                  ) : null}
                  {canViewBudget && summary.unassigned.count > 0 ? (
                    // Spend paid with a method flagged neither company nor personal sits in
                    // no purse; without this line the two cards cannot be squared with the
                    // project's total spend (the web shows the same note).
                    <Text
                      testID="expenses-no-purse"
                      accessibilityHint={t("invoices.summary.noPurseHint")}
                      className="mt-2 font-sans text-[12px] leading-[16px] text-ink-block-muted"
                    >
                      {t("invoices.summary.noPurseSpend", {
                        count: summary.unassigned.count,
                        amount: formatMoney(summary.unassigned.spent),
                      })}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>
          )
        }
      >
        {chartsOn ? (
          <ExpenseChartsView
            charts={charts}
            purses={purses}
            siteFigures={
              siteMoney
                ? {
                    ...siteMoney,
                    // The same sheet as on the home, on the same list answer.
                    bankExplainer: {
                      credit: budgetValue,
                      meta,
                      rows,
                      siteName: project?.name,
                      onRetry: () => void invoices.refetch(),
                      onOpenReleases: openReleases,
                      onOpenClientPayments: openReleases,
                    },
                  }
                : null
            }
            state={
              invoices.data ? "ready" : invoices.isError ? "error" : "loading"
            }
            today={today}
            onRetry={() => void invoices.refetch()}
            onOpenMonth={(monthKey) => {
              setMonth(monthKey);
              setFilter("all");
              setView("ledger");
            }}
            onOpenType={(type) => {
              setMonth(latestMonth);
              setFilter(type);
              setView("ledger");
            }}
            onOpenRefunds={
              billing.allowed
                ? () => router.push("/billing/refundable")
                : undefined
            }
          />
        ) : (
          <>
            <ChipRow<Filter>
              testID="expenses-filter"
              options={(canViewBudget ? FILTERS : SPEND_ONLY_FILTERS).map(
                (value) => ({
                  value,
                  label:
                    value === "all"
                      ? t("invoices.all")
                      : t(`expenses.filters.${value}`),
                }),
              )}
              value={filter}
              onChange={setFilter}
            />

            {invoices.isError && !meta ? (
              <ErrorState
                message={t("common.loadError")}
                retryLabel={t("common.retry")}
                onRetry={() => void invoices.refetch()}
              />
            ) : null}
            {meta && summary.refundable.count > 0 ? (
              <PendingRefundBanner
                count={summary.refundable.count}
                total={summary.refundable.total}
                onPress={
                  billing.allowed
                    ? () => router.push("/billing/refundable")
                    : undefined
                }
              />
            ) : null}

            {invoices.data && months.length === 0 ? (
              <EmptyState message={t("invoices.none")} />
            ) : null}
            {months.map((group) => (
              <View key={group.monthKey} style={{ gap: 10 }}>
                {group.monthKey !== month ? (
                  <MonthSectionHeader
                    label={formatMonth(group.monthKey)}
                    total={group.total}
                  />
                ) : null}
                <ExpenseMonthCard
                  testID={`invoices-month-${group.monthKey}`}
                  invoices={group.invoices}
                  onOpen={(invoiceId) =>
                    router.push(`/projects/${projectId}/invoices/${invoiceId}`)
                  }
                />
              </View>
            ))}

            {project && canExport ? (
              <Pressable
                testID="invoices-export"
                accessibilityRole="button"
                onPress={() => exportSheet.current?.present()}
                className="h-11 flex-row items-center justify-center gap-2 rounded-xl border border-line-2 active:opacity-70"
              >
                <Icon name="download" size={15} color={tokens.ink} />
                <Text className="font-sans-medium text-[13px] text-ink">
                  {t("expenses.export")}
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </InkSheetScreen>

      <InvoiceExportSheet
        ref={exportSheet}
        projectId={projectId}
        canViewBudget={canViewBudget}
      />
    </View>
  );
}

/** Worker mode (no project:manage_labor) replaces this tab with the worker's own view. */
export default function ExpensesTab() {
  const { t } = useTranslation();
  const { workerMode } = useWorkerMode();
  const restricted = useRestrictedMember();
  if (workerMode) return <WorkerSalaryTab />;
  // An unlinked member without labor or pay access gets an empty ledger and zero totals.
  if (restricted)
    return (
      <RestrictedArea
        title={t("tabs.expenses")}
        message={t("labor.restricted.expenses")}
      />
    );
  return <ExpensesTabContent />;
}
