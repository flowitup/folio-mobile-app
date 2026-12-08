import { focusManager, useQueryClient } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PropsWithChildren } from "react";
import { AppState } from "react-native";
import type { AppStateStatus } from "react-native";

import {
  api,
  refreshAccessToken,
  setSessionExpiredHandler,
} from "@/api/client";
import { LAST_COMPANY_KEYS } from "@/features/billing/last-company-key";
import { SELECTED_PROJECT_KEY } from "@/features/projects/selected-project-key";
import {
  clearHandledPushResponse,
  forgetPushToken,
  registerPushDevice,
  releasePushRegistrationLocally,
  unregisterPushDevice,
} from "@/features/push/push-device-registration";
import {
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
} from "@/auth/token-storage";

import type { components } from "@/api/generated/schema";
import i18n from "@/i18n";
import { smsLocale } from "@/lib/auth/sms-locale";
import {
  authErrorKey,
  AuthRequestError,
  hourlyLimitMinutes,
  waitLabel,
} from "@/lib/auth/auth-error-message";
import type { AuthFlow, AuthStep } from "@/lib/auth/auth-error-message";
import { clearLocalUserFiles } from "@/lib/files/clear-local-files";

// `is_platform_ops` (D5) is not on the generated `UserResponse` yet — the backend ships it in
// a later phase of the roles/permissions redesign. Declared optional here so the app reads it
// as soon as it appears without another codegen round; see `src/auth/permissions.ts`.
export type AuthUser = components["schemas"]["UserResponse"] & {
  is_platform_ops?: boolean;
};
// Session lifetime is a backend setting (REFRESH_TOKEN_POLICY): "persistent" deployments
// return a never-expiring refresh token, so the app stays signed in until sign-out;
// "expiring" ones return the 7-day token. Sign-out hands the refresh token back so the
// backend revokes it either way.

/**
 * `unavailable`: a session is stored but launch could not confirm it — offline, a 5xx, a rate
 * limit. The tokens are kept and the root layout shows a retry screen instead of sign-in.
 */
type AuthStatus = "loading" | "signedOut" | "signedIn" | "unavailable";

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  /**
   * While `unavailable` because of a rate limit (429): the seconds to wait (0 when the server
   * gave none), so the retry screen says "busy, try again in 40 s" instead of blaming the
   * connection. Null for offline or a server error.
   */
  unavailableRetryAfter: number | null;
  /** Checks the stored session again after launch found the server unreachable. */
  retrySession: () => Promise<void>;
  /** Asks the backend to text a 6-digit code; resolves with the code's lifetime in seconds. */
  requestOtp: (phone: string) => Promise<number>;
  signInWithOtp: (phone: string, code: string) => Promise<void>;
  /** Adopt a session handed back by another flow (invitation acceptance) without a second code. */
  signInWithSession: (session: AdoptableSession) => Promise<void>;
  /** Sign-up: code to a phone without an account; resolves with the code's lifetime in seconds. */
  requestSignupOtp: (phone: string) => Promise<number>;
  signUpWithOtp: (
    phone: string,
    code: string,
    displayName: string,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  /**
   * Erases the account on the backend, then signs out locally. Irreversible.
   * Rejects with `AccountDeletionBlockedError` when the user is the last admin
   * of a company that still has other members.
   */
  deleteAccount: () => Promise<void>;
  /** Re-fetches `/auth/me` (role/grant changes apply without re-login); no-op when signed out. */
  refreshUser: () => Promise<void>;
  /** Texts a code to the NEW number the user wants to sign in with; resolves with its lifetime in seconds. */
  requestPhoneChangeCode: (phone: string) => Promise<number>;
  /** Swaps the sign-in number once the code texted to it checks out. The session stays valid. */
  confirmPhoneChange: (phone: string, code: string) => Promise<void>;
};

/**
 * The backend refused the erasure because the account is a company's only
 * administrator — someone else has to be promoted first, or the remaining
 * members would be left unable to manage their own company.
 */
export class AccountDeletionBlockedError extends Error {
  readonly companyName: string;

  constructor(companyName: string) {
    super(`Last administrator of ${companyName}`);
    this.name = "AccountDeletionBlockedError";
    this.companyName = companyName;
  }
}

type LoginPayload = components["schemas"]["LoginResponse"];

/**
 * A session another flow already obtained — today only invitation acceptance,
 * which signs the invitee in as it creates the account. Its `user` carries
 * identity without companies, which is exactly the shape `applyLoginPayload`
 * completes from `/auth/me`.
 */
