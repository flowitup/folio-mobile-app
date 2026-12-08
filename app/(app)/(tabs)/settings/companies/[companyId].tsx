import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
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
  EmptyState,
  ErrorState,
} from "@/components/ui/primitives";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Select } from "@/components/ui/select";
import {
  useBootAttachedUser,
  useCompany,
  useDeleteCompany,
  useSetMemberRole,
  useRevokeJoinCode,
  useSetJoinCode,
  useUpdateCompany,
} from "@/features/companies/companies-api";
import type { CompanyRole } from "@/features/companies/companies-api";
import { useAttachedUsers } from "@/features/companies/company-members-api";
import type { AttachedUser } from "@/features/companies/company-members-api";
import { CompanyFormSheet } from "@/features/companies/company-form-sheet";
import { PaymentMethodsSection } from "@/features/companies/payment-methods-section";
import { formatJoinCode } from "@/lib/companies/join-code";
import {
  memberDisplayName,
  memberSecondaryLabel,
} from "@/lib/companies/member-display";
import { formatDate } from "@/lib/format/date";
import { joinCodeShareMessage } from "@/lib/companies/join-code-share";
import { refreshKeys, usePullToRefresh } from "@/lib/query/use-pull-to-refresh";
import { backOr } from "@/lib/navigation/back-or";

type Tab = "edit" | "code" | "users" | "payments" | "delete";
const TABS: Tab[] = ["edit", "code", "users", "payments", "delete"];
const ROLE_OPTIONS: CompanyRole[] = ["admin", "manager", "member"];

