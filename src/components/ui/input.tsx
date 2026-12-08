import { useMemo, useRef } from "react";
import type { Ref } from "react";
import { Text, TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";

import { Eyebrow } from "@/components/ui/typography";
import { useTokens } from "@/theme/tokens";

type Props = TextInputProps & {
  label?: string;
  error?: string | null;
  hint?: string;
  /** The text field itself, for a form that moves focus here (see `useFocusChain`). */
  ref?: Ref<TextInput>;
  /**
   * Where the return key goes: the key then reads "next" and the keyboard stays up while focus
   * moves on. Without it, a one-line field's key reads "done" (it closes the keyboard, as before).
   */
  onNext?: () => void;
};

/**
 * Text field (design spec §1.1, §1.4, L8): label above, card-coloured field at least 48 high, a
 * 1 px `lineStrong` edge (a control's edge is at least 3:1; `line-2` was not), radius 12, 16 sp
 * text, `muted` placeholder. Sizes are in px: rem classes draw 14/16 of their size on a phone.
 */
export function Input({
  label,
  error,
  hint,
  className,
  multiline,
  onNext,
  ...rest
}: Props & { className?: string }) {
  const tokens = useTokens();
  const { onSubmitEditing } = rest;
  return (
    <View className="mb-4">
      {label ? <Eyebrow className="mb-1.5">{label}</Eyebrow> : null}
      <TextInput
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        placeholderTextColor={tokens.muted}
        className={`rounded-[12px] border bg-card px-[14px] font-sans text-[16px] text-ink ${error ? "border-negative" : "border-line-strong"} ${multiline ? "min-h-[96px] py-[12px]" : "min-h-[48px]"} ${className ?? ""}`}
        // A multiline field keeps its return key for new lines.
        returnKeyType={multiline ? undefined : onNext ? "next" : "done"}
        submitBehavior={onNext && !multiline ? "submit" : undefined}
        {...rest}
        onSubmitEditing={
          onNext
            ? (event) => {
                onSubmitEditing?.(event);
                onNext();
              }
            : onSubmitEditing
        }
        // The eyebrow above is a separate Text: name the field with it so screen readers say
        // more than "text field".
        accessibilityLabel={rest.accessibilityLabel ?? label}
      />
      {error ? (
        <Text className="mt-[4px] font-sans text-[13px] leading-[18px] text-negative-ink">
          {error}
        </Text>
      ) : hint ? (
        <Text className="mt-[4px] font-sans text-[13px] leading-[18px] text-muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function Textarea(props: Props & { className?: string }) {
  return <Input multiline numberOfLines={4} {...props} />;
}

/**
 * Return-key order across a form's text fields: `field(key)` is the `ref` of an `Input`, and
 * `focus(key)` moves the cursor there, so a field reads `onNext={() => chain.focus("next-key")}`.
 * Fields that come and go (one per line of a list) simply leave the chain when they unmount.
 */
export function useFocusChain() {
  const fields = useRef(new Map<string, TextInput>());
  return useMemo(
    () => ({
      field: (key: string) => (input: TextInput | null) => {
        if (input) fields.current.set(key, input);
        else fields.current.delete(key);
      },
      focus: (key: string) => fields.current.get(key)?.focus(),
    }),
    [],
  );
}

/**
 * Search / filter field laid out in a row or above a list: the same look as `Input` (app font,
 * `muted` placeholder, `lineStrong` edge, card background, at least 48) without the label and
 * the bottom margin, so the caller places it with `className` (`flex-1`, `mb-3`…).
 */
export function SearchInput({
  className,
  ...rest
}: TextInputProps & { className?: string }) {
  const tokens = useTokens();
  return (
    <TextInput
      placeholderTextColor={tokens.muted}
      className={`min-h-[48px] rounded-[12px] border border-line-strong bg-card px-[14px] font-sans text-[16px] text-ink ${className ?? ""}`}
      {...rest}
    />
  );
}
