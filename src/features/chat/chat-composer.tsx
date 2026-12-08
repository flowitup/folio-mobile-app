import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/ui/icon";
import { showToast } from "@/components/ui/toast";
import { VoiceNotePlayer } from "@/features/chat/chat-voice-note";
import { useVoiceRecorder } from "@/features/chat/use-voice-recorder";
import {
  MAX_RECORDING_MS,
  formatClock,
  voiceNoteFilename,
} from "@/lib/chat/voice-note";
import { captureImage, pickImages } from "@/lib/files/pick";
import type { PickedFile } from "@/lib/files/pick";
import { useChatColors } from "@/features/chat/chat-colors";
import { CHAT_MAX_BODY_LENGTH } from "@/features/chat/chat-api";
import { useTokens } from "@/theme/tokens";

type Props = {
  /** No channel resolved yet: the composer renders but refuses to send. */
  disabled: boolean;
  sending: boolean;
  /** Rejects on an API error (already toasted); the draft survives so it can be sent again. */
  onSend: (message: { body: string; file: PickedFile | null }) => Promise<void>;
  /** Leads with the camera (filled, left) and follows with the library picker; the default is
   * library-first. */
  primaryCamera?: boolean;
  /** Text typed earlier in this conversation and not sent (kept per channel by the screen). */
  initialDraft?: string;
  /** Called on every keystroke so the screen can keep the unsent text of each conversation. */
  onDraftChange?: (text: string) => void;
};

/** Below this many characters left, the composer shows how many remain. */
const COUNTER_FROM = 200;

/**
 * Chat composer: attachment preview, text field, photo library / camera, microphone and send.
 *
 * A message carries at most one attachment, so a recording and a photo are the same slot —
 * picking one replaces the other. A recording is reviewed before it goes out: the mic button
 * starts it, the stop button ends it, and the take then sits above the field with a player and
 * a delete button until the reader presses send.
 */
