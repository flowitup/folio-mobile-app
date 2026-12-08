import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { useSyncExternalStore } from "react";
import { Pressable, Text } from "react-native";

import NotFoundScreen from "../../app/+not-found";
import { usePendingDeepLink } from "@/lib/auth/pending-deep-link";

/**
 * Android round 4 (Mac): after the app was opened from links, signing out from Cài đặt showed
 * "Không tìm thấy trang" until a restart. A link to a path the app does not know leaves the
 * root "+not-found" route on the stack; the next link opens the app's screens over it. The
 * sign-in guard removes only the app's group, so after sign-out the leftover "+not-found" was
 * what stayed on screen, and its "Về Tổng quan" points at the signed-in home, which the guard
 * refuses. Sign-out must land on the sign-in screen, as a normal sign-out does.
 */
jest.mock("expo-linking", () => ({
  ...jest.requireActual("expo-linking"),
  useLinkingURL: () => null,
}));

type Status = "loading" | "signedIn" | "signedOut";
let status: Status = "signedIn";
const listeners = new Set<() => void>();
function setStatus(next: Status) {
  status = next;
  listeners.forEach((listener) => listener());
}
function useStatus() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}

// The root layout's guards (app/_layout.tsx), with the real link hook.
function Root() {
  const current = useStatus();
  usePendingDeepLink(current);
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={current === "signedIn"}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={current === "signedOut"}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Screen name="accept-invite/[token]" />
    </Stack>
  );
}
const Plain = () => <Stack screenOptions={{ headerShown: false }} />;
const Home = () => <Text testID="home">home</Text>;
const Settings = () => (
  <Pressable testID="sign-out" onPress={() => setStatus("signedOut")}>
    <Text>sign out</Text>
  </Pressable>
);
const SignIn = () => <Text testID="sign-in">sign in</Text>;
// app/accept-invite/[token].tsx: signed in with another account, the card offers only a
// sign-out; signed out, the same screen shows the invitation's form.
const Invite = () =>
  useStatus() === "signedIn" ? (
    <Pressable testID="invite-sign-out" onPress={() => setStatus("signedOut")}>
      <Text>sign out</Text>
    </Pressable>
  ) : (
    <Text testID="invite">invite</Text>
  );

const app = {
  _layout: Root,
  "(app)/_layout": Plain,
  "(app)/(tabs)/_layout": Plain,
  "(app)/(tabs)/index": Home,
  "(app)/(tabs)/settings/index": Settings,
  "(auth)/_layout": Plain,
  "(auth)/index": SignIn,
  "accept-invite/[token]": Invite,
  "+not-found": NotFoundScreen,
};

async function signOut() {
  await act(async () => {
    fireEvent.press(screen.getByTestId("sign-out"));
  });
  await act(async () => {});
}

beforeEach(() => {
  status = "signedIn";
});

describe("sign-out after links (Android round 4)", () => {
  it.each(["navigate", "push"] as const)(
    "lands on the sign-in screen when an unknown link left the not-found page under the app (next link by %s)",
    async (how) => {
      await renderRouter(app, { initialUrl: "/" });
      await act(async () => {
        router.push("/projects/p1/expenses" as never);
      });
      expect(screen.getByTestId("not-found")).toBeTruthy();
      await act(async () => {
        router[how]("/settings" as never);
      });

      await signOut();

      expect(screen.getByTestId("sign-in")).toBeTruthy();
      expect(screen.queryByTestId("not-found")).toBeNull();
      expect(screen.queryByText("Không tìm thấy trang")).toBeNull();
    },
  );

  it("a plain sign-out from Cài đặt opened by a link lands on the sign-in screen as before, with no extra navigation", async () => {
    await renderRouter(app, { initialUrl: "/settings" });
    const replace = jest.spyOn(router, "replace");

    await signOut();

    expect(screen.getByTestId("sign-in")).toBeTruthy();
    expect(screen.queryByTestId("not-found")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    replace.mockRestore();
  });

  it("the invite screen's own sign-out keeps the invitation on screen (only the leftover not-found page is replaced)", async () => {
    await renderRouter(app, { initialUrl: "/accept-invite/t1" });
    const replace = jest.spyOn(router, "replace");

    await act(async () => {
      fireEvent.press(screen.getByTestId("invite-sign-out"));
    });
    await act(async () => {});

    expect(screen.getByTestId("invite")).toBeTruthy();
    expect(screen.queryByTestId("sign-in")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    replace.mockRestore();
  });
});
