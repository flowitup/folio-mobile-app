/**
 * S3-MOB-2 shared pieces as design spec §2.6, §3.4 and §1.1 draw them (L5, L8, L12, J2-005):
 * the error state with "Thử lại", the offline note, the loading skeleton (no pulse with reduce
 * motion), status badges in text colours, and labels no smaller than 12.
 */

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, StyleSheet } from "react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import { Input, SearchInput } from "@/components/ui/input";
import { OfflineNote } from "@/components/ui/offline-note";
import { Badge, ErrorState } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { SKELETON_MIN_OPACITY, Skeleton } from "@/components/ui/skeleton";
import { Eyebrow, SectionLink } from "@/components/ui/typography";
import { DARK, LIGHT } from "@/theme/tokens";
import { SAFE_AREA_METRICS } from "./helpers/release-qa-fixtures";

let mockScheme: "light" | "dark" = "light";
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
}));

// Keeps the props the sheet hands to gorhom, so its look can be read.
let mockSheetProps: Record<string, unknown> = {};
jest.mock("@gorhom/bottom-sheet", () => {
  const { Component } = jest.requireActual<typeof import("react")>("react");
  class MockBottomSheetModal extends Component<Record<string, unknown>> {
    present() {}
    dismiss() {}
    render() {
      mockSheetProps = this.props;
      return this.props.children as never;
    }
  }
  return {
    BottomSheetModal: MockBottomSheetModal,
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ({ children }: { children: unknown }) => children,
  };
});

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

afterEach(async () => {
  mockScheme = "light";
  jest.restoreAllMocks();
  await i18n.changeLanguage("vi");
});

describe("error state (design spec §2.6)", () => {
  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: danger-tint tile, an ink title, and an outline 'Thử lại' that retries",
    async (scheme, tokens) => {
      mockScheme = scheme;
      const onRetry = jest.fn();
      await render(
        <ErrorState
          message={i18n.t("common.loadError")}
          retryLabel={i18n.t("common.retry")}
          onRetry={onRetry}
        />,
      );
      expect(flat(screen.getByTestId("error-state-tile"))).toMatchObject({
        width: 32,
        height: 32,
        backgroundColor: tokens.negativeTint,
      });
      const message = screen.getByTestId("error-state-message");
      expect(message).toHaveTextContent("Không tải được nội dung này.");
      expect(flat(message)).toMatchObject({
        color: tokens.ink,
        fontFamily: "Inter_600SemiBold",
        fontSize: 16,
      });
      const retry = screen.getByTestId("error-state-retry");
      expect(screen.getByText("Thử lại")).toBeTruthy();
      expect(flat(retry)).toMatchObject({
        backgroundColor: tokens.card,
        borderColor: tokens.lineStrong,
      });
      expect(flat(retry).minHeight).toBeGreaterThanOrEqual(44);
      await fireEvent.press(retry);
      expect(onRetry).toHaveBeenCalledTimes(1);
    },
  );
});

describe("offline note (design spec §2.6, J2-007)", () => {
  it.each(["vi", "fr", "en"] as const)(
    "%s: says the save failed for want of network, in warning colours, with a retry",
    async (lang) => {
      await i18n.changeLanguage(lang);
      const onRetry = jest.fn();
      await render(<OfflineNote onRetry={onRetry} />);
      const note = screen.getByTestId("offline-note");
      expect(note.props.accessibilityRole).toBe("alert");
      expect(flat(note).backgroundColor).toBe(LIGHT.warningTint);
      const message = screen.getByTestId("offline-note-message");
      expect(message).toHaveTextContent(i18n.t("common.networkError"));
      expect(flat(message)).toMatchObject({
        color: LIGHT.warningInk,
        fontSize: 13,
        fontFamily: "Inter_500Medium",
      });
      expect(screen.getByText(i18n.t("common.retry"))).toBeTruthy();
      await fireEvent.press(screen.getByTestId("offline-note-retry"));
      expect(onRetry).toHaveBeenCalledTimes(1);
    },
  );

  it("the Vietnamese text is the approved one", async () => {
    await render(<OfflineNote />);
    expect(screen.getByTestId("offline-note-message").props.children).toMatch(
      /^Chưa lưu được vì mất mạng/,
    );
    // No retry handler, no button.
    expect(screen.queryByTestId("offline-note-retry")).toBeNull();
  });
});

