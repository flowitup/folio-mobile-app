import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "@/auth/auth-context";
import { DeleteAccountAction } from "@/components/account/delete-account-action";
import { SignOutConfirmDialog } from "@/components/auth/sign-out-confirm-dialog";
import { LanguageChips } from "@/components/language-chips";
import { LegalLinks } from "@/components/legal-links";
import { Button } from "@/components/ui/button";
import { useMyCompanies } from "@/features/companies/companies-api";
import { useProjects } from "@/features/projects/projects-api";
import { useTokens } from "@/theme/tokens";

/**
 * Onboarding · waiting: a member or manager of a company, admin of none, assigned to no project yet (D1
 * onboarding leaves this gap between "admin added me" and "admin assigned me"). Pull to refresh
 * — the app also re-checks on every foreground: `AuthProvider`'s `AppState` listener refreshes
 * the access token, re-fetches `/auth/me`, and flips TanStack Query's `focusManager`, which
 * refetches `useMyCompanies`/`useProjects` here automatically (no manual call needed).
 */
export default function OnboardingWaitingScreen() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const router = useRouter();
  const { signOut } = useAuth();
  // S4-H-5: "Đăng xuất" asks first, with the account sheet's own dialog (Android Back cancels).
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const companies = useMyCompanies();
  const projects = useProjects();
  // Every company the worker is attached to, primary first: the wait may be in any of them.
  const attached = [...(companies.data ?? [])].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary),
  );
  const refreshing = companies.isFetching || projects.isFetching;

  return (
    <SafeAreaView className="flex-1 bg-paper">
      <ScrollView
        contentContainerClassName="flex-1 justify-center px-7 pb-10"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void companies.refetch();
              void projects.refetch();
            }}
            tintColor={tokens.ink}
          />
        }
      >
        <View className="mb-7 h-11 w-11 items-center justify-center rounded-xl bg-ink">
          <Text className="font-serif text-2xl text-on-ink">F</Text>
        </View>
        <Text className="mb-1.5 font-serif text-[28px] tracking-[-0.28px] text-ink">
          {t("onboarding.waiting.title")}
        </Text>
        <Text
          testID="onboarding-waiting-company"
          className="mb-2 font-sans-medium text-[15px] text-ink"
        >
          {attached.length > 0
            ? attached.map((c) => c.legal_name).join(" · ")
            : "…"}
        </Text>
        <Text className="mb-8 font-sans text-[14px] text-muted">
          {t("onboarding.waiting.subtitle")}
        </Text>

        {/* Wrong code, wrong company: join the right one from here. */}
        <Button
          testID="onboarding-waiting-join"
          label={t("settings.joinCompany")}
          variant="secondary"
          onPress={() => router.push("/join-company?another=1")}
          className="mb-6"
        />

        <Pressable
          testID="onboarding-waiting-sign-out"
          accessibilityRole="button"
          onPress={() => setConfirmingSignOut(true)}
          hitSlop={8}
          className="self-start"
        >
          <Text className="font-sans text-[13px] text-negative">
            {t("home.signOut")}
          </Text>
        </Pressable>

        <DeleteAccountAction
          testID="onboarding-waiting-delete-account"
          className="mt-3 self-start"
          textClassName="font-sans text-[13px] text-muted"
        />

        <LanguageChips className="mt-8" />
        <LegalLinks className="mt-3" />
      </ScrollView>
      {/* Mounted only while asked, as on the account sheet and in Cài đặt. */}
      {confirmingSignOut ? (
        <SignOutConfirmDialog
          onCancel={() => setConfirmingSignOut(false)}
          onConfirm={() => {
            setConfirmingSignOut(false);
            void signOut();
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}
