import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, Text, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Icon } from "@/components/ui/icon";
import { OfflineNote } from "@/components/ui/offline-note";
import { ErrorState } from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { showToast } from "@/components/ui/toast";
import { defaultWageMethodId } from "@/features/companies/payment-methods-api";
import { usePaymentMethods } from "@/features/invoices/invoices-api";
import { useClosedMonths } from "@/features/labor/month-closure";
import {
  PayMonthConflict,
  amountOfCents,
  centsOf,
  newIdempotencyKey,
  owedKeys,
  payMonthWroteNothing,
  postPayMonth,
  sortOwed,
  useMonthOwed,
} from "@/features/labor/owed-api";
import type {
  OwedWorker,
  PayMonthBody,
  PayMonthResult,
} from "@/features/labor/owed-api";
import { projectCan, useProject } from "@/features/projects/projects-api";
import { formatMonth, formatMonthName, toIsoDate } from "@/lib/format/date";
import { formatMoney } from "@/lib/format/money";
import { ApiError } from "@/lib/query/api-error";
import { apiErrorMessage } from "@/lib/query/api-error-message";
import { useApiMutation } from "@/lib/query/use-api-mutation";
import { useTokens } from "@/theme/tokens";

// Design spec §1.3 / §2.5: amounts in Inter 600 with tabular figures, never mono.
const AMOUNT_STYLE = {
  fontFamily: "Inter_600SemiBold",
  fontSize: 16,
  lineHeight: 22,
  fontVariant: ["tabular-nums" as const],
};
// One shape set (design spec §1.4, §6.2): a round tick 26 inside a row of at least 56.
const TICK = 26;
const ROW_MIN_HEIGHT = 56;

/** The words of one month in every text of the sheet ("11", "2026", "novembre", …). */
function monthWords(month: string) {
  return {
    month: String(Number(month.slice(5, 7))),
    year: month.slice(0, 4),
    monthName: formatMonthName(month),
    monthYear: formatMonth(month),
  };
}

/** Workers still owed that month, with a readable amount: anything else is never listed. */
function owedLines(workers: OwedWorker[] | undefined): OwedWorker[] {
  return sortOwed((workers ?? []).filter((w) => (centsOf(w.owed) ?? 0) > 0));
}