export type AdoptableSession = components["schemas"]["AcceptInviteResponse"];

/**
 * What `applyLoginPayload` reads from a sign-in: the two tokens and the user. The OTP flows
 * send the full user (`companies` included); an accepted invitation sends identity only.
 */
type SessionPayload = {
  access_token: string;
  refresh_token: string;
  user: LoginPayload["user"] | AdoptableSession["user"];
};

function authError(
  flow: AuthFlow,
  error: unknown,
  response: Pick<Response, "status" | "headers"> | undefined,
  step: AuthStep = "request",
): AuthRequestError {
  // Recognised failures get a translated string; the rest keep the server's own wording,
  // which is more specific than any catch-all we could write. The status travels with the
  // error so a screen can branch on it instead of matching the translated sentence.
  const errorCode = (error as { error?: string } | undefined)?.error;
  const reason = (error as { reason?: string } | undefined)?.reason;
  const key = authErrorKey(flow, response?.status, errorCode, { step, reason });
  // The hourly code cap names how long to wait (Retry-After), not "wait a minute".
  const minutes = hourlyLimitMinutes(
    errorCode,
    response?.headers?.get("Retry-After"),
  );
  // The other limits say how long, too ("Try again in 40 s").
  const retryAfter =
    Number(response?.headers?.get("Retry-After")) ||
    Number((error as { retry_after?: unknown } | undefined)?.retry_after) ||
    null;
  const wait =
    waitLabel(retryAfter, (k, o) => i18n.t(k, o)) ??
    i18n.t("common.errors.waitMinutes", { count: 1 });
  const message = key
    ? i18n.t(key, minutes === null ? { wait } : { count: minutes, wait })
    : ((error as { message?: string } | undefined)?.message ??
      `HTTP ${response?.status ?? "?"}`);
  return new AuthRequestError(message, response?.status, {
    errorCode,
    retryAfter: retryAfter ?? undefined,
  });
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [unavailableRetryAfter, setUnavailableRetryAfter] = useState<
    number | null
  >(null);

  const signOutLocally = useCallback(async () => {
    await clearStoredTokens();
    // This session is over for good (never reached while merely `unavailable`): stop the
    // account's pushes on this phone. Not awaited, and never allowed to hold the sign-out.
    try {
      void releasePushRegistrationLocally().catch(() => undefined);
    } catch {
      // best effort
    }
    // A push tapped under the leaving account must not be replayed for the next one.
    clearHandledPushResponse();
    // Every cached query belonged to the account that just left: without this the next
    // account reads its companies/projects from the cache (30s stale window) and the
    // onboarding gate decides on someone else's data.
    queryClient.clear();
    // Downloaded invoices, picked document copies and voice notes belong to that account too.
    // Cleanup must never keep the user signed in, so a failure here is ignored.
    try {
      clearLocalUserFiles();
    } catch {
      // best effort
    }
    // Not awaited: a keychain call that stalls must not hold the sign-out.
    try {
      for (const key of [SELECTED_PROJECT_KEY, ...LAST_COMPANY_KEYS])
        void SecureStore.deleteItemAsync(key).catch(() => undefined);
    } catch {
      // best effort
    }
    setUser(null);
    setStatus("signedOut");
  }, [queryClient]);

  // Restore the session on launch: a stored refresh token is enough, the client refreshes on 401.
  // Only a definite answer ends the session — no stored token, an account that is gone, or a
  // refresh token the server refused (the client has cleared the tokens by then). Offline, a
  // 5xx or a 429 keeps the tokens and lands on the retry screen instead of SMS sign-in.
  const restoreInFlight = useRef(false);
  const restoreSession = useCallback(async () => {
    if (restoreInFlight.current) return;
    restoreInFlight.current = true;
    try {
      const { refreshToken } = await getStoredTokens();
      if (!refreshToken) return await signOutLocally();
      const { data, response } = await api.GET("/api/v1/auth/me");
      if (data) {
        setUser(data);
        setStatus("signedIn");
        return;
      }
      const { refreshToken: kept } = await getStoredTokens();
      if (response.status === 404 || !kept) return await signOutLocally();
      setUnavailableRetryAfter(
        response.status === 429
          ? Number(response.headers?.get("Retry-After")) || 0
          : null,
      );
      setStatus("unavailable");
    } catch {
      // Offline: openapi-fetch rethrows the network error.
      setUnavailableRetryAfter(null);
      setStatus("unavailable");
    } finally {
      restoreInFlight.current = false;
    }
  }, [signOutLocally]);

  useEffect(() => {
    setSessionExpiredHandler(() => void signOutLocally());
    (async () => {
      await restoreSession();
    })();
    return () => setSessionExpiredHandler(null);
  }, [signOutLocally, restoreSession]);

  // Shared post-login step for both OTP flows (sign-in and sign-up) and an accepted invitation.
  // The OTP responses embed a `user` snapshot that carries `companies` in normal operation; an
  // invitation's user is identity only, and an older backend build may omit `companies` too:
  // then `/auth/me` completes the user. When it cannot answer, the tokens are kept and the retry
  // screen shows, as at launch (`restoreSession`), instead of signing in a user without
  // companies or permissions.
  const applyLoginPayload = useCallback(async (data: SessionPayload) => {
    await setStoredTokens(data.access_token, data.refresh_token);
    if ("companies" in data.user && data.user.companies) {
      setUser(data.user);
      setStatus("signedIn");
      return;
    }
    try {
      const { data: me, response } = await api.GET("/api/v1/auth/me");
      if (me) {
        setUser(me);
        setStatus("signedIn");
        return;
      }
      setUnavailableRetryAfter(
        response.status === 429
          ? Number(response.headers?.get("Retry-After")) || 0
          : null,
      );
    } catch {
      // Offline: openapi-fetch rethrows the network error.
      setUnavailableRetryAfter(null);
    }
    setStatus("unavailable");
  }, []);

  // Role/grant changes apply on the backend's next request but the app caches `user` in
  // memory — refresh it whenever the app comes back to the foreground so a company admin's
  // change (role, D8 grant, new assignment) shows up without a re-login. Mints a fresh access
  // token first (`/auth/refresh` recomputes the JWT permission claim) so the `/auth/me` read
  // that follows reflects it.
  //
  // One read at a time, but a call made while one runs is not dropped: it may follow a write
  // the running read started before (a company just created while a foreground refresh was on
  // its way), so its answer would miss it — the role gates ("+ New role") then stayed off until
  // the next foreground. Such calls wait for the running read and share one more read after it.
  const refreshInFlight = useRef<Promise<void> | null>(null);
  const refreshQueued = useRef<Promise<void> | null>(null);
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  const readUser = useCallback(async () => {
    const { refreshToken } = await getStoredTokens();
    if (!refreshToken) return;
    try {
      await refreshAccessToken();
      const { data } = await api.GET("/api/v1/auth/me");
      // Read on every foreground and pull-to-refresh: an unchanged answer keeps the same
      // object, so the screens reading the user do not all re-render for nothing.
      if (data)
        setUser((prev) =>
          prev && JSON.stringify(prev) === JSON.stringify(data) ? prev : data,
        );
    } catch {
      // Offline: keep the user we have; the next foreground tries again.
    }
  }, []);
  const refreshUser = useCallback((): Promise<void> => {
    if (statusRef.current !== "signedIn") return Promise.resolve();
    const start = (): Promise<void> => {
      const read: Promise<void> = readUser().finally(() => {
        if (refreshInFlight.current === read) refreshInFlight.current = null;
      });
      refreshInFlight.current = read;
      return read;
    };
    const running = refreshInFlight.current;
    if (!running) return start();
    refreshQueued.current ??= running.then(() => {
      refreshQueued.current = null;
      return start();
    });
    return refreshQueued.current;
  }, [readUser]);

  // Foreground/background also drives TanStack Query's focus manager directly (React Native has
  // no `visibilitychange` event, so the default browser-only detection never fires) — this makes
  // `useMyCompanies`/`useProjects`/directory queries refetch on foreground alongside the
  // `refreshUser` call above. A launch that found the server unreachable checks again too.
  useEffect(() => {
    const subscription = AppState.addEventListener(
      "change",
      (next: AppStateStatus) => {
        const focused = next === "active";
        focusManager.setFocused(focused);
        if (!focused) return;
        if (statusRef.current === "unavailable") void restoreSession();
        else void refreshUser();
      },
    );
    return () => subscription.remove();
  }, [refreshUser, restoreSession]);

  const requestOtp = useCallback(async (phone: string) => {
    const { data, error, response } = await api.POST(
      "/api/v1/auth/otp/request",
      { body: { phone, locale: smsLocale() } },
    );
    if (!data) throw authError("otp", error, response);
    return data.expires_in;
  }, []);

  const signInWithOtp = useCallback(
    async (phone: string, code: string) => {
      const { data, error, response } = await api.POST(
        "/api/v1/auth/otp/verify",
        { body: { phone, code } },
      );
      if (!data) throw authError("otp", error, response, "verify");
      await applyLoginPayload(data);
    },
    [applyLoginPayload],
  );

  const signInWithSession = useCallback(
    async (session: AdoptableSession) => {
      // Identity only — no companies or permissions, which the backend resolves
      // per request — so applyLoginPayload takes its /auth/me path and fills in
      // the rest before the app renders.
      await applyLoginPayload(session);
    },
    [applyLoginPayload],
  );

  const requestSignupOtp = useCallback(async (phone: string) => {
    const { data, error, response } = await api.POST(
      "/api/v1/auth/signup/request",
      { body: { phone, locale: smsLocale() } },
    );
    if (!data) throw authError("signup", error, response);
    return data.expires_in;
  }, []);

  const signUpWithOtp = useCallback(
    async (phone: string, code: string, displayName: string) => {
      const { data, error, response } = await api.POST(
        "/api/v1/auth/signup/verify",
        { body: { phone, code, display_name: displayName } },
      );
      if (!data) throw authError("signup", error, response, "verify");
      await applyLoginPayload(data);
    },
    [applyLoginPayload],
  );

  const requestPhoneChangeCode = useCallback(async (phone: string) => {
    const { data, error, response } = await api.POST(
      "/api/v1/auth/me/phone/request-code",
      { body: { phone, locale: smsLocale() } },
    );
    if (!data) throw authError("phoneChange", error, response);
    return data.expires_in;
  }, []);

  const confirmPhoneChange = useCallback(
    async (phone: string, code: string) => {
      const { data, error, response } = await api.POST(
        "/api/v1/auth/me/phone/confirm",
        { body: { phone, code } },
      );
      if (!data) throw authError("phoneChange", error, response, "verify");
      // The change signs the account out everywhere else and revokes the tokens this
      // session used: keep the fresh pair it answers with, then the updated user.
      const { access_token, refresh_token, ...me } = data;
      await setStoredTokens(access_token, refresh_token);
      setUser(me);
      // The change also removed every push device of the account, this phone's included, and
      // the signed-in area registers only when it mounts: register again now, best effort.
      void Promise.resolve()
        .then(() => registerPushDevice())
        .catch(() => undefined);
    },
    [],
  );

  const signOut = useCallback(async () => {
    // Best effort server-side revocation (access + refresh); local sign-out must succeed even offline.
    await unregisterPushDevice();
    const { refreshToken } = await getStoredTokens();
    await api
      .POST("/api/v1/auth/logout", {
        body: { refresh_token: refreshToken },
      })
      .catch(() => undefined);
    await signOutLocally();
  }, [signOutLocally]);

  const deleteAccount = useCallback(async () => {
    // Push registration is left alone until the erasure succeeds: a refused deletion (last
    // admin, server error) keeps the user signed in, and must keep their pushes coming.
    const { refreshToken } = await getStoredTokens();
    const { error, response } = await api.DELETE("/api/v1/auth/me", {
      body: { refresh_token: refreshToken },
    });

    if (response.status === 409) {
      const blocked = error as
        components["schemas"]["AccountDeletionBlockedResponse"] | undefined;
      throw new AccountDeletionBlockedError(blocked?.company_name ?? "");
    }
    if (!response.ok) {
      throw new Error(i18n.t("account.delete.failed"));
    }

    // The erasure removed the account's push devices server-side; forget the token held in
    // SecureStore, which the backend cannot reach.
    await forgetPushToken();
    // The account is gone; drop the local session regardless of what the
    // logout endpoint would have done — the token no longer authenticates.
    await signOutLocally();
  }, [signOutLocally]);

  const value = useMemo(
    () => ({
      status,
      user,
      unavailableRetryAfter,
      retrySession: restoreSession,
      requestOtp,
      signInWithOtp,
      signInWithSession,
      requestSignupOtp,
      signUpWithOtp,
      signOut,
      deleteAccount,
      refreshUser,
      requestPhoneChangeCode,
      confirmPhoneChange,
    }),
    [
      status,
      user,
      unavailableRetryAfter,
      restoreSession,
      requestOtp,
      signInWithOtp,
      signInWithSession,
      requestSignupOtp,
      signUpWithOtp,
      signOut,
      deleteAccount,
      refreshUser,
      requestPhoneChangeCode,
      confirmPhoneChange,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
