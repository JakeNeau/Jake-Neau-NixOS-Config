import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { Item, ItemKind, Operation, Snapshot, Tree } from "../shared/contract.ts";
import { Button, fontSize, TextEditor, type Theme } from "./controls.tsx";
import { LinkPicker } from "./link-picker.tsx";
import {
  buildRows,
  describeChange,
  destinations,
  editableText,
  KIND_NAMES,
  type PendingSuggestion,
} from "./rows.ts";

const INDENT = 18;
const WHAT_KINDS: readonly ItemKind[] = ["want", "question", "excluded"];

/** Leaves the file and new item IDs to the panel. */
export interface TreeActions {
  change: (operation: Operation) => void;
  decide: (suggestionId: string, decision: "accept" | "reject", text?: string) => void;
  openTree: (file: string) => void;
  askInChat: (tree: Tree, item: Item) => void;
  newItemId: () => string;
}

type Editing =
  | { readonly field: "text" | "answer" | "note"; readonly id: string }
  | { readonly field: "add"; readonly parentId: string | null; readonly index?: number };

export function TreeView({
  theme,
  tree,
  snapshot,
  actions,
}: {
  theme: Theme;
  tree: Tree;
  snapshot: Snapshot;
  actions: TreeActions;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const { colors } = theme;

  if (tree.problem !== null) {
    return (
      <Message theme={theme} color={colors.statusDanger}>
        {`plans/${tree.file} cannot be read, so it stays unchanged. ${tree.problem}`}
      </Message>
    );
  }

  const { rows, outdated } = buildRows(tree, snapshot.suggestions, collapsed);
  const stopEditing = () => setEditing(null);
  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const startAdding = (parentId: string | null, index?: number) => {
    if (parentId !== null && collapsed.has(parentId)) toggle(parentId);
    setEditing({ field: "add", parentId, index });
  };
  const add = (text: string) => {
    if (editing?.field !== "add") return;
    const { parentId, index } = editing;
    actions.change({
      type: "add",
      file: tree.file,
      id: actions.newItemId(),
      parentId,
      index,
      kind: kindOfNewItem(tree, text),
      text,
    });
    if (index !== undefined) setEditing({ ...editing, index: index + 1 });
  };
  const newItemLabel = tree.kind === "how" ? "New step" : "New want, or a question that ends with ?";
  const addEditor = (
    <TextEditor theme={theme} label={newItemLabel} saveLabel="Add" onSave={add} onCancel={stopEditing} />
  );

  return (
    <View style={{ gap: 2 }}>
      {outdated.map((suggestion) => (
        <SuggestionCard
          key={suggestion.id}
          theme={theme}
          suggestion={suggestion}
          description={describeChange(suggestion.operation, tree, snapshot.trees)}
          onDecide={actions.decide}
        />
      ))}
      {rows.length === 0 && editing === null ? (
        <Message theme={theme} color={colors.foregroundMuted}>
          {tree.kind === "how"
            ? "Add the first step. Then link the What trees that it delivers."
            : "Add something you want, or a question you need to look into."}
        </Message>
      ) : null}
      {rows.map((row) => {
        if (row.type === "addition") {
          return (
            <View key={row.suggestion.id} style={{ paddingLeft: row.depth * INDENT }}>
              <SuggestionCard
                theme={theme}
                suggestion={row.suggestion}
                description={`${newKindLabel(row.suggestion.operation)}: ${describeChange(row.suggestion.operation, tree, snapshot.trees)}`}
                onDecide={actions.decide}
              />
            </View>
          );
        }
        const { item, depth, hasChildren } = row;
        const selected = selectedId === item.id;
        const editedField =
          editing !== null && editing.field !== "add" && editing.id === item.id ? editing.field : null;
        return (
          <View key={item.id} style={{ paddingLeft: depth * INDENT }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 6,
                paddingVertical: 5,
                paddingHorizontal: 4,
                borderRadius: 6,
                backgroundColor: selected ? colors.surface2 : undefined,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${collapsed.has(item.id) ? "Expand" : "Collapse"} ${item.text}`}
                disabled={!hasChildren}
                onPress={() => toggle(item.id)}
                hitSlop={6}
                style={{ width: 16, paddingTop: 2, opacity: hasChildren ? 1 : 0 }}
              >
                <Icon
                  name={collapsed.has(item.id) ? "ChevronRight" : "ChevronDown"}
                  size={14}
                  color={colors.foregroundMuted}
                />
              </Pressable>
              <Marker theme={theme} tree={tree} item={item} actions={actions} />
              <Pressable
                accessibilityRole="button"
                aria-selected={selected}
                accessibilityLabel={`${KIND_NAMES[item.kind]}: ${item.text}`}
                onPress={() => setSelectedId(selected ? null : item.id)}
                style={{ flex: 1, gap: 2 }}
              >
                <ItemText theme={theme} tree={tree} item={item} showReasons={selected} />
              </Pressable>
            </View>

            <View style={{ paddingLeft: 42, gap: 6 }}>
              <LinkedTrees theme={theme} item={item} snapshot={snapshot} onOpen={actions.openTree} />
              {editedField ? (
                <TextEditor
                  key={editedField}
                  theme={theme}
                  label={EDITOR_LABELS[editedField]}
                  initial={item[editedField]}
                  multiline={editedField === "note"}
                  allowEmpty={editedField !== "text"}
                  onSave={(value) => {
                    actions.change({
                      type: "update",
                      file: tree.file,
                      id: item.id,
                      changes: { [editedField]: value },
                    });
                    stopEditing();
                  }}
                  onCancel={stopEditing}
                />
              ) : null}
              {selected && editing === null ? (
                <ItemActions
                  theme={theme}
                  tree={tree}
                  item={item}
                  snapshot={snapshot}
                  actions={actions}
                  onEdit={(field) => setEditing({ field, id: item.id })}
                  onAdd={startAdding}
                />
              ) : null}
              {row.suggestions.map((suggestion) => (
                <SuggestionCard
                  key={suggestion.id}
                  theme={theme}
                  suggestion={suggestion}
                  description={describeChange(suggestion.operation, tree, snapshot.trees)}
                  onDecide={actions.decide}
                />
              ))}
              {editing?.field === "add" && selected ? addEditor : null}
            </View>
          </View>
        );
      })}
      {editing?.field === "add" && selectedId === null ? addEditor : null}
      {editing === null ? (
        <View style={{ flexDirection: "row", paddingTop: 8 }}>
          <Button
            theme={theme}
            icon="Plus"
            label={tree.kind === "how" ? "Add step" : "Add item"}
            onPress={() => {
              setSelectedId(null);
              startAdding(null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const EDITOR_LABELS = { text: "Text", answer: "Answer", note: "Note" } as const;

function kindOfNewItem(tree: Tree, text: string): ItemKind {
  if (tree.kind === "how") return "step";
  return text.endsWith("?") ? "question" : "want";
}

function newKindLabel(operation: Operation): string {
  return operation.type === "add" ? `New ${KIND_NAMES[operation.kind].toLowerCase()}` : "";
}

export function Message({
  theme,
  color,
  children,
}: {
  theme: Theme;
  color: string;
  children: string;
}) {
  return (
    <Text style={{ color, fontSize: fontSize(theme, "base"), paddingVertical: 8 }}>{children}</Text>
  );
}

function Marker({
  theme,
  tree,
  item,
  actions,
}: {
  theme: Theme;
  tree: Tree;
  item: Item;
  actions: TreeActions;
}) {
  const { colors } = theme;
  if (item.kind !== "step") {
    const [name, color] = {
      want: ["Circle", colors.foregroundMuted],
      question:
        item.answer === ""
          ? ["CircleHelp", colors.statusWarning]
          : ["CircleCheck", colors.statusSuccess],
      excluded: ["Ban", colors.foregroundMuted],
    }[item.kind];
    return (
      <View style={{ paddingTop: 2 }}>
        <Icon name={name} size={15} color={color} />
      </View>
    );
  }
  const { state } = tree.steps[item.id];
  const hasSmallerSteps = tree.items.some((child) => child.parentId === item.id);
  const [name, color] = {
    done: ["CircleCheck", colors.statusSuccess],
    waiting: ["Hourglass", colors.statusWarning],
    ready: ["Circle", colors.accent],
  }[state];
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${item.text}, ${state}`}
      aria-checked={item.done}
      disabled={hasSmallerSteps}
      hitSlop={6}
      onPress={() =>
        actions.change({
          type: "update",
          file: tree.file,
          id: item.id,
          changes: { done: !item.done },
        })
      }
      style={{ paddingTop: 2 }}
    >
      <Icon name={name} size={15} color={color} />
    </Pressable>
  );
}

function ItemText({
  theme,
  tree,
  item,
  showReasons,
}: {
  theme: Theme;
  tree: Tree;
  item: Item;
  showReasons: boolean;
}) {
  const { colors } = theme;
  const muted = item.kind === "excluded" || item.done;
  const small = { color: colors.foregroundMuted, fontSize: fontSize(theme, "sm") };
  const reasons = showReasons ? (tree.steps[item.id]?.reasons ?? []) : [];
  return (
    <>
      <Text
        style={{
          color: muted ? colors.foregroundMuted : colors.foreground,
          fontSize: fontSize(theme, "base"),
          textDecorationLine: item.kind === "excluded" ? "line-through" : "none",
        }}
      >
        {item.text}
      </Text>
      {item.answer === "" ? null : (
        <Text style={{ color: colors.statusSuccess, fontSize: fontSize(theme, "base") }}>
          {item.answer}
        </Text>
      )}
      {item.note === "" ? null : <Text style={small}>{item.note}</Text>}
      {reasons.map((reason) => (
        <Text key={reason} style={{ ...small, color: colors.statusWarning }}>
          {reason}
        </Text>
      ))}
    </>
  );
}

function LinkedTrees({
  theme,
  item,
  snapshot,
  onOpen,
}: {
  theme: Theme;
  item: Item;
  snapshot: Snapshot;
  onOpen: (file: string) => void;
}) {
  if (item.whats.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {item.whats.map((file) => {
        const what = snapshot.trees.find((tree) => tree.file === file);
        return (
          <Button
            key={file}
            theme={theme}
            icon="Target"
            label={what ? `${what.title} (${whatSummary(what)})` : `${file} (missing)`}
            disabled={!what}
            onPress={() => onOpen(file)}
          />
        );
      })}
    </View>
  );
}

export function whatSummary(tree: Tree): string {
  if (tree.problem !== null) return "cannot be read";
  if (tree.settled) return "settled";
  if (tree.openQuestions === 0) return "empty";
  return `${tree.openQuestions} open`;
}

function ItemActions({
  theme,
  tree,
  item,
  snapshot,
  actions,
  onEdit,
  onAdd,
}: {
  theme: Theme;
  tree: Tree;
  item: Item;
  snapshot: Snapshot;
  actions: TreeActions;
  onEdit: (field: "text" | "answer" | "note") => void;
  onAdd: (parentId: string | null, index?: number) => void;
}) {
  const [picking, setPicking] = useState<"whats" | "waits" | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const moves = destinations(tree.items, item.id);
  const siblings = tree.items.filter((other) => other.parentId === item.parentId);
  const hasChildren = tree.items.some((other) => other.parentId === item.id);
  const button = { theme };
  const update = (changes: Extract<Operation, { type: "update" }>["changes"]) =>
    actions.change({ type: "update", file: tree.file, id: item.id, changes });

  return (
    <View style={{ gap: 6, paddingBottom: 6 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Button {...button} icon="Plus" label="Inside" onPress={() => onAdd(item.id)} />
        <Button
          {...button}
          icon="Plus"
          label="Below"
          onPress={() => onAdd(item.parentId, siblings.indexOf(item) + 1)}
        />
        <Button {...button} label="Edit" onPress={() => onEdit("text")} />
        <Button {...button} label="Note" onPress={() => onEdit("note")} />
        {item.kind === "question" ? (
          <>
            <Button {...button} label="Answer" tone="primary" onPress={() => onEdit("answer")} />
            <Button {...button} label="Ask in chat" onPress={() => actions.askInChat(tree, item)} />
          </>
        ) : null}
        {item.kind === "step" ? (
          <>
            <Button {...button} label="Link What tree" onPress={() => setPicking("whats")} />
            <Button {...button} label="Waits for" onPress={() => setPicking("waits")} />
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {(
          [
            ["up", "ArrowUp", "Move up"],
            ["down", "ArrowDown", "Move down"],
            ["out", "ArrowLeft", "Move out one level"],
            ["in", "ArrowRight", "Move into the item above"],
          ] as const
        ).map(([direction, icon, label]) => {
          const destination = moves[direction];
          return (
            <Button
              key={direction}
              {...button}
              icon={icon}
              label={label}
              hideLabel
              disabled={!destination}
              onPress={() =>
                destination &&
                actions.change({ type: "move", file: tree.file, id: item.id, ...destination })
              }
            />
          );
        })}
        {item.kind === "step"
          ? null
          : WHAT_KINDS.map((kind) => (
              <Button
                key={kind}
                {...button}
                label={KIND_NAMES[kind]}
                selected={item.kind === kind}
                onPress={() => update({ kind })}
              />
            ))}
        <Button
          {...button}
          tone="danger"
          label={confirmingDelete ? "Delete with everything inside" : "Delete"}
          onPress={() => {
            if (hasChildren && !confirmingDelete) setConfirmingDelete(true);
            else actions.change({ type: "remove", file: tree.file, id: item.id });
          }}
        />
      </View>
      <LinkPicker
        theme={theme}
        open={picking !== null}
        title={picking === "whats" ? "Link What trees" : "Wait for these steps"}
        empty={picking === "whats" ? "Create a What tree first." : "There is no other step."}
        options={
          picking === "whats"
            ? snapshot.trees
                .filter((other) => other.kind === "what")
                .map((other) => ({ id: other.file, label: other.title, detail: whatSummary(other) }))
            : tree.items
                .filter((other) => other.id !== item.id)
                .map((other) => ({
                  id: other.id,
                  label: other.text,
                  detail: tree.steps[other.id]?.state ?? "",
                }))
        }
        selected={picking === "whats" ? item.whats : item.waits}
        onChange={(ids) => update(picking === "whats" ? { whats: ids } : { waits: ids })}
        onClose={() => setPicking(null)}
      />
    </View>
  );
}

function SuggestionCard({
  theme,
  suggestion,
  description,
  onDecide,
}: {
  theme: Theme;
  suggestion: PendingSuggestion;
  description: string;
  onDecide: TreeActions["decide"];
}) {
  const [editing, setEditing] = useState(false);
  const { colors } = theme;
  const text = editableText(suggestion.operation);
  const small = { color: colors.foregroundMuted, fontSize: fontSize(theme, "sm") };
  return (
    <View
      style={{
        gap: 6,
        marginVertical: 3,
        padding: 8,
        borderRadius: 6,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: colors.accent,
        backgroundColor: colors.surface1,
      }}
    >
      <Text style={small}>{`Suggested by ${suggestion.author}`}</Text>
      {editing && text !== null ? (
        <TextEditor
          theme={theme}
          label="Suggested wording"
          initial={text}
          saveLabel="Accept"
          multiline
          onSave={(wording) => onDecide(suggestion.id, "accept", wording)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <Text style={{ color: colors.foreground, fontSize: fontSize(theme, "base") }}>
            {description}
          </Text>
          {suggestion.problem === null ? null : (
            <Text style={{ ...small, color: colors.statusWarning }}>
              {`No longer applies. ${suggestion.problem}`}
            </Text>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {suggestion.problem === null ? (
              <Button
                theme={theme}
                label="Accept"
                tone="primary"
                onPress={() => onDecide(suggestion.id, "accept")}
              />
            ) : null}
            {suggestion.problem === null && text !== null ? (
              <Button theme={theme} label="Edit" onPress={() => setEditing(true)} />
            ) : null}
            <Button theme={theme} label="Reject" onPress={() => onDecide(suggestion.id, "reject")} />
          </View>
        </>
      )}
    </View>
  );
}