/** Company manage page: edit, company code, attached users, payment methods, delete (platform ops). */
export default function CompanyManageScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  // `DELETE /companies/<id>` is platform-ops only: a company admin's confirm always ends in a 403.
  const canDelete = isPlatformOps(user);
  const tabs = canDelete ? TABS : TABS.filter((value) => value !== "delete");
  const { companyId } = useLocalSearchParams<{ companyId: string }>();
  const company = useCompany(companyId);
  const users = useAttachedUsers(companyId);
  const pullToRefresh = usePullToRefresh(
    [refreshKeys.companies, refreshKeys.laborRoles],
    {
      refetch: [refreshUser],
    },
  );
  const update = useUpdateCompany();
  const setJoinCode = useSetJoinCode();
  const revokeJoinCode = useRevokeJoinCode();
  const remove = useDeleteCompany();
  const setRole = useSetMemberRole();
  const boot = useBootAttachedUser();
  const [tab, setTab] = useState<Tab>("edit");
  const editSheet = useRef<BottomSheetModal>(null);
  const [confirm, setConfirm] = useState<{
    title: string;
    run: () => void;
  } | null>(null);
  const [booting, setBooting] = useState<AttachedUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (company.isPending)
    return (
      <View className="flex-1 bg-paper">
        <ScreenHeader title="…" back />
        <ActivityIndicator className="mt-8" />
      </View>
    );
  if (!company.data)
    return (
      <View className="flex-1 bg-paper">
        <ScreenHeader title={t("companies.admin.manage.title")} back />
        <ErrorState
          message={t("common.loadError")}
          retryLabel={t("common.retry")}
          onRetry={() => void company.refetch()}
        />
      </View>
    );
  const data = company.data;

  return (
    <View className="flex-1 bg-paper">
      <ScreenHeader title={data.legal_name} back />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="max-h-11 border-b border-border"
      >
        {tabs.map((value) => (
          <Pressable
            key={value}
            testID={`company-tab-${value}`}
            onPress={() => setTab(value)}
            className={`justify-center border-b-2 px-3 ${tab === value ? "border-primary" : "border-transparent"}`}
          >
            <Text
              className={
                tab === value
                  ? "font-semibold text-primary"
                  : "text-muted-foreground"
              }
            >
              {value === "code"
                ? t("companies.admin.manage.joinCode.title")
                : t(`companies.admin.manage.tabs.${value}`)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView
        refreshControl={pullToRefresh}
        contentContainerClassName="p-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        {tab === "edit" ? (
          <Card>
            <Text className="text-base font-semibold text-primary">
              {data.legal_name}
            </Text>
            <Text className="text-sm text-primary">{data.address}</Text>
            <Text className="mt-1 text-xs text-muted-foreground">
              {t("companies.form.fields.siret.label")}: {data.siret ?? "—"} ·{" "}
              {t("companies.form.fields.tvaNumber.label")}:{" "}
              {data.tva_number ?? "—"}
            </Text>
            <Text className="text-xs text-muted-foreground">
              {t("companies.form.fields.iban.label")}: {data.iban ?? "—"} ·{" "}
              {t("companies.form.fields.bic.label")}: {data.bic ?? "—"}
            </Text>
            <Text className="text-xs text-muted-foreground">
              {t("companies.form.fields.prefixOverride.label")}:{" "}
              {data.prefix_override ?? "—"} ·{" "}
              {t("companies.form.fields.defaultPaymentTerms.label")}:{" "}
              {data.default_payment_terms ?? "—"}
            </Text>
            <Button
              testID="company-edit"
              label={t("common.edit")}
              className="mt-3"
              onPress={() => editSheet.current?.present()}
            />
          </Card>
        ) : null}

        {tab === "code" ? (
          <Card>
            <Text className="font-sans-semibold text-[14px] text-ink">
              {t("companies.admin.manage.joinCode.title")}
            </Text>
            <Text className="mb-3 mt-1 text-xs text-muted-foreground">
              {t("companies.admin.manage.joinCode.description")}
            </Text>
            {data?.join_code ? (
              <Pressable
                testID="join-code-share"
                accessibilityRole="button"
                onPress={() =>
                  void Share.share({
                    message: joinCodeShareMessage(
                      t,
                      data.legal_name,
                      data.join_code ?? "",
                    ),
                  })
                }
                className="mb-3 items-center rounded-[10px] border border-line-2 bg-paper-2 py-3 active:opacity-70"
              >
                <Text
                  testID="join-code-value"
                  className="font-mono-bold text-[26px] tracking-[4px] text-ink"
                >
                  {formatJoinCode(data.join_code)}
                </Text>
                <Text className="mt-1 font-sans text-[11px] text-muted">
                  {t("companies.admin.manage.joinCode.tapToShare")}
                </Text>
              </Pressable>
            ) : (
              <Text className="mb-3 font-sans text-[13px] text-muted">
                {t("companies.admin.manage.joinCode.none")}
              </Text>
            )}
            <View className="flex-row flex-wrap gap-2">
              <Button
                testID="join-code-create"
                label={
                  data?.join_code
                    ? t("companies.admin.manage.joinCode.renew")
                    : t("companies.admin.manage.joinCode.create")
                }
                size="sm"
                loading={setJoinCode.isPending}
                onPress={() =>
                  data?.join_code
                    ? setConfirm({
                        title: t(
                          "companies.admin.manage.joinCode.renewConfirm",
                        ),
                        run: () =>
                          companyId && setJoinCode.mutate({ companyId }),
                      })
                    : companyId && setJoinCode.mutate({ companyId })
                }
              />
              {data?.join_code ? (
                <Button
                  testID="join-code-revoke"
                  label={t("companies.admin.manage.joinCode.revoke")}
                  size="sm"
                  variant="danger"
                  loading={revokeJoinCode.isPending}
                  onPress={() =>
                    setConfirm({
                      title: t("companies.admin.manage.joinCode.revokeConfirm"),
                      run: () =>
                        companyId && revokeJoinCode.mutate({ companyId }),
                    })
                  }
                />
              ) : null}
            </View>
          </Card>
        ) : null}

        {tab === "users" ? (
          <View>
            {users.isPending ? <ActivityIndicator /> : null}
            {users.data && users.data.length === 0 ? (
              <EmptyState
                message={t("companies.admin.manage.attached.empty")}
              />
            ) : null}
            {(users.data ?? []).map((member) => (
              <Card key={member.user_id} className="mb-2">
                <View className="flex-row items-center justify-between">
                  <Text
                    className="flex-1 pr-2 text-base text-primary"
                    numberOfLines={1}
                  >
                    {memberDisplayName(member, t)}
                  </Text>
                  <Badge
                    label={t(`companies.x.${member.role}`)}
                    tone={member.role === "admin" ? "success" : "neutral"}
                  />
                </View>
                <Text className="text-xs text-muted-foreground">
                  {memberSecondaryLabel(member)
                    ? `${memberSecondaryLabel(member)} · `
                    : ""}
                  {t("companies.admin.manage.attached.attachedAt")}{" "}
                  {formatDate(member.attached_at)}
                  {member.is_primary
                    ? ` · ${t("companies.admin.manage.attached.primaryBadge")}`
                    : ""}
                </Text>
                {/* Never on the caller's own row: demoting or booting yourself here is a
                    dead end the backend refuses anyway (same rule as `MemberRow`). */}
                {member.user_id === user?.id ? null : (
                  <View className="mt-2 flex-row items-center gap-2">
                    <View className="flex-1">
                      <Select<CompanyRole>
                        testID={`member-role-${member.user_id}`}
                        value={member.role}
                        options={ROLE_OPTIONS.map((role) => ({
                          value: role,
                          label: t(`companies.x.${role}`),
                        }))}
                        onChange={(role) =>
                          companyId &&
                          role !== member.role &&
                          setRole.mutate({
                            companyId,
                            userId: member.user_id,
                            role,
                          })
                        }
                      />
                    </View>
                    <Button
                      testID={`member-boot-${member.user_id}`}
                      label={t("companies.admin.manage.attached.boot")}
                      size="sm"
                      variant="danger"
                      onPress={() => setBooting(member)}
                    />
                  </View>
                )}
              </Card>
            ))}
          </View>
        ) : null}

        {tab === "payments" && companyId ? (
          <PaymentMethodsSection companyId={companyId} />
        ) : null}

        {tab === "delete" && canDelete ? (
          <Card>
            <Text className="text-base font-semibold text-danger">
              {t("companies.admin.manage.delete.title")}
            </Text>
            <Text className="my-2 text-sm text-primary">
              {t("companies.admin.manage.delete.body")}
            </Text>
            <Button
              testID="company-delete"
              label={t("companies.admin.manage.delete.confirm")}
              variant="danger"
              onPress={() => setDeleting(true)}
            />
          </Card>
        ) : null}
      </ScrollView>

      <CompanyFormSheet
        key={data.updated_at}
        ref={editSheet}
        initial={data}
        submitting={update.isPending}
        onSubmit={(payload) =>
          update.mutate(
            { id: data.id, ...payload },
            { onSuccess: () => editSheet.current?.dismiss() },
          )
        }
      />

      <ConfirmDialog
        visible={confirm !== null}
        title={confirm?.title ?? ""}
        confirmLabel={t("common.confirm")}
        cancelLabel={t("common.cancel")}
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          confirm?.run();
          setConfirm(null);
        }}
      />
      <ConfirmDialog
        visible={booting !== null}
        title={t("companies.admin.manage.attached.bootConfirm", {
          name: booting ? memberDisplayName(booting, t) : "",
        })}
        confirmLabel={t("companies.admin.manage.attached.boot")}
        cancelLabel={t("common.cancel")}
        destructive
        loading={boot.isPending}
        onCancel={() => setBooting(null)}
        onConfirm={() =>
          booting &&
          companyId &&
          boot.mutate(
            { companyId, userId: booting.user_id },
            { onSettled: () => setBooting(null) },
          )
        }
      />
      <ConfirmDialog
        visible={deleting && canDelete}
        title={t("companies.x.deleteConfirm", { name: data.legal_name })}
        confirmLabel={t("companies.admin.manage.delete.confirm")}
        cancelLabel={t("common.cancel")}
        destructive
        loading={remove.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() =>
          remove.mutate(
            { id: data.id },
            {
              onSuccess: () => {
                setDeleting(false);
                backOr(router, "/settings/companies");
              },
              onError: () => setDeleting(false),
            },
          )
        }
      />
    </View>
  );
}
