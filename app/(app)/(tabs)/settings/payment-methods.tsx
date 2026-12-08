import { Redirect } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { isPlatformOps } from "@/auth/permissions";
import { EmptyState, ErrorState } from "@/components/ui/primitives";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Select } from "@/components/ui/select";
import { useMyCompanies } from "@/features/companies/companies-api";
import { PaymentMethodsSection } from "@/features/companies/payment-methods-section";
import { useCompanyListsGate } from "@/features/labor/use-worker-mode";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";

/** Payment methods per attached company (primary by default); management needs superadmin or company admin. */
export default function PaymentMethodsScreen() {
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();
  const companies = useMyCompanies();
  const [companyId, setCompanyId] = useState<string | null>(null);
  const selected =
    (companies.data ?? []).find((c) => c.id === companyId) ??
    companies.data?.[0];
  const canManage = isPlatformOps(user) || selected?.role === "admin";
  const pullToRefresh = usePullToRefresh([refreshKeys.companies], {
    refetch: [refreshUser],
  });
  const gate = useCompanyListsGate();

  // A worker has no row for this list in Cài đặt (B8 = A, SM ruling D2); only the address
  // brings one here, and goes back to Cài đặt. Client only: the route still answers.
  if (gate.pending)
    return (
      <View className="flex-1 bg-paper">
        <ScreenHeader title={t("paymentMethods.title")} back />
        <ActivityIndicator className="mt-8" testID="pm-gate-pending" />
      </View>
    );
  if (gate.hidden) return <Redirect href="/settings" />;

  return (
    <View className="flex-1 bg-paper">
      <ScreenHeader title={t("paymentMethods.title")} back />
      <ScrollView
        refreshControl={pullToRefresh}
        contentContainerClassName="p-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        {companies.isPending ? <ActivityIndicator className="mt-8" /> : null}
        {companies.isError && !companies.data ? (
          <ErrorState
            message={t("paymentMethods.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => void companies.refetch()}
          />
        ) : null}
        {companies.data && companies.data.length === 0 ? (
          <EmptyState message={t("paymentMethods.noCompanies")} />
        ) : null}
        {(companies.data?.length ?? 0) > 1 ? (
          <Select
            testID="pm-company"
            label={t("paymentMethods.companyLabel")}
            value={selected?.id ?? null}
            options={(companies.data ?? []).map((c) => ({
              value: c.id,
              label: c.legal_name,
            }))}
            onChange={setCompanyId}
          />
        ) : null}
        {selected ? (
          <PaymentMethodsSection
            key={selected.id}
            companyId={selected.id}
            readOnly={!canManage}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}
