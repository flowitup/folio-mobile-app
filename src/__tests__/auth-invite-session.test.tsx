/**
 * Accepting an invitation signs the invitee in with the session the acceptance returned. Its
 * user is identity only (no companies, no permissions), so `/auth/me` completes it. When that
 * read failed, the app used to sign in the identity-only user anyway: no permissions list, which
 * the permission helpers read. Now the tokens are kept and the retry screen shows, as at launch
 * (TL should-fix 1 of dcfed6f: the session is passed without a cast).
 */

import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { AuthProvider, useAuth } from "@/auth/auth-context";
import type { AdoptableSession } from "@/auth/auth-context";
import { setStoredTokens } from "@/auth/token-storage";
import "@/i18n";

// No stored session at launch: the app starts signed out.
jest.mock("@/auth/token-storage", () => ({
  getStoredTokens: jest.fn(async () => ({
    accessToken: null,
    refreshToken: null,
  })),
  setStoredTokens: jest.fn(async () => undefined),
  clearStoredTokens: jest.fn(async () => undefined),
}));
jest.mock("@/features/push/push-device-registration", () => ({
  unregisterPushDevice: jest.fn(async () => undefined),
  forgetPushToken: jest.fn(async () => undefined),
  clearHandledPushResponse: jest.fn(),
  releasePushRegistrationLocally: jest.fn(async () => undefined),
}));
const mockGet = jest.fn();
jest.mock("@/api/client", () => ({
  api: {
    GET: (...args: unknown[]) => mockGet(...args),
    DELETE: jest.fn(),
    POST: jest.fn(async () => ({ data: {}, response: { ok: true } })),
  },
  refreshAccessToken: jest.fn(async () => "unavailable"),
  setSessionExpiredHandler: jest.fn(),
}));

const SESSION: AdoptableSession = {
  access_token: "invite-access",
  refresh_token: "invite-refresh",
  project_id: "p1",
  user: { id: "u-new", email: "new@example.com", display_name: "Thợ mới" },
};
const ME = {
  id: "u-new",
  email: "new@example.com",
  display_name: "Thợ mới",
  phone: null,
  is_platform_ops: false,
  permissions: ["user:read"],
  companies: [
    {
      id: "c1",
      legal_name: "Folio QA",
      role: "member",
      is_primary: true,
      hidden_sections: [],
    },
  ],
};

function Root() {
  const { status, user, signInWithSession } = useAuth();
  return (
    <View>
      <Text testID="status">{status}</Text>
      <Text testID="user">
        {user ? `${user.email} · ${user.companies.length}` : "none"}
      </Text>
      <Pressable
        testID="adopt"
        onPress={() => void signInWithSession(SESSION)}
      />
    </View>
  );
}

async function renderSignedOut() {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Root />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("status")).toHaveTextContent("signedOut"),
  );
}

beforeEach(() => {
  mockGet.mockReset();
  jest.mocked(setStoredTokens).mockClear();
});

it("an accepted invitation signs in with the user /auth/me completes", async () => {
  mockGet.mockResolvedValue({ data: ME, response: { status: 200, ok: true } });
  await renderSignedOut();

  await fireEvent.press(screen.getByTestId("adopt"));

  await waitFor(() =>
    expect(screen.getByTestId("status")).toHaveTextContent("signedIn"),
  );
  expect(screen.getByTestId("user")).toHaveTextContent("new@example.com · 1");
  expect(setStoredTokens).toHaveBeenCalledWith(
    "invite-access",
    "invite-refresh",
  );
});

it("when /auth/me cannot answer, the tokens are kept and the retry screen shows, never an identity-only user", async () => {
  mockGet.mockResolvedValue({
    error: { error: "Unavailable" },
    response: { status: 503, ok: false, headers: new Headers() },
  });
  await renderSignedOut();

  await fireEvent.press(screen.getByTestId("adopt"));

  await waitFor(() =>
    expect(screen.getByTestId("status")).toHaveTextContent("unavailable"),
  );
  expect(screen.getByTestId("user")).toHaveTextContent("none");
  expect(setStoredTokens).toHaveBeenCalledWith(
    "invite-access",
    "invite-refresh",
  );
});

it("offline after the acceptance: the retry screen too", async () => {
  mockGet.mockRejectedValue(new TypeError("Network request failed"));
  await renderSignedOut();

  await fireEvent.press(screen.getByTestId("adopt"));

  await waitFor(() =>
    expect(screen.getByTestId("status")).toHaveTextContent("unavailable"),
  );
  expect(screen.getByTestId("user")).toHaveTextContent("none");
});
