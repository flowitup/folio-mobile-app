/**
 * Wave 7, item 9 (the Mac's iOS round 3, note 7): the chat composer's icons were Messenger blue
 * (#0084ff, close to the iOS system blue), off the app palette. They are now `ink` ("+", camera,
 * mic) and `accentInk` (send and its spinner), in light and in dark. The recording stop square
 * stays white on its red disc. The bubbles keep chat-colors.ts (not in this file).
 */
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { Metrics } from "react-native-safe-area-context";

import { ChatComposer } from "@/features/chat/chat-composer";
import i18n from "@/i18n";
import { DARK, LIGHT } from "@/theme/tokens";

let mockScheme: "light" | "dark" = "light";
jest.mock("nativewind", () => ({
  ...jest.requireActual("nativewind"),
  useColorScheme: () => ({ colorScheme: mockScheme }),
}));
jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  AudioModule: {
    requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  },
  setAudioModeAsync: jest.fn(async () => undefined),
  useAudioRecorder: () => ({
    isRecording: false,
    uri: null,
    prepareToRecordAsync: jest.fn(async () => undefined),
    record: jest.fn(),
    stop: jest.fn(async () => undefined),
  }),
  useAudioRecorderState: () => ({ isRecording: false, durationMillis: 0 }),
  useAudioPlayer: () => ({
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(),
  }),
  useAudioPlayerStatus: () => ({
    isLoaded: true,
    playing: false,
    currentTime: 0,
    duration: 0,
    didJustFinish: false,
  }),
}));
jest.mock("@/components/ui/toast", () => ({ showToast: jest.fn() }));
jest.mock("@/lib/files/pick", () => ({
  pickImages: jest.fn(async () => ({ status: "canceled" })),
  captureImage: jest.fn(async () => ({ status: "canceled" })),
}));

const SAFE_AREA_METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const MESSENGER_BLUE = "#0084ff";

const color = (testID: string) =>
  (
    StyleSheet.flatten(screen.getByTestId(testID).props.style) as {
      color?: string;
    }
  ).color;

async function renderComposer() {
  await i18n.changeLanguage("vi");
  await render(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <ChatComposer disabled={false} sending={false} onSend={jest.fn()} />
    </SafeAreaProvider>,
  );
}

afterEach(() => {
  mockScheme = "light";
});

it.each([
  ["light", LIGHT],
  ["dark", DARK],
] as const)(
  "%s: '+', camera and mic are ink, send is accentInk, nothing is Messenger blue",
  async (scheme, palette) => {
    mockScheme = scheme;
    await renderComposer();

    expect(color("chat-attach-icon")).toBe(palette.ink);
    expect(color("chat-camera-icon")).toBe(palette.ink);
    expect(color("chat-record-icon")).toBe(palette.ink);
    expect(color("chat-send-icon")).toBe(palette.accentInk);
    for (const id of [
      "chat-attach-icon",
      "chat-camera-icon",
      "chat-record-icon",
      "chat-send-icon",
    ]) {
      expect(color(id)?.toLowerCase()).not.toBe(MESSENGER_BLUE);
    }
  },
);
