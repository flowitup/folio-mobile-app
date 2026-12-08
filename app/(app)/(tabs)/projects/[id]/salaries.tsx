import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { useAuth } from "@/auth/auth-context";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FontScaleRelayout } from "@/components/ui/font-scale-relayout";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
} from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { showToast } from "@/components/ui/toast";
import { defaultWageMethodId } from "@/features/companies/payment-methods-api";
import {
  useCreateInvoice,
  useDeleteInvoice,
  useInvoices,
  usePaymentMethods,
} from "@/features/invoices/invoices-api";
import { useLaborMonthlySummary, useWorkers } from "@/features/labor/labor-api";
import { OwedWorkersList } from "@/features/labor/owed-workers";
import { RestrictedNotice } from "@/features/labor/restricted-area";
import { projectCan, useProject } from "@/features/projects/projects-api";
import {
  capitalizeFirst,
  formatDate,
  formatMonth,
  toIsoDate,
} from "@/lib/format/date";
import {
  formatAmountInput,
  formatMoney,
  formatNumber,
  parseCentsInput,
} from "@/lib/format/money";
import {
  UNASSIGNED_MONTH,
  buildWorkerSalaryMonths,
  salaryTotals,
} from "@/lib/labor/worker-salary-months";
import type { SalaryMonth } from "@/lib/labor/worker-salary-months";
import { hasFullLaborView } from "@/lib/labor/worker-mode";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { useTokens } from "@/theme/tokens";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

/** In list mode the months view's reads stay off, focus included. */
const noRefetch = () => undefined;

const STATUS_TONE = {
  paid: "success",
  partial: "warning",
  unpaid: "danger",
  overpaid: "warning",
  none: "neutral",
} as const;

/**
 * Salaries: one worker at a time, every month with work or a payment, earned vs paid, and
 * (admin / manager) mark a month paid — records a labor payment — or unpaid — removes them.
 *
 * As a route ("Lương" in the Menu), someone who sees every worker opens first on who is still
 * owed (C4, po.md §4); a tap pushes this same route with `?worker=<id>` on that worker's months,
 * so Back comes to the list where it was, refreshed on focus. Worker mode (a `projectId` prop)
 * and a member without the full labor view open on the months straight away, as before.
 */
type SalariesProps = {
  /** Worker mode renders this section as a tab for the selected project instead of a route. */
  projectId?: string;
  /** End padding of the list when it is that tab, which the chat button floats over. */
  bottomPadding?: number;
};

/** S4-H-4: mounted again when the phone's text size changes (see FontScaleRelayout). */
export default function ProjectSalariesSection(props: SalariesProps) {
  return (
    <FontScaleRelayout>
      <ProjectSalariesContent {...props} />
    </FontScaleRelayout>
  );
}

