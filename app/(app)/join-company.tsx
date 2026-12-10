import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "@/auth/auth-context";
import { SignOutConfirmDialog } from "@/components/auth/sign-out-confirm-dialog";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/typography";
import {
  useJoinCompanyByCode,
  useMyCompanies,
} from "@/features/companies/companies-api";
import { extractJoinCode, normalizeJoinCode } from "@/lib/companies/join-code";
import { LanguageChips } from "@/components/language-chips";
import { joinErrorKey } from "@/lib/companies/join-error-message";
import { apiErrorMessage } from "@/lib/query/api-error-message";
import { useTokens } from "@/theme/tokens";

/**
 * "Tham gia vào công ty": type the company's shared code to join it as a member.
 * Shown right after sign-up (no company yet) and from Settings › Join another company (?another=1).
 */
export default function JoinCompanyScreen() {
  const { t, i18n } = useTranslation();
  const tokens = useTokens();
  const router = useRouter();
  const { another } = useLocalSearchParams<{ another?: string }>();
  const { user, signOut } = useAuth();
  const companies = useMyCompanies();
  const join = useJoinCompanyByCode();
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);
  // S4-H-5: "Đăng xuất" asks first, with the account sheet's own dialog (Android Back cancels).
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const code = normalizeJoinCode(raw);
  const canJoin = code.length >= 4 && !join.isPending;
  const hasCompany = (companies.data?.length ?? 0) > 0;
  // Anything that pushed this screen — the onboarding hub included — leaves history to pop,
  // and stranding a user without a company there was the bug. Only a root presentation
  // (sign-up landing straight here) has nowhere to go back to.
  const canGoBack = another === "1" || hasCompany || router.canGoBack();

  function submit() {
    if (!canJoin) return;
    setError(null);
    join.mutate(
      { code },
      {
        onSuccess: () => {
          setRaw("");
          if (router.canGoBack() && canGoBack) router.back();
          else router.replace("/");
        },
        onError: (caught) => {
          // Offline (a TypeError), a 5xx or another status: the raw message is "Network
          // request failed", "HTTP 502 …" or English server text, never copy for this screen.
          const key = joinErrorKey(caught);
          setError(key ? t(key) : apiErrorMessage(caught, t, i18n.language));
        },
      },
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-paper">
      {/* Both platforms: the app is edge-to-edge, so on Android the keyboard drew over the
          Join button instead of the window shrinking. */}
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1 justify-center px-7 pb-10"
      >
        <View className="mb-7 h-11 w-11 items-center justify-center rounded-xl bg-ink">
          <Text className="font-serif text-2xl text-on-ink">F</Text>
        </View>
        <Text className="mb-1.5 font-serif text-[32px] tracking-[-0.32px] text-ink">
          {t("companies.join.title")}
        </Text>
        <Text className="mb-8 font-sans text-[14px] text-muted">
          {hasCompany
            ? t("companies.join.subtitleAnother")
            : t("companies.join.subtitle", {
                name: user?.email?.startsWith("phone-")
                  ? ""
                  : (user?.email ?? ""),
              })}
        </Text>

        <Eyebrow className="mb-1.5">{t("companies.join.codeLabel")}</Eyebrow>
        <View className="mb-1.5 h-12 flex-row items-center rounded-[10px] border border-line-2 bg-card px-3.5">
          <TextInput
            testID="join-code"
            className="flex-1 font-mono text-[20px] tracking-[3px] text-ink"
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            // Long enough for a pasted share message: the code is picked out of it below.
            maxLength={400}
            placeholder="K7Q2-M9XR"
            placeholderTextColor={tokens.muted2}
            // Not reformatted while typing: a controlled value that differs from the keystrokes
            // drops characters on Android. Dashes/spaces are stripped on submit.
            value={raw}
            onChangeText={(text) =>
              // A pasted share message ("Rejoignez … le code K7Q2-M9XR.") keeps only its code.
              setRaw(
                text.length > 9
                  ? (extractJoinCode(text) ?? text.toUpperCase().slice(0, 9))
                  : text.toUpperCase(),
              )
            }
            onSubmitEditing={submit}
            autoFocus
          />
        </View>
        <Text className="mb-6 font-sans text-[12px] text-muted">
          {t("companies.join.hint")}
        </Text>
        {error ? (
          <Text
            testID="join-error"
            className="mb-4 font-sans text-sm text-negative"
          >
            {error}
          </Text>
        ) : null}
        <Button
          testID="join-submit"
          label={t("companies.join.submit")}
          loading={join.isPending}
          disabled={!canJoin}
          onPress={submit}
        />
        <View className="mt-[18px] flex-row items-center justify-between">
          {canGoBack ? (
            <Pressable
              testID="join-back"
              accessibilityRole="button"
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/")
              }
              hitSlop={8}
            >
              <Text className="font-sans text-[13px] text-ink">
                {t("common.back")}
              </Text>
            </Pressable>
          ) : (
            <View />
          )}
          <Pressable
            testID="join-sign-out"
            accessibilityRole="button"
            onPress={() => setConfirmingSignOut(true)}
            hitSlop={8}
          >
            <Text className="font-sans text-[13px] text-negative">
              {t("home.signOut")}
            </Text>
          </Pressable>
        </View>
        {hasCompany ? null : <LanguageChips className="mt-6" />}
      </KeyboardAvoidingView>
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
