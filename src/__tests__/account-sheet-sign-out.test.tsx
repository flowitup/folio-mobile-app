/**
 * B11 (po.md §12, owner answer A): the app asks before it signs out. The texts are the
 * owner-approved ones, word for word; "Hủy" signs nothing out and leaves the sheet open; the
 * screen reader starts on the safe button.
 *
 * `fireEvent` is awaited throughout: on React Native Testing Library 14 it resolves
 * asynchronously.
 */

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Pressable, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Metrics } from "react-native-safe-area-context";

import { AccountSheet } from "@/components/shell/account-sheet";
import { ShellProvider, useShell } from "@/components/shell/shell-context";
import { CONFIRM_FOCUS_DELAY_MS } from "@/components/ui/confirm-dialog";
import i18n from "@/i18n";

const mockSignOut = jest.fn();

jest.mock("@/auth/auth-context", () => ({
  AccountDeletionBlockedError: class extends Error {},
  useAuth: () => ({
    user: {
      id: "u1",
      email: "chef@example.com",
      display_name: "Chef",
      permissions: [],
      companies: [],
    },
    signOut: mockSignOut,
    deleteAccount: jest.fn(),
  }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/",
}));

const SAFE_AREA_METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function OpenAccount() {
  const { openSheet, sheet } = useShell();
  return (
    <Pressable testID="open-account" onPress={() => openSheet("account")}>
      <Text testID="open-sheet-name">{sheet ?? "none"}</Text>
    </Pressable>
  );
}

async function renderSheet(locale = "vi") {
  await i18n.changeLanguage(locale);
  await render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <ShellProvider>
        <OpenAccount />
        <AccountSheet />
      </ShellProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.press(screen.getByTestId("open-account"));
}

describe("AccountSheet — B11 logout asks first", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("asks with the owner's exact Vietnamese texts and signs nothing out yet", async () => {
    await renderSheet("vi");

    await fireEvent.press(screen.getByTestId("account-sign-out"));

    expect(screen.getByTestId("confirm-dialog")).toBeTruthy();
    expect(screen.getByText("Đăng xuất?")).toBeTruthy();
    expect(
      screen.getByText("Bạn sẽ cần đăng nhập lại để dùng app."),
    ).toBeTruthy();
    expect(screen.getByTestId("confirm-cancel-label").props.children).toBe(
      "Hủy",
    );
    expect(screen.getByTestId("confirm-ok-label").props.children).toBe(
      "Đăng xuất",
    );
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("'Hủy' signs nothing out and leaves the account sheet open", async () => {
    await renderSheet("vi");

    await fireEvent.press(screen.getByTestId("account-sign-out"));
    await fireEvent.press(screen.getByTestId("confirm-cancel"));

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
    expect(
      screen.getByTestId("open-sheet-name", { includeHiddenElements: true })
        .props.children,
    ).toBe("account");
    expect(screen.getByTestId("account-sign-out")).toBeTruthy();
  });

  it("'Đăng xuất' in the dialog signs out once and closes the sheet", async () => {
    await renderSheet("vi");

    await fireEvent.press(screen.getByTestId("account-sign-out"));
    await fireEvent.press(screen.getByTestId("confirm-ok"));

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
    expect(
      screen.getByTestId("open-sheet-name", { includeHiddenElements: true })
        .props.children,
    ).toBe("none");
  });

  it("puts the screen reader on 'Hủy' when the dialog opens", async () => {
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => undefined);
    jest.useFakeTimers();
    await renderSheet("vi");

    await fireEvent.press(screen.getByTestId("account-sign-out"));
    expect(focus).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(CONFIRM_FOCUS_DELAY_MS);
    });

    expect(focus).toHaveBeenCalledTimes(1);
    const [node, event] = focus.mock.calls[0];
    expect(event).toBe("focus");
    // The node handed over is the cancel button itself.
    expect(
      (node as unknown as { props: { testID?: string } }).props.testID,
    ).toBe("confirm-cancel");
    focus.mockRestore();
  });

  it("names the settings row 'Cài đặt ứng dụng' and keeps every row at least 48 high", async () => {
    await renderSheet("vi");

    expect(screen.getByText("Cài đặt ứng dụng")).toBeTruthy();
    for (const id of ["account-settings", "account-sign-out"]) {
      const className = String(screen.getByTestId(id).props.className ?? "");
      expect(className).toContain("min-h-[48px]");
    }
  });

  it("asks in French and English too", async () => {
    await renderSheet("fr");
    await fireEvent.press(screen.getByTestId("account-sign-out"));
    expect(screen.getByText("Se déconnecter ?")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("confirm-cancel"));

    await i18n.changeLanguage("en");
    await fireEvent.press(screen.getByTestId("account-sign-out"));
    expect(screen.getByText("Sign out?")).toBeTruthy();
    expect(mockSignOut).not.toHaveBeenCalled();
  });
});
