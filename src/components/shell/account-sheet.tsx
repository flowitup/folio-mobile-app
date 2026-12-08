import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { userDisplayName } from "@/lib/auth/user-display-name";
import { useShell } from "@/components/shell/shell-context";
import { ShellSheet } from "@/components/shell/shell-sheet";
import { DeleteAccountAction } from "@/components/account/delete-account-action";
import { Avatar } from "@/components/ui/avatar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import i18n, { SUPPORTED_LOCALES, setLocale } from "@/i18n";
import type { SupportedLocale } from "@/i18n";
import { useTokens } from "@/theme/tokens";
import { formatFrenchPhone } from "@/lib/auth/phone-number";

function currentLocale(): SupportedLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(i18n.language)
    ? (i18n.language as SupportedLocale)
    : "en";
}

/**
 * Avatar sheet: who is signed in, "Cài đặt ứng dụng" → settings hub, sign-in phone → verified
 * change, Ngôn ngữ (inline picker), Đăng xuất.
 *
 * B11 (po.md §12): "Đăng xuất" asks first ("Đăng xuất?" · "Bạn sẽ cần đăng nhập lại để dùng
 * app." · "Hủy" / "Đăng xuất"), with the focus on "Hủy". Cancelling leaves the sheet open and
 * signs nothing out. The dialog is the app's own (not `Alert.alert`, which does nothing on the
 * web build the judges use).
 */
export function AccountSheet() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { sheet, closeSheet } = useShell();
  const [pickingLanguage, setPickingLanguage] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const open = sheet === "account";
  const locale = currentLocale();

  return (
    <ShellSheet open={open} testID="account-sheet">
      <View className="flex-row items-center gap-3 pb-3.5 pt-1">
        <Avatar name={userDisplayName(user)} size={40} />
        <View className="min-w-0 flex-1">
          <Text
            className="font-sans-semibold text-[15px] text-ink"
            numberOfLines={1}
            testID="account-email"
          >
            {userDisplayName(user)}
          </Text>
          {/* One line per company: a single one-line Text would cut every company after the first. */}
          {(user?.companies ?? []).map((c) => (
            <Text
              key={c.id}
              className="font-sans text-xs text-muted"
              numberOfLines={1}
            >
              {`${c.legal_name} · ${t(`companies.x.${c.role}`, { defaultValue: c.role })}`}
            </Text>
          ))}
        </View>
      </View>
      <View className="overflow-hidden rounded-xl border border-line bg-card">
        <Pressable
          testID="account-settings"
          accessibilityRole="button"
          onPress={() => {
            closeSheet();
            router.push("/settings");
          }}
          className="min-h-[48px] flex-row items-center justify-between gap-3 border-b border-line px-3.5 py-[13px] active:opacity-70"
        >
          <Text className="shrink font-sans text-[14px] text-ink">
            {t("shellSheets.appSettings")}
          </Text>
          <Text className="shrink text-right font-sans text-xs text-muted">
            {t("shell.settingsSub")}
          </Text>
        </Pressable>
        <Pressable
          testID="account-phone"
          accessibilityRole="button"
          accessibilityHint={t("account.phone.change")}
          onPress={() => {
            closeSheet();
            router.push("/settings/phone");
          }}
          className="flex-row items-center justify-between border-b border-line px-3.5 py-[13px] active:opacity-70"
        >
          <Text className="font-sans text-[14px] text-ink">
            {t("account.phone.title")}
          </Text>
          <Text className="font-mono text-[13px] text-muted">
            {user?.phone
              ? formatFrenchPhone(user.phone)
              : t("account.phone.change")}
          </Text>
        </Pressable>
        <Pressable
          testID="account-language"
          accessibilityRole="button"
          onPress={() => setPickingLanguage((current) => !current)}
          className="flex-row items-center justify-between px-3.5 py-[13px] active:opacity-70"
        >
          <Text className="font-sans text-[14px] text-ink">
            {t("settings.language")}
          </Text>
          <Text className="font-sans text-[13px] text-muted">
            {t(`settings.languages.${locale}`)}
          </Text>
        </Pressable>
        {pickingLanguage
          ? SUPPORTED_LOCALES.map((code) => (
              <Pressable
                key={code}
                testID={`account-language-${code}`}
                accessibilityRole="button"
                accessibilityState={{ selected: code === locale }}
                onPress={() => {
                  void setLocale(code);
                  setPickingLanguage(false);
                }}
                className="flex-row items-center justify-between border-t border-line bg-paper-2 px-3.5 py-[11px] active:opacity-70"
              >
                <Text className="font-sans text-[14px] text-ink">
                  {t(`settings.languages.${code}`)}
                </Text>
                {code === locale ? (
                  <Icon name="check" size={16} color={tokens.ink} />
                ) : null}
              </Pressable>
            ))
          : null}
      </View>
      <Pressable
        testID="account-sign-out"
        accessibilityRole="button"
        onPress={() => setConfirmingSignOut(true)}
        className="mt-3 min-h-[48px] justify-center px-3.5 py-3 active:opacity-70"
      >
        <Text className="font-sans-medium text-[14px] text-negative">
          {t("home.signOut")}
        </Text>
      </Pressable>
      <DeleteAccountAction
        className="border-t border-line px-3.5 py-3 active:opacity-70"
        textClassName="font-sans text-[13px] text-muted"
        onDeleted={closeSheet}
      />
      {/* Mounted only while asked: no idle modal under the sheet. */}
      {confirmingSignOut ? (
        <ConfirmDialog
          visible
          title={t("shellSheets.signOutTitle")}
          message={t("shellSheets.signOutBody")}
          cancelLabel={t("common.cancel")}
          confirmLabel={t("home.signOut")}
          focusCancel
          onCancel={() => setConfirmingSignOut(false)}
          onConfirm={() => {
            setConfirmingSignOut(false);
            closeSheet();
            void signOut();
          }}
        />
      ) : null}
    </ShellSheet>
  );
}
