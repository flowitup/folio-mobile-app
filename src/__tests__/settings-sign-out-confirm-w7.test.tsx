/**
 * Wave 7, item 3 (owner line 11 = A): "Đăng xuất" at the bottom of Cài đặt asks first, with the
 * very dialog of the avatar's account sheet (`SignOutConfirmDialog`): the owner's texts word for
 * word, the screen reader on "Hủy". "Hủy", a tap on the scrim and Android Back (the Modal's
 * `onRequestClose`) sign nothing out and leave Cài đặt on screen; only the dialog's "Đăng xuất"
 * signs out, once.
 *
 * `fireEvent` is awaited throughout: on React Native Testing Library 14 it resolves
 * asynchronously.
 */
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { CONFIRM_FOCUS_DELAY_MS } from "@/components/ui/confirm-dialog";
import i18n from "@/i18n";
import SettingsHub from "../../app/(app)/(tabs)/settings/index";
import {
  answerGet,
  persona,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";
import type { Persona } from "./helpers/release-qa-fixtures";

let mockPersona: Persona = persona("admin");
const mockSignOut = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));
jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: mockPersona.user,
    signOut: mockSignOut,
    refreshUser: jest.fn(),
  }),
}));
jest.mock("@/theme/theme-preference", () => ({
  useThemePreference: () => ({ preference: "system" }),
}));
jest.mock("@/features/projects/selected-project", () => {
  const fixtures = jest.requireActual("./helpers/release-qa-fixtures");
  return {
    useSelectedProject: () => fixtures.selectedProject(mockPersona),
    useOptionalSelectedProject: () => fixtures.selectedProject(mockPersona),
  };
});
const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    POST: jest.fn(),
    PUT: jest.fn(),
    PATCH: jest.fn(),
    DELETE: jest.fn(),
  },
}));

async function renderSettings(locale = "vi") {
  await i18n.changeLanguage(locale);
  mockGet.mockImplementation((path: string, options?: unknown) =>
    answerGet(() => mockPersona)(path, options as never),
  );
  await renderWithProviders(<SettingsHub />);
  expect(await screen.findByText("Folio QA")).toBeTruthy();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockReset();
});

afterEach(async () => {
  jest.useRealTimers();
  await i18n.changeLanguage("vi");
});

it("asks with the account sheet's texts and signs nothing out yet", async () => {
  await renderSettings("vi");

  await fireEvent.press(screen.getByTestId("home-sign-out"));

  expect(screen.getByTestId("confirm-dialog")).toBeTruthy();
  expect(screen.getByText("Đăng xuất?")).toBeTruthy();
  expect(
    screen.getByText("Bạn sẽ cần đăng nhập lại để dùng app."),
  ).toBeTruthy();
  expect(screen.getByTestId("confirm-cancel-label").props.children).toBe("Hủy");
  expect(screen.getByTestId("confirm-ok-label").props.children).toBe(
    "Đăng xuất",
  );
  expect(mockSignOut).not.toHaveBeenCalled();
});

it("'Hủy' signs nothing out and Cài đặt stays", async () => {
  await renderSettings("vi");

  await fireEvent.press(screen.getByTestId("home-sign-out"));
  await fireEvent.press(screen.getByTestId("confirm-cancel"));

  expect(screen.queryByTestId("confirm-dialog")).toBeNull();
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(screen.getByTestId("home-sign-out")).toBeTruthy();
});

it("Android Back (the Modal's onRequestClose) closes the dialog and the user stays signed in", async () => {
  await renderSettings("vi");

  await fireEvent.press(screen.getByTestId("home-sign-out"));
  // React Native hands the hardware Back to the open Modal as onRequestClose; the event walks
  // up from the dialog's card to the Modal.
  await fireEvent(screen.getByTestId("confirm-dialog"), "requestClose");

  await waitFor(() =>
    expect(screen.queryByTestId("confirm-dialog")).toBeNull(),
  );
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(screen.getByTestId("home-sign-out")).toBeTruthy();
});

it("the dialog's 'Đăng xuất' signs out once", async () => {
  await renderSettings("vi");

  await fireEvent.press(screen.getByTestId("home-sign-out"));
  await fireEvent.press(screen.getByTestId("confirm-ok"));

  expect(mockSignOut).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("confirm-dialog")).toBeNull();
});

it("puts the screen reader on 'Hủy' when the dialog opens", async () => {
  const focus = jest
    .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
    .mockImplementation(() => undefined);
  await renderSettings("vi");
  jest.useFakeTimers();

  await fireEvent.press(screen.getByTestId("home-sign-out"));
  await act(async () => {
    jest.advanceTimersByTime(CONFIRM_FOCUS_DELAY_MS);
  });

  expect(focus).toHaveBeenCalledTimes(1);
  const [node, event] = focus.mock.calls[0];
  expect(event).toBe("focus");
  expect((node as unknown as { props: { testID?: string } }).props.testID).toBe(
    "confirm-cancel",
  );
  focus.mockRestore();
});

it("asks in French and English too", async () => {
  await renderSettings("fr");
  await fireEvent.press(screen.getByTestId("home-sign-out"));
  expect(screen.getByText("Se déconnecter ?")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("confirm-cancel"));

  await act(async () => {
    await i18n.changeLanguage("en");
  });
  await fireEvent.press(screen.getByTestId("home-sign-out"));
  expect(screen.getByText("Sign out?")).toBeTruthy();
  expect(mockSignOut).not.toHaveBeenCalled();
});
