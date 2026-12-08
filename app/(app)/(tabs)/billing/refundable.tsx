import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useCallback, useMemo, useRef, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { useAuth } from "@/auth/auth-context";
import { isPlatformOps } from "@/auth/permissions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Badge,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
} from "@/components/ui/primitives";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { showToast } from "@/components/ui/toast";
import { SearchInput } from "@/components/ui/input";
import {
  useRefundChannelCount,
  useRefundableCandidates,
  useRefundableExpenses,
  useSetRefundable,
} from "@/features/billing/refundable-api";
import {
  useBillingAccess,
  useMyCompanies,
} from "@/features/companies/companies-api";
import type {
  RefundableExpense,
  RefundableExpenseAttachment,
  RefundableStatus,
  RefundedBy,
} from "@/features/invoices/invoice-types";
import { openAttachment } from "@/features/invoices/invoices-api";
import { formatDate } from "@/lib/format/date";
import { formatMoney, formatPercent } from "@/lib/format/money";
import { refundSplit } from "@/lib/invoices/refund-split";
import { useRefetchOnFocus } from "@/lib/query/use-refetch-on-focus";
import { ApiError } from "@/lib/query/api-error";
import { apiErrorMessage } from "@/lib/query/api-error-message";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useLargeText } from "@/lib/hooks/use-large-text";
import { useOpeningFile } from "@/lib/files/use-opening-file";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

const STATUSES: RefundableStatus[] = [
  "refundable",
  "refund_pending",
  "refunded",
];
const REFUNDED_BY: RefundedBy[] = ["company", "bank", "both"];
/** Keeps the focus hook's dependency stable while the caller has no access to the list. */
const NOOP_REFETCH = () => {};

const STATUS_TONE = {
  refundable: "warning",
  refund_pending: "neutral",
  refunded: "success",
} as const;

