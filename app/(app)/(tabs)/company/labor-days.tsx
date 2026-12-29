import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { Card, EmptyState, ErrorState } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Select } from "@/components/ui/select";
import { useMyCompanies } from "@/features/companies/companies-api";
import {
  dayLabel,
  shiftMonth,
  useCompanyLaborDays,
} from "@/features/companies/company-labor-days-api";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";
import { useTokens } from "@/theme/tokens";

/**
 * Company overview, labor: for a month, each worker with the sites they worked on and the days
 * of each (company administrators only). Opened from the Menu.
 */
export default function CompanyLaborDaysScreen() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const companies = useMyCompanies();
  const adminCompanies = useMemo(
    () => (companies.data ?? []).filter((c) => c.role === "admin"),
    [companies.data],
  );
  const [companyId, setCompanyId] = useState<string | null>(null);
  const activeCompanyId = companyId ?? adminCompanies[0]?.id ?? null;
  const [month, setMonth] = useState<string | null>(null);
  const days = useCompanyLaborDays(activeCompanyId ?? undefined, month);
  const pullToRefresh = usePullToRefresh([refreshKeys.companies], {
    refetch: [() => days.refetch()],
  });
  const shown = days.data?.month ?? month;
  const title = t("companies.laborDays.title");

  if (companies.isPending)
    return (
      <View className="flex-1 bg-paper">
        <ScreenHeader title={title} back />
        <ActivityIndicator className="mt-8" />
      </View>
    );

  if (adminCompanies.length === 0)
    return (
      <View className="flex-1 bg-paper">
        <ScreenHeader title={title} back />
        <EmptyState message={t("settings.users.permissionDenied")} />
      </View>
    );

  return (
    <View className="flex-1 bg-paper" testID="company-labor-days">
      <ScreenHeader title={title} back />
      <ScrollView
        refreshControl={pullToRefresh}
        contentContainerClassName="p-4 pb-12"
      >
        {adminCompanies.length > 1 ? (
          <Select
            testID="labor-days-company-picker"
            label={t("companies.members.companyLabel")}
            value={activeCompanyId}
            options={adminCompanies.map((c) => ({
              value: c.id,
              label: c.legal_name,
            }))}
            onChange={(id) => {
              setCompanyId(id);
              setMonth(null);
            }}
          />
        ) : null}

        <Text className="mb-3 font-sans text-[12px] text-muted">
          {t("companies.laborDays.sub")}
        </Text>

        <View className="mb-3 flex-row items-center justify-between">
          <Pressable
            testID="labor-days-prev"
            accessibilityRole="button"
            accessibilityLabel={t("companies.laborDays.prev")}
            disabled={!shown}
            onPress={() => shown && setMonth(shiftMonth(shown, -1))}
            className="h-11 w-11 items-center justify-center"
          >
            <Icon name="chevron-left" size={20} color={tokens.ink} />
          </Pressable>
          <Text
            testID="labor-days-month"
            className="font-sans-semibold text-[15px] text-ink"
          >
            {shown ? `${shown.slice(5, 7)}/${shown.slice(0, 4)}` : ""}
          </Text>
          <Pressable
            testID="labor-days-next"
            accessibilityRole="button"
            accessibilityLabel={t("companies.laborDays.next")}
            disabled={!shown}
            onPress={() => shown && setMonth(shiftMonth(shown, 1))}
            className="h-11 w-11 items-center justify-center"
          >
            <Icon name="chevron-right" size={20} color={tokens.ink} />
          </Pressable>
        </View>

        {days.isPending ? <ActivityIndicator className="my-4" /> : null}
        {days.isError && !days.data ? (
          <ErrorState
            message={t("companies.laborDays.loadError")}
            retryLabel={t("common.retry")}
            onRetry={() => void days.refetch()}
          />
        ) : null}
        {days.data && days.data.people.length === 0 ? (
          <EmptyState
            message={t("companies.laborDays.empty", {
              month: `${days.data.month.slice(5, 7)}/${days.data.month.slice(0, 4)}`,
            })}
          />
        ) : null}
        {(days.data?.people ?? []).map((person) => (
          <Card
            key={person.key}
            className="mb-3"
            testID={`labor-days-person-${person.key}`}
          >
            <View className="flex-row items-baseline justify-between">
              <Text className="flex-1 font-sans-semibold text-[15px] text-ink">
                {person.name}
              </Text>
              <Text className="font-sans text-[12px] text-muted">
                {t("companies.laborDays.days", { count: person.day_count })}
              </Text>
            </View>
            {person.sites.map((site) => (
              <View
                key={site.site_id}
                className="mt-2 border-t border-line pt-2"
              >
                <View className="flex-row items-baseline justify-between">
                  <Text className="flex-1 font-sans-medium text-[13px] text-ink">
                    {site.site_name}
                  </Text>
                  <Text className="font-sans text-[12px] text-muted">
                    {t("companies.laborDays.days", { count: site.day_count })}
                  </Text>
                </View>
                <Text className="mt-1 font-sans text-[14px] leading-5 text-ink">
                  {site.days.map(dayLabel).join(", ")}
                </Text>
              </View>
            ))}
          </Card>
        ))}
        {days.data && days.data.people.length > 0 ? (
          <Text className="mt-1 font-sans text-[12px] text-muted">
            {t("companies.laborDays.legend")}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}