/** One worker of the sheet: tick | name | amount on one line (exported for the native style test). */
export function TickRow({
  worker,
  ticked,
  first,
  onToggle,
}: {
  worker: OwedWorker;
  ticked: boolean;
  first: boolean;
  onToggle: () => void;
}) {
  const tokens = useTokens();
  const amount = formatMoney(worker.owed);
  return (
    <Pressable
      testID={`pay-month-row-${worker.worker_id}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked }}
      accessibilityLabel={`${worker.name}, ${amount}`}
      onPress={onToggle}
      android_ripple={{ color: tokens.line }}
      // Pressed: the ripple on Android, 70 % on iOS. A plain style, never a function: css-interop
      // drops a style function on the phone (native-rootcause.md, cause 1: the row had become a
      // column, tick over name over amount).
      className={Platform.OS !== "android" ? "active:opacity-70" : undefined}
      style={{
        minHeight: ROW_MIN_HEIGHT,
        paddingVertical: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: tokens.line,
      }}
    >
      <View
        style={{
          width: TICK,
          height: TICK,
          borderRadius: TICK / 2,
          borderWidth: 1.5,
          borderColor: ticked ? tokens.ink : tokens.lineStrong,
          backgroundColor: ticked ? tokens.ink : tokens.card,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {ticked ? <Icon name="check" size={16} color={tokens.onInk} /> : null}
      </View>
      <Text
        numberOfLines={2}
        style={{
          flex: 1,
          fontFamily: "Inter_500Medium",
          fontSize: 16,
          lineHeight: 21,
          color: ticked ? tokens.ink : tokens.muted,
        }}
      >
        {worker.name}
      </Text>
      {/* Read-only: to pay another amount, pay that worker alone first (po.md §2.1). */}
      <Text
        numberOfLines={1}
        style={{ ...AMOUNT_STYLE, color: ticked ? tokens.ink : tokens.muted }}
      >
        {amount}
      </Text>
    </Pressable>
  );
}

/**
 * "Trả cả tháng" (C2, po.md §2.1, owner card 2 = A): one confirmation pays every worker still
 * owed for the month viewed, one labor row per worker, on S3-BE-2
 * (`POST /projects/<id>/labor-payments/bulk`, contract in `tl-be2-decision.md` §4).
 *
 * The entry is a button named with the month ("Trả cả tháng 11"), shown only to who may record
 * a payment today (`project:manage_invoices`), disabled with "Tháng 11 đã trả đủ." when nobody
 * is owed. The sheet reads that month's owed list fresh on each opening, ticks everyone, and
 * lets the user untick; amounts are the server's strings, never edited, and the total on the
 * button is added in whole cents. The company's wage default opens selected (po.md §2.2), the
 * date opens on today, one for every row. One idempotency key per opening, the same one on a
 * retry, so a timeout never writes a second set. A 409 `stale_preview` redraws the list from
 * the answer and says "Số liệu vừa thay đổi. Hãy xem lại."; `nothing_to_pay` closes with
 * "Tháng 11 đã trả đủ."; any other failure keeps the sheet open with "Thử lại". A closed month
 * asks "Tháng X đã chốt. Vẫn lưu?" first, as a single payment does where that guard is
 * provided (Nhân công).
 */
export function PayMonth({
  projectId,
  month,
}: {
  projectId: string;
  /** "YYYY-MM", the month the screen shows. */
  month: string;
}) {
  const { t, i18n } = useTranslation();
  const tokens = useTokens();
  const { user } = useAuth();
  const project = useProject(projectId);
  const canPay = projectCan(
    project.data,
    "project:manage_invoices",
    user?.permissions,
  );
  const queryClient = useQueryClient();
  const { confirmWrite } = useClosedMonths();
  const methods = usePaymentMethods(project.data?.company_id);
  const words = monthWords(month);

  // The entry button's own read: is anybody owed that month?
  const entry = useMonthOwed(projectId, month, "entry", canPay);
  const entryLines = owedLines(entry.data?.workers);

  // One opening = one key: the fresh read of the list and the payment's idempotency key.
  const sheet = useRef<BottomSheetModal>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const preview = useMonthOwed(
    projectId,
    month,
    `opening:${opening ?? "none"}`,
    opening !== null,
  );
  const [fresh, setFresh] = useState<OwedWorker[] | null>(null);
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [methodTouched, setMethodTouched] = useState(false);
  const [methodId, setMethodId] = useState<string | null>(null);
  const [date, setDate] = useState(() => toIsoDate(new Date()));
  const [notice, setNotice] = useState<null | "stale" | "offline" | "failed">(
    null,
  );
  const [failDetail, setFailDetail] = useState<string | null>(null);
  const [failSure, setFailSure] = useState(true);
  // The body last sent: "Thử lại" after a timeout or a failure sends exactly it again.
  const lastSent = useRef<PayMonthBody | null>(null);
  // Set by a send with no answer or a refusal that is not a 409: the set may have been written.
  // Cleared by a 201, a 200 or `nothing_to_pay`, which refresh the month themselves. Closing the
  // sheet while it is set reads the month again (TL must-fix 1, 15:54Z).
  const unsure = useRef(false);

  const method = methodTouched ? methodId : defaultWageMethodId(methods.data);
  const lines = useMemo(
    () => owedLines(fresh ?? preview.data?.workers),
    [fresh, preview.data],
  );
  const ticked = lines.filter((w) => !unticked.has(w.worker_id));
  const totalCents = ticked.reduce((sum, w) => sum + (centsOf(w.owed) ?? 0), 0);
  const total = formatMoney(amountOfCents(totalCents));

  function close() {
    sheet.current?.dismiss();
    setOpening(null);
  }

  const pay = useApiMutation<PayMonthBody, PayMonthResult>({
    mutationFn: (body) => postPayMonth(projectId, body),
    // The month's payments, the owed list, the home tile and the Chi phí list: all under
    // ["projects", id]; every other query is refreshed by useApiMutation as well.
    invalidates: [owedKeys.list(projectId), ["projects", projectId]],
    networkMode: "always",
    onSuccess: (data) => {
      unsure.current = false;
      close();
      showToast(
        typeof data.count === "number" && typeof data.total === "string"
          ? t("payMonth.doneToast", {
              ...words,
              count: data.count,
              amount: formatMoney(data.total),
            })
          : t("common.saved"),
        "success",
      );
    },
    onError: (error) => {
      if (error instanceof PayMonthConflict) {
        lastSent.current = null;
        if (error.conflict === "nothing_to_pay") {
          unsure.current = false;
          close();
          void queryClient.invalidateQueries({
            queryKey: owedKeys.list(projectId),
          });
          showToast(t("payMonth.nothingOwed", words), "info");
        } else if (error.conflict === "stale_preview" && error.workers) {
          // Nothing was written: show the server's fresh list and ask again (same key).
          setFresh(error.workers);
          setNotice("stale");
        } else {
          // The key was used for another set: read the month again under a new key.
          setFresh(null);
          setOpening(newIdempotencyKey());
          setNotice("stale");
        }
        return true;
      }
      if (error instanceof ApiError) {
        // "Không khoản nào được ghi." only when the answer is surely Folio's (PO Q10).
        const sure = payMonthWroteNothing(error);
        unsure.current = true;
        setFailSure(sure);
        setFailDetail(
          sure && error.status < 500
            ? apiErrorMessage(error, t, i18n.language)
            : null,
        );
        setNotice("failed");
        return true;
      }
      // No answer (offline, timeout): nothing known to be written; retry sends the same key.
      unsure.current = true;
      setNotice("offline");
      return true;
    },
  });

  function open() {
    setOpening(newIdempotencyKey());
    setFresh(null);
    setUnticked(new Set());
    setMethodTouched(false);
    setMethodId(null);
    setDate(toIsoDate(new Date()));
    setNotice(null);
    setFailDetail(null);
    lastSent.current = null;
    unsure.current = false;
    sheet.current?.present();
  }

  function send(body: PayMonthBody) {
    if (pay.isPending) return;
    lastSent.current = body;
    setNotice(null);
    pay.mutate(body);
  }

  async function submit() {
    if (pay.isPending || !opening || ticked.length === 0) return;
    // A closed month still pays, after "Tháng X đã chốt. Vẫn lưu?" (as a single payment).
    if (!(await confirmWrite([month]))) return;
    send({
      service_month: `${month}-01`,
      issue_date: date,
      payment_method_id: method,
      idempotency_key: opening,
      expected: ticked.map((w) => ({
        worker_id: w.worker_id,
        // The preview's string, untouched: compared on the cent by the server.
        amount: w.owed,
        // What the single pay sheets write today, character for character.
        description: t("labor.payments.itemDescription", {
          month: formatMonth(month),
        }),
      })),
    });
  }

  function toggle(workerId: string) {
    setUnticked((current) => {
      const next = new Set(current);
      if (next.has(workerId)) next.delete(workerId);
      else next.add(workerId);
      return next;
    });
  }

  if (!canPay) return null;

  const nobodyOwed = entry.data !== undefined && entryLines.length === 0;
  const loading = opening !== null && fresh === null && preview.isPending;
  const loadFailed = fresh === null && preview.isError && !preview.data;

  return (
    <View testID="pay-month">
      <Button
        testID="pay-month-open"
        label={t("payMonth.button", words)}
        variant="secondary"
        disabled={entry.data === undefined || nobodyOwed}
        onPress={open}
      />
      {nobodyOwed ? (
        <Text
          testID="pay-month-nothing"
          style={{
            marginTop: 6,
            fontFamily: "Inter_400Regular",
            fontSize: 13,
            lineHeight: 18,
            color: tokens.muted,
          }}
        >
          {t("payMonth.nothingOwed", words)}
        </Text>
      ) : null}

      <Sheet
        ref={sheet}
        title={t("payMonth.title", {
          ...words,
          site: project.data?.name ?? "",
        })}
        snapPoints={["90%"]}
        // While the payment is sent the sheet stays: its answer, or "Chưa trả được…", is shown here.
        locked={pay.isPending}
        onDismiss={() => {
          setOpening(null);
          if (!unsure.current) return;
          unsure.current = false;
          void queryClient.invalidateQueries({
            queryKey: owedKeys.list(projectId),
          });
          void queryClient.invalidateQueries({
            queryKey: ["projects", projectId],
          });
        }}
      >
        <View className="p-4" testID="pay-month-sheet">
          {notice === "stale" ? (
            <OfflineNote
              testID="pay-month-stale"
              message={t("payMonth.stale")}
            />
          ) : null}
          {loadFailed ? (
            <ErrorState
              message={t("owedWorkers.loadError")}
              retryLabel={t("common.retry")}
              onRetry={() => void preview.refetch()}
            />
          ) : loading ? (
            <View testID="pay-month-loading">
              {[0, 1, 2].map((i) => (
                <View
                  key={i}
                  style={{
                    minHeight: ROW_MIN_HEIGHT,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <Skeleton width={TICK} height={TICK} radius={TICK / 2} />
                  <Skeleton width={150} height={16} />
                  <View style={{ flex: 1 }} />
                  <Skeleton width={80} height={16} />
                </View>
              ))}
            </View>
          ) : (
            <View testID="pay-month-list">
              {lines.map((w, index) => (
                <TickRow
                  key={w.worker_id}
                  worker={w}
                  ticked={!unticked.has(w.worker_id)}
                  first={index === 0}
                  onToggle={() => toggle(w.worker_id)}
                />
              ))}
              <Text
                testID="pay-month-total"
                accessibilityLiveRegion="polite"
                style={{
                  marginTop: 8,
                  paddingTop: 12,
                  borderTopWidth: 1,
                  borderTopColor: tokens.lineStrong,
                  fontFamily: "Inter_600SemiBold",
                  fontSize: 16,
                  lineHeight: 22,
                  color: tokens.ink,
                  fontVariant: ["tabular-nums"],
                  textAlign: "right",
                }}
              >
                {t("payMonth.totalLine", {
                  count: ticked.length,
                  amount: total,
                })}
              </Text>
            </View>
          )}

          <View style={{ marginTop: 16 }}>
            <Select
              testID="pay-month-method"
              label={t("salaries.paymentMethod")}
              value={method ?? "__none__"}
              options={[
                { value: "__none__", label: t("salaries.noPaymentMethod") },
                ...(methods.data ?? [])
                  .filter((m) => m.is_active)
                  .map((m) => ({ value: m.id, label: m.label })),
              ]}
              onChange={(v) => {
                setMethodTouched(true);
                setMethodId(v === "__none__" ? null : v);
              }}
            />
            <DatePicker
              testID="pay-month-date"
              label={t("payMonth.date")}
              value={date}
              onChange={(iso) => {
                if (iso) setDate(iso);
              }}
            />
          </View>

          {notice === "offline" ? (
            <OfflineNote
              testID="pay-month-offline"
              onRetry={() => lastSent.current && send(lastSent.current)}
            />
          ) : null}
          {notice === "failed" ? (
            <OfflineNote
              testID="pay-month-failed"
              message={[
                t(failSure ? "payMonth.failed" : "payMonth.failedUnsure"),
                failDetail,
              ]
                .filter(Boolean)
                .join(" ")}
              onRetry={() => lastSent.current && send(lastSent.current)}
            />
          ) : null}

          <View style={{ flexDirection: "row", gap: 12, marginTop: 4 }}>
            <Button
              testID="pay-month-cancel"
              label={t("common.cancel")}
              variant="secondary"
              disabled={pay.isPending}
              onPress={close}
              style={{ flexGrow: 0 }}
            />
            <Button
              testID="pay-month-submit"
              label={t("payMonth.submit", {
                count: ticked.length,
                amount: total,
              })}
              loading={pay.isPending}
              disabled={loading || loadFailed || ticked.length === 0}
              onPress={() => void submit()}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
