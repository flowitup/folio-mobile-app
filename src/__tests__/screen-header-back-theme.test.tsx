import { render, screen } from "@testing-library/react-native";

import { ScreenHeader } from "@/components/ui/screen-header";
import { contrastRatio } from "@/theme/contrast";
import { DARK, LIGHT } from "@/theme/tokens";
import "@/i18n";

/**
 * J1 first look (sprint-4 `design/gate/J1.md` line 63): "in dark mode the back chevron is
 * invisible, #191919 on #121110". The arrow takes its colour from `useTokens()`, the
 * NativeWind colour scheme that also resolves `bg-paper` and `text-ink` on the phones, so on
 * a phone it follows the Appearance setting with the rest of the bar. The picture was taken on
 * the Expo web export with the browser in dark mode and the app's own setting on "Sáng": there
 * the CSS variables follow the browser's `prefers-color-scheme` and the JS colours follow the
 * app's setting (J2's "browseronly" shot shows the same split on the tab bar). This test pins
 * the arrow to the theme in both schemes, so a static colour would fail here.
 */
let mockScheme: "light" | "dark" = "light";
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
}));
jest.mock("expo-router", () => ({
  useRouter: () => ({
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

type HostJson = { type: string; props: Record<string, unknown> };

async function arrowStroke() {
  await render(<ScreenHeader title="Hoàn tiền" back />);
  const svg = screen.getByTestId("header-back")
    .children[0] as unknown as HostJson;
  expect(svg.type).toBe("RNSVGSvgView");
  return svg.props.stroke;
}

describe.each([
  ["light", LIGHT],
  ["dark", DARK],
] as const)("ScreenHeader back arrow, %s scheme", (scheme, palette) => {
  beforeEach(() => {
    mockScheme = scheme;
  });

  it("is drawn in the scheme's ink, readable on the scheme's paper", async () => {
    const stroke = await arrowStroke();
    expect(stroke).toBe(palette.ink);
    // A control's glyph needs 3:1 against its background (WCAG 1.4.11); ink on paper is far above.
    expect(contrastRatio(palette.ink, palette.paper)).toBeGreaterThan(7);
  });
});