function ProjectSalariesContent({ projectId, bottomPadding }: SalariesProps) {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id: string; worker?: string }>();
  const id = projectId ?? params.id;
  const { user } = useAuth();
  const project = useProject(id);
  // Deactivated workers can still be owed wages.
  const workers = useWorkers(id, true, true);
  const fullLaborView = hasFullLaborView(project.data, user);
  // Worker mode (the `projectId` prop) without the full labor view is the worker's own pay,
  // with no worker picker (po.md B8: "besides their own days and pay"; pickers are not
  // reachable in worker mode): only the row linked to this account. A worker an administrator
  // gave "Xem lương người khác" (`project:view_pay`) keeps the picker and the crew, as the
  // server answers him (PO Q3, wave 6).
  const ownOnly = projectId !== undefined && !fullLaborView;
  const rows = useMemo(
    () =>
      ownOnly && workers.data
        ? workers.data.filter(
            (row) => Boolean(row.user_id) && row.user_id === user?.id,
          )
        : workers.data,
    [ownOnly, workers.data, user?.id],
  );
  const [workerId, setWorkerId] = useState<string | null>(
    projectId === undefined ? (params.worker ?? null) : null,
  );
  const worker =
    (rows ?? []).find((w) => w.id === workerId) ??
    (rows ?? []).find((w) => w.is_active) ??
    rows?.[0];
  // The owed list is the route's first screen for whoever sees every worker (C4).
  const listFirst = projectId === undefined && !params.worker;
  const listMode = listFirst && (project.isPending || fullLaborView);
  // The months view's reads wait until it is shown: the list needs none of them (an empty id
  // keeps a query off). A tap on a worker opens a new screen with `?worker=`, which reads them.
  const monthsId = listMode ? "" : id;
  const monthly = useLaborMonthlySummary(monthsId);
  const laborInvoices = useInvoices(monthsId, {
    type: "labor",
    workerId: worker?.id ?? null,
  });
  const paymentMethods = usePaymentMethods(
    listMode ? undefined : project.data?.company_id,
  );
  // Salaries speak of payments, never of invoices: one toast from this screen, none per row.
  const createInvoice = useCreateInvoice(id, { silent: true });
  const deleteInvoice = useDeleteInvoice(id, { silent: true });
  useRefetchOnFocus(listMode ? noRefetch : monthly.refetch);
  useRefetchOnFocus(listMode ? noRefetch : laborInvoices.refetch);
  const pullToRefresh = usePullToRefresh([refreshKeys.projects]);
  const canManage = projectCan(
    project.data,
    "project:manage_invoices",
    user?.permissions,
  );

  const months = useMemo(
    () =>
      worker
        ? buildWorkerSalaryMonths(
            monthly.data?.rows ?? [],
            laborInvoices.data?.invoices ?? [],
            worker.id,
          )
        : [],
    [monthly.data, laborInvoices.data, worker],
  );
  const totals = salaryTotals(months);

  const paySheet = useRef<BottomSheetModal>(null);
  const [paying, setPaying] = useState<SalaryMonth | null>(null);
  const [amount, setAmount] = useState("");
  const [methodId, setMethodId] = useState<string | null>(null);
  const [unpaying, setUnpaying] = useState<SalaryMonth | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const router = useRouter();
  const tokens = useTokens();

  function openPay(row: SalaryMonth) {
    setPaying(row);
    setAmount(formatAmountInput(Math.max(row.remaining, 0) || row.earned));
    // The company's wage default opens selected (po.md §2.2); without one, the field is as today.
    const fallback = defaultWageMethodId(paymentMethods.data);
    if (fallback) setMethodId(fallback);
    paySheet.current?.present();
  }

  function markPaid() {
    // Cents, as the server stores them, like the Labor tab's payment sheet.
    const value = parseCentsInput(amount);
    if (!paying || !worker || !value || value <= 0)
      return showToast(t("labor.payments.amountRequired"), "error");
    createInvoice.mutate(
      {
        type: "labor",
        // Local calendar day: the UTC one is still yesterday after midnight in France or Vietnam.
        issue_date: toIsoDate(new Date()),
        recipient_name: worker.name,
        items: [
          {
            description: t("labor.payments.itemDescription", {
              month: formatMonth(paying.month),
            }),
            quantity: 1,
            unit_price: value,
            vat_rate: 0,
          },
        ],
        payment_method_id: methodId,
        service_month: `${paying.month}-01`,
        worker_id: worker.id,
      },
      {
        onSuccess: () => {
          paySheet.current?.dismiss();
          showToast(t("salaries.paidToast"), "success");
        },
      },
    );
  }

  async function markUnpaid(row: SalaryMonth) {
    const results = await Promise.allSettled(
      row.invoices.map((inv) =>
        deleteInvoice.mutateAsync({ invoiceId: inv.id }),
      ),
    );
    setUnpaying(null);
    if (results.every((r) => r.status === "fulfilled"))
      showToast(t("salaries.unpaidToast"), "success");
  }

  const loading =
    workers.isPending ||
    monthly.isPending ||
    (worker && laborInvoices.isPending);

  if (listMode)
    return (
      <View className="flex-1 bg-paper">
        <ScrollView
          refreshControl={pullToRefresh}
          contentContainerClassName="p-4 pb-12"
          testID="salaries-owed-screen"
        >
          {project.isPending ? (
            <ActivityIndicator className="mt-4" />
          ) : (
            <OwedWorkersList
              projectId={id}
              workers={workers.data}
              siteName={project.data?.name}
              onOpenWorker={(next) =>
                router.push(
                  `/projects/${id}/salaries?worker=${encodeURIComponent(next)}`,
                )
              }
              onOpenPayments={() =>
                router.navigate({
                  pathname: "/(app)/(tabs)/labor",
                  params: { segment: "payments", focus: Date.now().toString() },
                })
              }
            />
          )}
        </ScrollView>
      </View>
    );

  return (
    <View className="flex-1 bg-paper">
      <ScrollView
        refreshControl={pullToRefresh}
        contentContainerClassName={
          bottomPadding === undefined ? "p-4 pb-12" : "p-4"
        }
        contentContainerStyle={
          bottomPadding === undefined
            ? undefined
            : { paddingBottom: bottomPadding }
        }
      >
        {(workers.isError && !workers.data) ||
        (monthly.isError && !monthly.data) ? (
          <ErrorState
            message={t("common.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => {
              if (workers.isError) void workers.refetch();
              if (monthly.isError) void monthly.refetch();
            }}
          />
        ) : null}
        {rows && rows.length === 0 ? (
          fullLaborView ? (
            <EmptyState message={t("salaries.noWorkers")} />
          ) : (
            // Without labor or pay access the backend lists only the worker linked to this
            // account, so an empty roster means "not yours to see", not "no worker".
            <RestrictedNotice message={t("labor.restricted.salaries")} />
          )
        ) : null}
        {!ownOnly && (rows?.length ?? 0) > 0 ? (
          <Select
            testID="salaries-worker"
            label={t("salaries.worker")}
            value={worker?.id ?? null}
            options={(rows ?? []).map((w) => ({
              value: w.id,
              label: w.is_active
                ? w.name
                : `${w.name} (${t("labor.workers.inactive", { defaultValue: "inactive" })})`,
            }))}
            onChange={setWorkerId}
          />
        ) : null}
        {loading ? <ActivityIndicator className="mt-4" /> : null}
        {worker && !loading ? (
          <Card className="mb-3" testID="salaries-totals">
            <View className="flex-row justify-between">
              <Text className="text-sm text-muted-foreground">
                {t("salaries.totalEarned")}
              </Text>
              <Text className="text-sm text-primary">
                {formatMoney(totals.earned)}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text className="text-sm text-muted-foreground">
                {t("salaries.totalPaid")}
              </Text>
              <Text className="text-sm text-primary">
                {formatMoney(totals.paid)}
              </Text>
            </View>
            {/* Each month stands alone: what is owed and what was overpaid are two lines,
                never netted into one figure. */}
            <View className="flex-row justify-between">
              <Text className="text-base font-semibold text-primary">
                {t("salaries.outstanding")}
              </Text>
              <Text
                testID="salaries-outstanding"
                className={`text-base font-semibold ${totals.remaining > 0 ? "text-danger" : "text-primary"}`}
              >
                {formatMoney(totals.remaining)}
              </Text>
            </View>
            {totals.overpaid > 0 ? (
              <View className="flex-row justify-between">
                <Text className="text-base font-semibold text-primary">
                  {t("salaries.status.overpaid")}
                </Text>
                <Text
                  testID="salaries-overpaid"
                  className="text-base font-semibold text-primary"
                >
                  {formatMoney(totals.overpaid)}
                </Text>
              </View>
            ) : null}
            {!canManage ? (
              <Text className="mt-2 text-xs text-muted-foreground">
                {t("salaries.readOnly")}
              </Text>
            ) : null}
          </Card>
        ) : null}
        {worker && !loading && months.length === 0 ? (
          <EmptyState message={t("salaries.noMonths")} />
        ) : null}
        {months.map((row) => (
          <Card key={row.month || "unassigned"} className="mb-2">
            <Pressable
              testID={`salary-month-${row.month || "unassigned"}`}
              accessibilityRole="button"
              accessibilityState={{ expanded: expanded === row.month }}
              className="active:opacity-70"
              onPress={() =>
                setExpanded(expanded === row.month ? null : row.month)
              }
            >
              <View className="flex-row items-center justify-between">
                <View className="flex-1 flex-row items-center gap-1">
                  <Icon
                    name={
                      expanded === row.month ? "chevron-down" : "chevron-right"
                    }
                    size={16}
                    color={tokens.muted}
                  />
                  <Text className="text-base font-semibold text-primary">
                    {row.month === UNASSIGNED_MONTH
                      ? capitalizeFirst(t("salaries.noMonth"))
                      : capitalizeFirst(formatMonth(row.month))}
                  </Text>
                  {row.invoices.length > 0 ? (
                    <Text className="text-xs text-muted-foreground">
                      {" · "}
                      {t("salaries.paymentsCount", {
                        count: row.invoices.length,
                      })}
                    </Text>
                  ) : null}
                </View>
                <Badge
                  label={t(`salaries.status.${row.status}`)}
                  tone={STATUS_TONE[row.status]}
                />
              </View>
              <Text className="text-xs text-muted-foreground">
                {t("salaries.days", {
                  count: row.days,
                  value: formatNumber(row.days, 1),
                })}{" "}
                · {t("salaries.earned")} {formatMoney(row.earned)} ·{" "}
                {t("salaries.paid")} {formatMoney(row.paid)}
                {row.remaining > 0
                  ? ` · ${t("salaries.remaining")} ${formatMoney(row.remaining)}`
                  : row.remaining < 0
                    ? ` · ${t("salaries.status.overpaid")} ${formatMoney(-row.remaining)}`
                    : ""}
              </Text>
            </Pressable>
            {expanded === row.month ? (
              <View
                className="mt-2 border-t border-border pt-2"
                testID={`salary-payments-${row.month || "unassigned"}`}
              >
                {row.invoices.length === 0 ? (
                  <Text className="text-xs text-muted-foreground">
                    {t("salaries.noPayments")}
                  </Text>
                ) : (
                  <Text className="text-xs text-muted-foreground">
                    {t("salaries.payments")}
                  </Text>
                )}
                {row.invoices.map((inv) => (
                  <Pressable
                    key={inv.id}
                    testID={`salary-payment-${inv.id}`}
                    accessibilityRole="link"
                    hitSlop={6}
                    className="flex-row items-center justify-between py-1 active:opacity-70"
                    onPress={() =>
                      router.push(`/projects/${id}/invoices/${inv.id}`)
                    }
                  >
                    <Text className="flex-1 text-xs text-primary underline">
                      {inv.invoice_number} · {formatDate(inv.issue_date)} ·{" "}
                      {formatMoney(inv.total_amount)}
                    </Text>
                    <Icon name="chevron-right" size={14} color={tokens.muted} />
                  </Pressable>
                ))}
              </View>
            ) : null}
            {canManage ? (
              <View className="mt-2 flex-row gap-2">
                {row.status !== "paid" &&
                row.status !== "overpaid" &&
                row.earned > 0 &&
                row.month !== UNASSIGNED_MONTH ? (
                  <Button
                    testID={`salary-pay-${row.month}`}
                    label={t("salaries.markPaid")}
                    size="sm"
                    onPress={() => openPay(row)}
                  />
                ) : null}
                {row.paid > 0 ? (
                  <Button
                    testID={`salary-unpay-${row.month || "unassigned"}`}
                    label={t("salaries.markUnpaid")}
                    size="sm"
                    variant="secondary"
                    onPress={() => setUnpaying(row)}
                  />
                ) : null}
              </View>
            ) : null}
          </Card>
        ))}
      </ScrollView>

      <Sheet
        ref={paySheet}
        title={
          paying
            ? t("salaries.markPaidTitle", { month: formatMonth(paying.month) })
            : ""
        }
        snapPoints={["55%"]}
      >
        <View className="p-4">
          <Input
            testID="salary-amount"
            label={t("salaries.amount")}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
          />
          <Select
            testID="salary-method"
            label={t("salaries.paymentMethod")}
            value={methodId ?? "__none__"}
            options={[
              { value: "__none__", label: t("salaries.noPaymentMethod") },
              ...(paymentMethods.data ?? [])
                .filter((m) => m.is_active)
                .map((m) => ({ value: m.id, label: m.label })),
            ]}
            onChange={(v) => setMethodId(v === "__none__" ? null : v)}
          />
          <Button
            testID="salary-pay-submit"
            label={t("salaries.markPaid")}
            loading={createInvoice.isPending}
            onPress={markPaid}
          />
        </View>
      </Sheet>
      <ConfirmDialog
        visible={unpaying !== null}
        title={t("salaries.unpaidConfirm", {
          count: unpaying?.invoices.length ?? 0,
          month:
            unpaying && unpaying.month !== UNASSIGNED_MONTH
              ? formatMonth(unpaying.month)
              : t("salaries.noMonth"),
        })}
        confirmLabel={t("salaries.markUnpaid")}
        cancelLabel={t("common.cancel")}
        destructive
        loading={deleteInvoice.isPending}
        onCancel={() => setUnpaying(null)}
        onConfirm={() => unpaying && void markUnpaid(unpaying)}
      />
    </View>
  );
}
