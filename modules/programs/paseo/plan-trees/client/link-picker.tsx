import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { fontSize, type Theme } from "./controls.tsx";

export interface LinkOption {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
}

export function LinkPicker({
  theme,
  open,
  title,
  empty,
  options,
  selected,
  onChange,
  onClose,
}: {
  theme: Theme;
  open: boolean;
  title: string;
  empty: string;
  options: readonly LinkOption[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  onClose: () => void;
}) {
  const { colors } = theme;
  return (
    <Modal title={title} open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Modal.Content contentContainerStyle={{ padding: 16, gap: 4 }}>
        {options.length === 0 ? (
          <Text style={{ color: colors.foregroundMuted, fontSize: fontSize(theme, "base") }}>
            {empty}
          </Text>
        ) : null}
        {options.map(({ id, label, detail }) => {
          const checked = selected.includes(id);
          return (
            <Pressable
              key={id}
              accessibilityRole="checkbox"
              accessibilityLabel={label}
              aria-checked={checked}
              onPress={() =>
                onChange(checked ? selected.filter((other) => other !== id) : [...selected, id])
              }
              style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 }}
            >
              <Icon
                name={checked ? "CircleCheck" : "Circle"}
                size={16}
                color={checked ? colors.accent : colors.foregroundMuted}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.foreground, fontSize: fontSize(theme, "base") }}>
                  {label}
                </Text>
              </View>
              <Text style={{ color: colors.foregroundMuted, fontSize: fontSize(theme, "sm") }}>
                {detail}
              </Text>
            </Pressable>
          );
        })}
      </Modal.Content>
    </Modal>
  );
}