export function ChatComposer({
  disabled,
  sending,
  onSend,
  primaryCamera = false,
  initialDraft = "",
  onDraftChange,
}: Props) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const colors = useChatColors();
  const insets = useSafeAreaInsets();
  const [draft, setDraftState] = useState(initialDraft);
  const setDraft = (next: string | ((current: string) => string)) => {
    setDraftState((current) => {
      const value = typeof next === "function" ? next(current) : next;
      if (value !== current) onDraftChange?.(value);
      return value;
    });
  };
  const remaining = CHAT_MAX_BODY_LENGTH - draft.length;
  const [file, setFile] = useState<PickedFile | null>(null);
  // The cap ends a long recording on its own; say why rather than letting it stop silently.
  const voice = useVoiceRecorder(() =>
    showToast(
      t("chat.recordingMaxReached", {
        minutes: Math.round(MAX_RECORDING_MS / 60_000),
      }),
      "info",
    ),
  );

  const canSend =
    !disabled &&
    !sending &&
    !voice.recording &&
    (draft.trim().length > 0 || file !== null || voice.take !== null);

  async function submit() {
    if (!canSend) return;
    const sentTake = voice.take;
    const sentDraft = draft;
    const sentFile = file;
    const attachment: PickedFile | null = sentTake
      ? {
          uri: sentTake.uri,
          name: voiceNoteFilename(),
          // Inert: `uploadMultipart` takes the part's type from the file on disk, not from here.
          mimeType: "audio/m4a",
        }
      : sentFile;
    try {
      await onSend({ body: sentDraft, file: attachment });
      // Clear only what was actually sent: the reader can type or record a new take while the
      // upload is in flight, and clearing blindly would throw that away unsent.
      setDraft((current) => (current === sentDraft ? "" : current));
      setFile((current) => (current === sentFile ? null : current));
      if (sentTake) voice.discard(sentTake);
    } catch {
      // useApiMutation already toasted; keep the draft so it can be sent again.
    }
  }

  async function attach(source: "camera" | "library") {
    const result =
      source === "camera" ? await captureImage() : await pickImages(false);
    if (result.status === "picked" && result.files[0]) {
      voice.discard();
      setFile(result.files[0]);
    } else if (result.status === "denied")
      showToast(t("chat.permissionDenied"), "error");
  }

  async function toggleRecording() {
    if (voice.recording) {
      // A take the device lost is minutes of talking gone; never let that pass in silence.
      if ((await voice.stop()) === "failed")
        showToast(t("chat.recordingLost"), "error");
      return;
    }
    const outcome = await voice.start();
    // The photo only goes once the recording is actually running: a refused microphone must
    // not cost the reader the picture they had already attached.
    if (outcome === "started") setFile(null);
    else if (outcome === "denied")
      showToast(t("chat.microphoneDenied"), "error");
    else showToast(t("chat.recordingFailed"), "error");
  }

  return (
    <>
      {file ? (
        <View className="flex-row items-center gap-2 border-t border-line bg-paper px-4 py-2">
          <Icon name="image" size={16} color={tokens.muted} />
          <Text
            className="flex-1 font-mono-regular text-[11px] text-muted"
            numberOfLines={1}
          >
            {file.name}
          </Text>
          <Pressable
            testID="chat-remove-file"
            onPress={() => setFile(null)}
            hitSlop={8}
          >
            <Icon name="x" size={16} color={tokens.muted} />
          </Pressable>
        </View>
      ) : null}

      {voice.take ? (
        <View
          testID="chat-voice-review"
          className="flex-row items-center gap-2 border-t border-line bg-paper px-4 py-2"
        >
          <VoiceNotePlayer
            uri={voice.take.uri}
            durationMsHint={voice.take.durationMs}
            testID="chat-voice-preview"
          />
          <Pressable
            testID="chat-discard-voice"
            accessibilityRole="button"
            accessibilityLabel={t("chat.discardVoice")}
            onPress={() => voice.discard()}
            hitSlop={8}
            className="h-10 w-10 items-center justify-center active:opacity-70"
          >
            <Icon name="trash-2" size={17} color={tokens.negative} />
          </Pressable>
        </View>
      ) : null}

      {remaining <= COUNTER_FROM && !voice.recording ? (
        <Text
          testID="chat-characters-left"
          className={`bg-card px-4 pt-1.5 text-right font-sans text-[11.5px] ${remaining === 0 ? "text-negative" : "text-muted"}`}
        >
          {t("chat.charactersLeft", { count: remaining })}
        </Text>
      ) : null}
      <View
        className="flex-row items-end gap-1 border-t border-line bg-card px-2 pt-2"
        style={{ paddingBottom: Math.max(insets.bottom, 12) }}
      >
        {voice.recording ? (
          <View
            className="h-[38px] flex-1 flex-row items-center gap-2.5 rounded-full px-3.5"
            style={{ backgroundColor: colors.input }}
          >
            <View className="h-2 w-2 rounded-full bg-negative" />
            <Text className="font-sans text-[13px] text-ink">
              {t("chat.recording")}
            </Text>
            <Text
              testID="chat-recording-clock"
              className="font-mono-regular text-[13px] text-muted"
            >
              {formatClock(voice.elapsedMs)}
            </Text>
          </View>
        ) : (
          <>
            {primaryCamera ? (
              <Pressable
                testID="chat-camera"
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={t("chat.takePhoto")}
                onPress={() => void attach("camera")}
                className="h-10 w-10 items-center justify-center rounded-full bg-ink active:opacity-70"
              >
                <Icon name="camera" size={20} color={tokens.onInk} />
              </Pressable>
            ) : null}
            {/* Wave 7 item 9: the composer's icons are in the app palette (ink; send in
                accentInk, 6.0:1 on the light card, 8.2:1 on the dark one), not Messenger
                blue. The bubbles and the thread's back chevron keep chat-colors.ts. */}
            <Pressable
              testID="chat-attach"
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={t("chat.attachImage")}
              onPress={() => void attach("library")}
              className="h-10 w-10 items-center justify-center rounded-full active:opacity-70"
            >
              <Icon
                testID="chat-attach-icon"
                name="plus"
                size={24}
                color={tokens.ink}
              />
            </Pressable>
            {/* Multi-line (the return key adds a line; the send button sends), growing up to
                about five lines, capped at the API's length. */}
            <TextInput
              testID="chat-input"
              className="min-h-[38px] flex-1 rounded-[19px] px-3.5 py-2 font-sans text-[14.5px] text-ink"
              style={{
                backgroundColor: colors.input,
                maxHeight: 120,
                textAlignVertical: "center",
              }}
              placeholder={t("chat.placeholder")}
              placeholderTextColor={tokens.muted}
              value={draft}
              onChangeText={setDraft}
              editable={!disabled}
              multiline
              maxLength={CHAT_MAX_BODY_LENGTH}
              accessibilityHint={
                remaining <= COUNTER_FROM
                  ? t("chat.charactersLeft", { count: remaining })
                  : undefined
              }
            />
            {!primaryCamera ? (
              <Pressable
                disabled={disabled}
                testID="chat-camera"
                accessibilityRole="button"
                accessibilityLabel={t("chat.takePhoto")}
                onPress={() => void attach("camera")}
                className="h-10 w-10 items-center justify-center active:opacity-70"
              >
                <Icon
                  testID="chat-camera-icon"
                  name="camera"
                  size={22}
                  color={tokens.ink}
                />
              </Pressable>
            ) : null}
          </>
        )}

        <Pressable
          testID="chat-record"
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={t(
            voice.recording ? "chat.stopRecording" : "chat.recordVoice",
          )}
          accessibilityState={{ selected: voice.recording }}
          onPress={() => void toggleRecording()}
          className={`h-10 w-10 items-center justify-center rounded-full active:opacity-70 ${voice.recording ? "bg-negative" : ""}`}
        >
          <Icon
            testID="chat-record-icon"
            name={voice.recording ? "square" : "mic"}
            size={voice.recording ? 16 : 21}
            color={voice.recording ? "#ffffff" : tokens.ink}
          />
        </Pressable>

        <Pressable
          testID="chat-send"
          accessibilityRole="button"
          accessibilityLabel={t("chat.send")}
          disabled={!canSend}
          onPress={() => void submit()}
          className={`h-10 w-10 items-center justify-center rounded-full ${canSend ? "active:opacity-70" : "opacity-40"}`}
        >
          {sending ? (
            <ActivityIndicator color={tokens.accentInk} />
          ) : (
            <Icon
              testID="chat-send-icon"
              name="send"
              size={22}
              color={tokens.accentInk}
            />
          )}
        </Pressable>
      </View>
    </>
  );
}