/** Company-wide materials & services expenses tracked for reimbursement (web refundable-invoices page). */
export default function RefundableExpensesScreen() {
  const { t, i18n } = useTranslation();
  /** A PDF opens in the in-app viewer, anything else in the share sheet (web preview dialog). */
  // The file downloads before the viewer opens: the link shows a spinner meanwhile.
  const opener = useOpeningFile();
  const openExpenseAttachment = (attachment: RefundableExpenseAttachment) =>
    opener
      .run(attachment.id, () => openAttachment(attachment))
      .catch((e: unknown) =>
        showToast(apiErrorMessage(e, t, i18n.language), "error"),
      );
  // The whole screen rides the company-scoped billing API, which only a company admin may
  // call: without the gate a refused caller just watched a spinner turn into a blank page.
  const access = useBillingAccess();
  const { user, refreshUser } = useAuth();
  const companies = useMyCompanies();
  // The list is scoped to companies the caller administers (platform ops may read any): picking
  // one where they are only a member answered 403 and left the screen on "Could not load".
  const platformOps = isPlatformOps(user);
  const companyOptions = useMemo(
    () =>
      (companies.data ?? []).filter((c) => platformOps || c.role === "admin"),
    [companies.data, platformOps],
  );
  // Opened from a project's overview: that project's company (?company=).
  const { company: requestedCompany } = useLocalSearchParams<{ company?: string }>();
  const [companyId, setCompanyId] = useState<string | null>(
    typeof requestedCompany === "string" && requestedCompany ? requestedCompany : null,
  );
  const expenses = useRefundableExpenses(companyId, access.allowed);
  // S4-H-3 (J3-044): how many expenses each channel still owes, counted by the server.
  const companyPendingCount = useRefundChannelCount(
    "company",
    companyId,
    access.allowed,
  );
  const bankPendingCount = useRefundChannelCount(
    "bank",
    companyId,
    access.allowed,
  );
  // From the phone's large text on (S3-MOB-6's threshold), the two pending figures stack: at
  // 360 dp and 150 % a half-width card is too narrow for "12 029,19 €" (po.md §8.2).
  const largeText = useLargeText();
  const refetchExpenses = expenses.refetch;
  const refetchCompanyCount = companyPendingCount.refetch;
  const refetchBankCount = bankPendingCount.refetch;
  const refetchAll = useCallback(() => {
    void refetchExpenses();
    void refetchCompanyCount();
    void refetchBankCount();
  }, [refetchExpenses, refetchCompanyCount, refetchBankCount]);
  // `refetch()` runs even a disabled query, so the focus hook has to respect the gate too.
  useRefetchOnFocus(access.allowed ? refetchAll : NOOP_REFETCH);
  const pullToRefresh = usePullToRefresh(
    [refreshKeys.billing, refreshKeys.companies],
    { refetch: [refreshUser] },
  );
  const setRefundable = useSetRefundable();
  // The bulk "add" loop reports once for the batch, so its writes stay quiet.
  const bulkSetRefundable = useSetRefundable(true);
  const [pendingRefunded, setPendingRefunded] =
    useState<RefundableExpense | null>(null);
  const [removing, setRemoving] = useState<RefundableExpense | null>(null);

  const refundedBySheet = useRef<BottomSheetModal>(null);
  const addSheet = useRef<BottomSheetModal>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [search, setSearch] = useState("");
  // The search runs on the server, so an expense past the first page is found too.
  const searchQuery = useDebouncedValue(search.trim());
  const candidates = useRefundableCandidates(
    companyId,
    addOpen && access.allowed,
    searchQuery,
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);

  const filteredCandidates = useMemo(
    () => (candidates.data?.pages ?? []).flatMap((page) => page.items),
    [candidates.data],
  );
  const expenseRows = useMemo(
    () => (expenses.data?.pages ?? []).flatMap((page) => page.items),
    [expenses.data],
  );

  function changeStatus(expense: RefundableExpense, status: RefundableStatus) {
    if (status === expense.refundable_status) return;
    if (status === "refunded") {
      setPendingRefunded(expense);
      refundedBySheet.current?.present();
      return;
    }
    setRefundable.mutate({ invoiceId: expense.id, status });
  }

  /**
   * One toast for the batch, not one per expense. The expenses go one at a time, and a rate
   * limit (429) pauses for the wait the server gives before going on, so a long selection is
   * not cut off. Whatever still fails stays selected, with the sheet open, to try again; the
   * sheet closes once everything went through.
   */
  async function addSelected() {
    setAdding(true);
    const failed = new Set<string>();
    let added = 0;
    for (const id of selected) {
      for (let attempt = 0; ; attempt += 1) {
        try {
          await bulkSetRefundable.mutateAsync({
            invoiceId: id,
            status: "refundable",
          });
          added += 1;
          break;
        } catch (e) {
          if (e instanceof ApiError && e.status === 429 && attempt < 3) {
            const wait = Math.min(e.retryAfter ?? 5, 65);
            showToast(
              t("billing.refundable.dialog.waiting", { count: wait }),
              "info",
            );
            await new Promise((resolve) => setTimeout(resolve, wait * 1000));
            continue;
          }
          failed.add(id);
          break;
        }
      }
    }
    setAdding(false);
    if (failed.size === 0) {
      showToast(
        t("billing.refundable.dialog.added", { count: added }),
        "success",
      );
      setSelected(new Set());
      addSheet.current?.dismiss();
      return;
    }
    setSelected(failed);
    showToast(
      added === 0
        ? t("billing.refundable.dialog.addFailed")
        : t("billing.refundable.dialog.partialKept", {
            added,
            failed: failed.size,
          }),
      "error",
    );
  }

  const summary = expenses.data?.pages[0]?.summary;
  const split = summary ? refundSplit(summary) : null;

  if (access.loading)
    return (
      <View className="flex-1 bg-paper">
        <ScreenHeader title={t("billing.refundable.title")} back />
        <ActivityIndicator className="mt-8" />
      </View>
    );
  if (!access.allowed)
    return (
      <View className="flex-1 bg-paper">
        <ScreenHeader title={t("billing.refundable.title")} back />
        <EmptyState message={t("billing.accessDenied")} />
      </View>
    );

  return (
    <View className="flex-1 bg-paper">
      <ScreenHeader
        title={t("billing.refundable.title")}
        back
        right={
          <Button
            testID="refundable-add"
            label={`＋ ${t("billing.refundable.add")}`}
            size="sm"
            onPress={() => {
              setAddOpen(true);
              addSheet.current?.present();
            }}
          />
        }
      />
      <ScrollView
        refreshControl={pullToRefresh}
        contentContainerClassName="p-4 pb-12"
      >
        {companyOptions.length > 1 ? (
          <Select
            testID="refundable-company"
            value={companyId ?? "__all__"}
            options={[
              { value: "__all__", label: t("billing.refundable.allCompanies") },
              ...companyOptions.map((c) => ({
                value: c.id,
                label: c.legal_name,
              })),
            ]}
            onChange={(v) => setCompanyId(v === "__all__" ? null : v)}
          />
        ) : null}
        {summary && split ? (
          // S4-H-3 (J3-044): what is still owed comes first, as two figures side by side with
          // the words of the home and the web, each with its own amount and its own count from
          // the server. They overlap, so they are never added together and never one figure.
          // With large text they stack, each at the full width, so no amount is ever cut.
          <View
            testID="refund-pending-pair"
            className={largeText ? "mb-2 gap-2" : "mb-2 flex-row gap-2"}
          >
            {(
              [
                [
                  "companyPending",
                  t("homeNeedsAction.companyRefund"),
                  summary.refundable_amount,
                  companyPendingCount.data,
                ],
                [
                  "bankPending",
                  t("homeNeedsAction.bankRefund"),
                  summary.bank_outstanding,
                  bankPendingCount.data,
                ],
              ] as const
            ).map(([key, label, value, count]) =>
              value === undefined ? null : (
                <Card
                  key={key}
                  testID={`summary-${key}`}
                  className={largeText ? undefined : "flex-1"}
                >
                  <Text className="text-xs text-muted-foreground">{label}</Text>
                  <Text
                    testID={`summary-${key}-amount`}
                    className="text-base font-semibold text-primary"
                  >
                    {formatMoney(value)}
                  </Text>
                  {/* No count until the server gave one: never a 0 as a fact. */}
                  {count !== undefined ? (
                    <Text
                      testID={`summary-${key}-count`}
                      className="text-xs text-muted-foreground"
                    >
                      {t("expenses.itemsCount", { count })}
                    </Text>
                  ) : null}
                </Card>
              ),
            )}
          </View>
        ) : null}
        {summary && split ? (
          // Refunded so far: the total of both flows on its own line, then its two parts.
          <View className="mb-3 flex-row flex-wrap gap-2">
            {(
              [
                ["refundedTotal", split.totalFlows],
                ["refundedByCompany", summary.refunded_by_company],
                ["refundedByBank", summary.refunded_by_bank],
              ] as const
            ).map(([key, value]) => (
              <Card
                key={key}
                className={
                  key === "refundedTotal" ? "w-full" : "min-w-[45%] flex-1"
                }
              >
                <Text className="text-xs text-muted-foreground">
                  {t(`billing.refundable.summary.${key}`)}
                </Text>
                <Text
                  testID={`summary-${key}`}
                  className="text-base font-semibold text-primary"
                >
                  {formatMoney(value)}
                </Text>
              </Card>
            ))}
          </View>
        ) : null}
        {summary && split && summary.refunded_total !== 0 ? (
          // Company only / both / bank only, as shares of the unique refunded total.
          <View testID="refund-split-bar" className="mb-3">
            <View className="h-2 flex-row overflow-hidden rounded-full">
              <View
                className="bg-positive"
                style={{ width: `${split.companyPercent}%` }}
              />
              <View
                className="bg-accent"
                style={{ width: `${split.bothPercent}%` }}
              />
              <View
                className="bg-ink-2"
                style={{ width: `${split.bankPercent}%` }}
              />
            </View>
            <View className="mt-1 flex-row justify-between gap-2">
              <Text className="font-sans text-xs text-muted">
                {/* C6: "43 %" through the shared format (S4-H-3, J3-044). */}
                {t("s4h3RefundShare.company", {
                  percent: formatPercent(split.companyPercent),
                })}
              </Text>
              {summary.refunded_by_both > 0 ? (
                <Text
                  testID="refund-split-both"
                  className="font-sans text-xs text-muted"
                >
                  {t("s4h3RefundShare.both", {
                    percent: formatPercent(split.bothPercent),
                  })}
                </Text>
              ) : null}
              <Text className="font-sans text-xs text-muted">
                {t("s4h3RefundShare.bank", {
                  percent: formatPercent(split.bankPercent),
                })}
              </Text>
            </View>
          </View>
        ) : null}
        {expenses.isPending ? <ActivityIndicator className="mt-8" /> : null}
        {expenses.isError && !expenses.data ? (
          <ErrorState
            message={t("common.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => void expenses.refetch()}
          />
        ) : null}
        {expenses.data && expenseRows.length === 0 ? (
          <EmptyState message={t("billing.refundable.none")} />
        ) : null}
        {expenseRows.map((expense) => (
          <Card key={expense.id} className="mb-2">
            <View className="flex-row items-center justify-between">
              <Text
                className="flex-1 pr-2 text-base font-medium text-primary"
                numberOfLines={2}
              >
                {expense.invoice_number} · {expense.recipient_name}
              </Text>
              {expense.refundable_status ? (
                <Badge
                  label={t(
                    `billing.refundable.status.${expense.refundable_status}`,
                  )}
                  tone={STATUS_TONE[expense.refundable_status]}
                />
              ) : null}
            </View>
            <Text className="text-xs text-muted-foreground">
              {expense.project_name} · {formatDate(expense.issue_date)} ·{" "}
              {formatMoney(expense.total_amount)}
              {expense.refunded_by
                ? ` · ${t(`billing.refundable.refundedBy.${expense.refunded_by}`)}`
                : ""}
              {expense.funds_release_number
                ? ` · ${t("billing.refundable.fundsRelease", { number: expense.funds_release_number })}`
                : ""}
              {" · "}
              {expense.attachments.length > 0
                ? t("billing.refundable.attachments", {
                    count: expense.attachments.length,
                  })
                : t("billing.refundable.noAttachments")}
            </Text>
            {expense.attachments.map((attachment) => (
              <Pressable
                key={attachment.id}
                testID={`refundable-attachment-${attachment.id}`}
                accessibilityRole="button"
                accessibilityState={{
                  busy: opener.openingId === attachment.id,
                }}
                onPress={() => void openExpenseAttachment(attachment)}
                hitSlop={4}
                className="mt-1 flex-row items-center gap-2 active:opacity-70"
              >
                <Text
                  className="flex-shrink text-xs text-accent-ink underline"
                  numberOfLines={1}
                >
                  {attachment.filename}
                </Text>
                {opener.openingId === attachment.id ? (
                  <ActivityIndicator
                    testID={`refundable-attachment-opening-${attachment.id}`}
                    size="small"
                  />
                ) : null}
              </Pressable>
            ))}
            <View className="mt-2 flex-row items-end gap-3">
              <View className="flex-1">
                <Select<RefundableStatus>
                  testID={`refundable-status-${expense.id}`}
                  value={expense.refundable_status}
                  options={STATUSES.map((value) => ({
                    value,
                    label: t(`billing.refundable.status.${value}`),
                  }))}
                  onChange={(status) => changeStatus(expense, status)}
                />
              </View>
              <Button
                testID={`refundable-remove-${expense.id}`}
                label={t("billing.refundable.remove")}
                size="sm"
                variant="secondary"
                className="mb-4"
                onPress={() => setRemoving(expense)}
              />
            </View>
          </Card>
        ))}
        {expenses.hasNextPage ? (
          <Button
            testID="refundable-load-more"
            label={t("billing.refundable.loadMore")}
            variant="secondary"
            size="sm"
            loading={expenses.isFetchingNextPage}
            onPress={() => void expenses.fetchNextPage()}
          />
        ) : null}
      </ScrollView>

      <Sheet
        ref={addSheet}
        title={t("billing.refundable.dialog.title")}
        snapPoints={["85%"]}
      >
        <View className="p-4">
          <SearchInput
            testID="refundable-search"
            className="mb-3"
            placeholder={t("billing.refundable.dialog.search")}
            value={search}
            onChangeText={setSearch}
          />
          {candidates.isPending && addOpen ? <ActivityIndicator /> : null}
          {candidates.data && filteredCandidates.length === 0 ? (
            <EmptyState message={t("billing.refundable.dialog.none")} />
          ) : null}
          {filteredCandidates.map((expense) => (
            <Checkbox
              key={expense.id}
              testID={`candidate-${expense.id}`}
              label={`${expense.invoice_number} · ${expense.recipient_name} · ${formatMoney(expense.total_amount)} · ${expense.project_name}`}
              value={selected.has(expense.id)}
              onChange={(next) =>
                setSelected((prev) => {
                  const copy = new Set(prev);
                  if (next) copy.add(expense.id);
                  else copy.delete(expense.id);
                  return copy;
                })
              }
            />
          ))}
          {candidates.hasNextPage ? (
            <Button
              testID="refundable-candidates-more"
              label={t("billing.refundable.loadMore")}
              variant="ghost"
              size="sm"
              className="mb-2"
              loading={candidates.isFetchingNextPage}
              onPress={() => void candidates.fetchNextPage()}
            />
          ) : null}
          <Button
            testID="refundable-confirm"
            label={t("billing.refundable.dialog.confirm", {
              count: selected.size,
            })}
            disabled={selected.size === 0}
            loading={adding}
            onPress={() => void addSelected()}
          />
        </View>
      </Sheet>

      <Sheet
        ref={refundedBySheet}
        title={t("billing.refundable.refundedByTitle")}
        snapPoints={["40%"]}
      >
        <View className="gap-2 p-4">
          {REFUNDED_BY.map((by) => (
            <Button
              key={by}
              testID={`refunded-by-${by}`}
              label={t(`billing.refundable.refundedBy.${by}`)}
              variant={by === "company" ? "primary" : "secondary"}
              loading={setRefundable.isPending}
              onPress={() =>
                pendingRefunded &&
                setRefundable.mutate(
                  {
                    invoiceId: pendingRefunded.id,
                    status: "refunded",
                    refundedBy: by,
                  },
                  {
                    onSettled: () => {
                      setPendingRefunded(null);
                      refundedBySheet.current?.dismiss();
                    },
                  },
                )
              }
            />
          ))}
        </View>
      </Sheet>
      <ConfirmDialog
        visible={removing !== null}
        title={t("billing.refundable.removeConfirm", {
          number: removing?.invoice_number ?? "",
        })}
        confirmLabel={t("billing.refundable.remove")}
        cancelLabel={t("common.cancel")}
        destructive
        loading={setRefundable.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() =>
          removing &&
          setRefundable.mutate(
            { invoiceId: removing.id, status: null },
            { onSettled: () => setRemoving(null) },
          )
        }
      />
    </View>
  );
}
