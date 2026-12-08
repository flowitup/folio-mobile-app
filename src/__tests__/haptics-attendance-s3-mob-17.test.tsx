import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import type { PropsWithChildren } from "react";
import { Platform } from "react-native";

import { showToast } from "@/components/ui/toast";
import { successPulse } from "@/lib/haptics";
import { ApiError } from "@/lib/query/api-error";
import { useApiMutation } from "@/lib/query/use-api-mutation";
import "@/i18n";

/**
 * S3-MOB-17 haptic (po §7.3, PO §11.1): one light "done" pulse when an attendance save
 * succeeds, with the toast, once per request; never on a failed or refused save; nothing on
 * the web export; a platform refusal never reaches the save.
 */
jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: "success" },
  AndroidHaptics: { Confirm: "confirm" },
}));
jest.mock("@/components/ui/toast", () => ({
  showToast: jest.fn(),
  NETWORK_TOAST_MS: 6000,
}));

const notify = Haptics.notificationAsync as jest.Mock;
const android = Haptics.performAndroidHapticsAsync as jest.Mock;

let queryClient: QueryClient;
function Providers({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  queryClient = new QueryClient();
});

describe("successPulse", () => {
  it("iPhone: the system success feedback, once", () => {
    jest.replaceProperty(Platform, "OS", "ios");
    successPulse();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("success");
    expect(android).not.toHaveBeenCalled();
  });

  it("Android: the view's confirm haptic (follows the touch-feedback setting)", () => {
    jest.replaceProperty(Platform, "OS", "android");
    successPulse();
    expect(android).toHaveBeenCalledTimes(1);
    expect(android).toHaveBeenCalledWith("confirm");
    expect(notify).not.toHaveBeenCalled();
  });

  it("web export: nothing, and no throw", () => {
    jest.replaceProperty(Platform, "OS", "web");
    expect(() => successPulse()).not.toThrow();
    expect(notify).not.toHaveBeenCalled();
    expect(android).not.toHaveBeenCalled();
  });

  it("a refusal of the platform is swallowed, sync or async", async () => {
    jest.replaceProperty(Platform, "OS", "ios");
    notify.mockImplementationOnce(() => Promise.reject(new Error("no engine")));
    expect(() => successPulse()).not.toThrow();
    notify.mockImplementationOnce(() => {
      throw new Error("not linked");
    });
    expect(() => successPulse()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

describe("useApiMutation haptic option", () => {
  const run = async (
    mutationFn: () => Promise<unknown>,
    haptic?: "success",
  ) => {
    const { result } = await renderHook(
      () =>
        useApiMutation<void>({
          mutationFn: async () => {
            await mutationFn();
          },
          successMessage: "Đã lưu",
          haptic,
        }),
      { wrapper: Providers },
    );
    await act(async () => {
      await result.current.mutateAsync().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };

  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", "ios");
  });

  it("one pulse with the success toast when the save succeeded", async () => {
    await run(async () => undefined, "success");
    expect(showToast).toHaveBeenCalledWith("Đã lưu", "success");
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("no pulse when the server refuses (409 conflict) or the network fails", async () => {
    await run(async () => {
      throw new ApiError(409, "conflict", "Already logged that day");
    }, "success");
    await run(async () => {
      throw new TypeError("Network request failed");
    }, "success");
    expect(notify).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith("Đã lưu", "success");
  });

  it("no pulse for a write that does not ask for it", async () => {
    await run(async () => undefined);
    expect(showToast).toHaveBeenCalledWith("Đã lưu", "success");
    expect(notify).not.toHaveBeenCalled();
  });
});
