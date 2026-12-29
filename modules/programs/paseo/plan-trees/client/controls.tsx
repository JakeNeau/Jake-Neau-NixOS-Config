import type { PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

export type Theme = PluginWorkspacePanelProps["theme"];

export function fontSize(theme: Theme, size: "sm" | "base" | "lg"): number {
  return theme.fontSize?.[size] ?? { sm: 12, base: 14, lg: 16 }[size];
}

export function Button({
  theme,
  label,
  icon,
  onPress,
  tone = "plain",
  selected = false,
  disabled = false,
  hideLabel = false,
}: {
  theme: Theme;
  label: string;
  icon?: string;
  onPress: () => void;
  tone?: "plain" | "primary" | "danger";
  selected?: boolean;
  disabled?: boolean;
  /** Keeps the label for screen readers only. */
  hideLabel?: boolean;
}) {
  const { colors } = theme;
  const color =
    tone === "primary" ? colors.accentForeground : tone === "danger" ? colors.statusDanger : colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-selected={selected}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 28,
        paddingHorizontal: 8,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.border,
        backgroundColor: tone === "primary" ? colors.accent : colors.surface2,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {icon ? <Icon name={icon} size={14} color={color} /> : null}
      {hideLabel ? null : (
        <Text numberOfLines={1} style={{ color, fontSize: fontSize(theme, "sm") }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function TextEditor({
  theme,
  label,
  initial = "",
  saveLabel = "Save",
  multiline = false,
  allowEmpty = false,
  onSave,
  onCancel,
}: {
  theme: Theme;
  label: string;
  initial?: string;
  saveLabel?: string;
  multiline?: boolean;
  /** Lets the user clear a value that is optional. */
  allowEmpty?: boolean;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const { colors } = theme;
  const canSave = allowEmpty || text.trim() !== "";
  const save = () => {
    if (!canSave) return;
    onSave(text.trim());
    setText("");
  };
  return (
    <View style={{ gap: 6, paddingVertical: 4 }}>
      <TextInput
        autoFocus
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.foregroundMuted}
        value={text}
        onChangeText={setText}
        multiline={multiline}
        blurOnSubmit={false}
        onSubmitEditing={multiline ? undefined : save}
        onKeyPress={({ nativeEvent }) => {
          if (nativeEvent.key === "Escape") onCancel();
        }}
        style={{
          color: colors.foreground,
          backgroundColor: colors.surface2,
          borderColor: colors.accent,
          borderWidth: 1,
          borderRadius: 6,
          paddingHorizontal: 8,
          paddingVertical: 6,
          minHeight: multiline ? 72 : 32,
          fontSize: fontSize(theme, "base"),
        }}
      />
      <View style={{ flexDirection: "row", gap: 6 }}>
        <Button theme={theme} label={saveLabel} tone="primary" disabled={!canSave} onPress={save} />
        <Button theme={theme} label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}
