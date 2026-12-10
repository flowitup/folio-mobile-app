/**
 * S4-H-5: "Đăng xuất" on the onboarding screens (the hub, the waiting screen and "Nhập mã tham
 * gia") asks first, with the very dialog of the avatar's account sheet and of Cài đặt
 * (`SignOutConfirmDialog`): the owner's texts word for word. "Hủy" and Android Back (the Modal's
 * `onRequestClose`) sign nothing out and leave the screen as it was; only the dialog's
 * "Đăng xuất" signs out, once. Before this change each of these links signed out on the first
 * tap.
 *
 * `fireEvent` is awaited throughout: on React Native Testing Library 14 it resolves
 * asynchronously.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Metrics } from "react-native-safe-area-context";

import JoinCompanyScreen from "@/../app/(app)/join-company";
import OnboardingScreen from "@/../app/(app)/onboarding";
import OnboardingWaitingScreen from "@/../app/(app)/onboarding-waiting";
import i18n from "@/i18n";

const mockSignOut = jest.fn();

jest.mock("@/auth/auth-context", () => ({
  AccountDeletionBlockedError: class extends Error {},
  useAuth: () => ({
    user: { id: "u1", permissions: [], companies: [] },
    signOut: mockSignOut,
    deleteAccount: jest.fn(),
  }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => false,
  }),
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/features/companies/companies-api", () => ({
  useMyCompanies: () => ({ data: [], isFetching: false, refetch: jest.fn() }),
  useJoinCompanyByCode: () => ({ mutate: jest.fn(), isPending: false }),
}));

jest.mock("@/features/projects/projects-api", () => ({
  useProjects: () => ({ data: [], isFetching: false, refetch: jest.fn() }),
}));

const SAFE_AREA_METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const SCREENS = [
  ["the onboarding hub", OnboardingScreen, "onboarding-sign-out"],
  ["the waiting screen", OnboardingWaitingScreen, "onboarding-waiting-sign-out"],
  ["'Nhập mã tham gia'", JoinCompanyScreen, "join-sign-out"],
] as const;

async function renderScreen(Screen: () => React.JSX.Element, locale = "vi") {
  await i18n.changeLanguage(locale);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  // RNTL 14 resolves `render` asynchronously here.
  return await render(
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <Screen />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockSignOut.mockClear();
});

afterEach(async () => {
  await i18n.changeLanguage("vi");
});

describe.each(SCREENS)("sign-out on %s", (_name, Screen, signOutId) => {
  it("asks with the account sheet's texts and signs nothing out yet", async () => {
    await renderScreen(Screen);

    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
    await fireEvent.press(screen.getByTestId(signOutId));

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

  it("'Hủy' signs nothing out and the screen stays", async () => {
    await renderScreen(Screen);

    await fireEvent.press(screen.getByTestId(signOutId));
    await fireEvent.press(screen.getByTestId("confirm-cancel"));

    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByTestId(signOutId)).toBeTruthy();
  });

  it("Android Back (the Modal's onRequestClose) closes the dialog and the user stays signed in", async () => {
    await renderScreen(Screen);

    await fireEvent.press(screen.getByTestId(signOutId));
    // React Native hands the hardware Back to the open Modal as onRequestClose.
    await fireEvent(screen.getByTestId("confirm-dialog"), "requestClose");

    await waitFor(() =>
      expect(screen.queryByTestId("confirm-dialog")).toBeNull(),
    );
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByTestId(signOutId)).toBeTruthy();
  });

  it("the dialog's 'Đăng xuất' signs out once", async () => {
    await renderScreen(Screen);

    await fireEvent.press(screen.getByTestId(signOutId));
    await fireEvent.press(screen.getByTestId("confirm-ok"));

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
  });
});

it("asks in French on the onboarding hub too", async () => {
  await renderScreen(OnboardingScreen, "fr");

  await fireEvent.press(screen.getByTestId("onboarding-sign-out"));

  expect(screen.getByText("Se déconnecter ?")).toBeTruthy();
  expect(mockSignOut).not.toHaveBeenCalled();
});

it("two fast taps on the dialog's 'Đăng xuất' sign out once", async () => {
  await renderScreen(OnboardingScreen);

  await fireEvent.press(screen.getByTestId("onboarding-sign-out"));
  const ok = screen.getByTestId("confirm-ok");
  await fireEvent.press(ok);
  await fireEvent.press(ok);

  expect(mockSignOut).toHaveBeenCalledTimes(1);
});

it("on 'Nhập mã tham gia', cancelling keeps the typed code", async () => {
  await renderScreen(JoinCompanyScreen);

  await fireEvent.changeText(screen.getByTestId("join-code"), "K7Q2-M9XR");
  await fireEvent.press(screen.getByTestId("join-sign-out"));
  await fireEvent.press(screen.getByTestId("confirm-cancel"));

  expect(screen.getByTestId("join-code").props.value).toBe("K7Q2-M9XR");
  expect(mockSignOut).not.toHaveBeenCalled();
});