describe("skeleton (design spec §2.6)", () => {
  it("is a quiet block, radius 8, hidden from screen readers, and pulses", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(false);
    const loop = jest.spyOn(Animated, "loop");
    await render(<Skeleton width={140} height={28} testID="sk" />);
    await act(async () => {});
    const block = screen.getByTestId("sk", { includeHiddenElements: true });
    expect(flat(block)).toMatchObject({
      width: 140,
      height: 28,
      borderRadius: 8,
      backgroundColor: LIGHT.paper2,
    });
    expect(block.props.accessibilityElementsHidden).toBe(true);
    expect(block.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(loop).toHaveBeenCalledTimes(1);
    expect(SKELETON_MIN_OPACITY).toBe(0.55);
  });

  it("never pulses when reduce motion is on, not even before the system answers", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(true);
    const loop = jest.spyOn(Animated, "loop");
    await render(<Skeleton width={140} height={28} testID="sk" />);
    await act(async () => {});
    expect(loop).not.toHaveBeenCalled();
    const block = screen.getByTestId("sk", { includeHiddenElements: true });
    expect(flat(block).opacity).toBe(1);
  });
});

describe("text colours and sizes (L5, J2-005)", () => {
  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: success and danger badges use the text tokens, at 12",
    async (scheme, tokens) => {
      mockScheme = scheme;
      await render(
        <>
          <Badge label="Đã duyệt" tone="success" />
          <Badge label="Quá hạn" tone="danger" />
        </>,
      );
      // Class names resolve to the scheme's CSS variables (global.css, kept equal to
      // tokens.ts by the sync test); Jest keeps the class names.
      const success = String(screen.getByText("Đã duyệt").props.className);
      const danger = String(screen.getByText("Quá hạn").props.className);
      expect(success).toContain("text-positive-ink");
      expect(danger).toContain("text-negative-ink");
      expect(success).toContain("text-[12px]");
      expect(tokens.positiveInk).not.toBe(tokens.positive);
    },
  );

  it("an eyebrow label is written as given (no forced capitals, no tracking), at 13", async () => {
    await render(
      <>
        <Eyebrow>Mã SMS</Eyebrow>
        <SectionLink label="Xem tất cả" onPress={() => undefined} />
      </>,
    );
    const eyebrow = String(screen.getByText("Mã SMS").props.className);
    expect(eyebrow).not.toContain("uppercase");
    expect(eyebrow).not.toMatch(/tracking-/);
    expect(eyebrow).toContain("text-[13px]");
    // `text-xs` drew 10.5 sp on a phone (rem 14).
    const link = String(screen.getByText("Xem tất cả ›").props.className);
    expect(link).not.toContain("text-xs");
    expect(link).toContain("text-[13px]");
  });
});

describe("input (design spec §1.1, L8)", () => {
  it("has a lineStrong edge, radius 12, 16 sp text, a muted placeholder and at least 48 dp", async () => {
    await render(
      <>
        <Input label="Tên" placeholder="Nhập tên" testID="field" />
        <SearchInput placeholder="Tìm" testID="search" />
      </>,
    );
    for (const id of ["field", "search"]) {
      const field = screen.getByTestId(id);
      const classes = String(field.props.className);
      expect(classes).toContain("border-line-strong");
      expect(classes).toContain("rounded-[12px]");
      expect(classes).toContain("text-[16px]");
      expect(classes).toContain("min-h-[48px]");
      // No fixed rem height (`h-12` drew 42 dp on a phone).
      expect(classes).not.toMatch(/(^|\s)h-12(\s|$)/);
      expect(field.props.placeholderTextColor).toBe(LIGHT.muted);
    }
  });

  it("an error turns the edge to danger and says it in danger text at 13", async () => {
    await render(<Input label="Tên" error="Bắt buộc" testID="field" />);
    expect(String(screen.getByTestId("field").props.className)).toContain(
      "border-negative",
    );
    const error = String(screen.getByText("Bắt buộc").props.className);
    expect(error).toContain("text-negative-ink");
    expect(error).toContain("text-[13px]");
  });
});

describe("sheet (design spec §3.4)", () => {
  it.each([
    ["light", LIGHT],
    ["dark", DARK],
  ] as const)(
    "%s: top radius 16, a 36 × 5 lineStrong handle at 60 %, an 18 / 600 title",
    async (scheme, tokens) => {
      mockScheme = scheme;
      await render(
        <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
          <Sheet title="Thêm chi phí">
            <></>
          </Sheet>
        </SafeAreaProvider>,
      );
      expect(mockSheetProps.backgroundStyle).toMatchObject({
        borderRadius: 16,
        backgroundColor: tokens.paper,
      });
      expect(mockSheetProps.handleIndicatorStyle).toMatchObject({
        width: 36,
        height: 5,
        backgroundColor: tokens.lineStrong,
        opacity: 0.6,
      });
      const title = screen.getByTestId("sheet-title");
      expect(title).toHaveTextContent("Thêm chi phí");
      expect(title.props.accessibilityRole).toBe("header");
      expect(flat(title)).toMatchObject({
        fontSize: 18,
        fontFamily: "Inter_600SemiBold",
        color: tokens.ink,
      });
    },
  );
});
