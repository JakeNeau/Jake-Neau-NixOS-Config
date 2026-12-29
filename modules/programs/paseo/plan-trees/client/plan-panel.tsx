import {
  type PluginWorkspacePanelProps,
  useComposers,
  useRpc,
  useTabState,
} from "@getpaseo/plugin/client";
import { ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";
import { z } from "zod";
import {
  allowFreeEditsRpc,
  changeRpc,
  createTreeRpc,
  decideRpc,
  FREE_EDIT_MINUTES,
  type Item,
  readRpc,
  type Snapshot,
  type Tree,
  type TreeKind,
} from "../shared/contract.ts";
import { Button, fontSize, TextEditor, type Theme } from "./controls.tsx";
import { Message, type TreeActions, TreeView, whatSummary } from "./tree-view.tsx";

const REFRESH_MS = 2_000;
const SIDE_BY_SIDE_WIDTH = 760;
const KIND_TITLES: Record<TreeKind, string> = { how: "How to build it", what: "What I want" };

const tabSchema = z.object({
  how: z.string().nullable(),
  what: z.string().nullable(),
  /** The tree that a narrow panel shows. */
  shown: z.enum(["how", "what"]),
});

export function PlanPanel(props: PluginWorkspacePanelProps) {
  const [width, setWidth] = useState(0);
  return (
    // React Native Web ignores an onLayout that appears after the first render, so this view stays mounted.
    <View
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={{ flex: 1, backgroundColor: props.theme.colors.surface0 }}
    >
      <Plans {...props} sideBySide={width >= SIDE_BY_SIDE_WIDTH} />
    </View>
  );
}

function Plans({
  theme,
  workspaceId,
  tab,
  sideBySide,
}: PluginWorkspacePanelProps & { sideBySide: boolean }) {
  const [view, setView] = useTabState(tab, tabSchema, { how: null, what: null, shown: "what" });
  const toast = useToast();
  const queries = useQueryClient();
  const [focusedComposer] = useComposers({ focused: true });
  const read = useRpc(readRpc);
  const createTree = useRpc(createTreeRpc);
  const change = useRpc(changeRpc);
  const decide = useRpc(decideRpc);
  const allowFreeEdits = useRpc(allowFreeEditsRpc);

  const queryKey = ["plan-trees", workspaceId];
  const plans = useQuery({
    queryKey,
    queryFn: () => read({ workspaceId }),
    refetchInterval: REFRESH_MS,
  });
  const run = useMutation({
    // Changes to one file must reach the daemon in the order that the user made them.
    scope: { id: `plan-trees-${workspaceId}` },
    mutationFn: (request: () => Promise<{ refusal?: string | null } | void>) => request(),
    onSuccess: (outcome) => {
      if (outcome?.refusal) toast.error(outcome.refusal);
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => queries.invalidateQueries({ queryKey }),
  });
  const { colors } = theme;

  if (!plans.data) {
    return (
      <View style={{ padding: 16 }}>
        <Message theme={theme} color={plans.error ? colors.statusDanger : colors.foregroundMuted}>
          {plans.error ? plans.error.message : "Reading plans…"}
        </Message>
      </View>
    );
  }

  const snapshot = plans.data;
  const open = (kind: TreeKind, file: string) => setView({ ...view, [kind]: file, shown: kind });
  const askInChat = async (tree: Tree, item: Item) => {
    if (!focusedComposer) {
      toast.error("Open this panel in the Explorer beside a chat, then try again.");
      return;
    }
    focusedComposer.insertText(
      `Look into this question from our plan: “${item.text}” (${tree.file}, item ${item.id}). Suggest your findings as its note with plan_trees_change.\n`,
    );
    await focusedComposer.focus();
  };
  const actions: TreeActions = {
    change: (operation) => run.mutate(() => change({ workspaceId, operation })),
    decide: (suggestionId, decision, text) =>
      run.mutate(() => decide({ workspaceId, suggestionId, decision, text })),
    openTree: (file) => open("what", file),
    askInChat: (tree, item) => {
      askInChat(tree, item).catch((error: Error) => toast.error(error.message));
    },
    newItemId,
  };
  const column = (kind: TreeKind) => (
    <TreeColumn
      key={kind}
      theme={theme}
      kind={kind}
      selectedFile={view[kind]}
      snapshot={snapshot}
      actions={actions}
      onOpen={(file) => open(kind, file)}
      onCreate={(title) =>
        run.mutate(async () => open(kind, (await createTree({ workspaceId, kind, title })).file))
      }
    />
  );

  return (
    <>
      <EditPermission
        theme={theme}
        until={snapshot.freeEditUntil}
        suggestionCount={snapshot.suggestions.length}
        onAllow={(minutes) => run.mutate(() => allowFreeEdits({ workspaceId, minutes }))}
      />
      {sideBySide ? (
        <View style={{ flex: 1, flexDirection: "row" }}>
          {column("what")}
          <View style={{ width: 1, backgroundColor: colors.border }} />
          {column("how")}
        </View>
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 12, paddingTop: 10 }}>
            {(["what", "how"] as const).map((kind) => (
              <Button
                key={kind}
                theme={theme}
                label={KIND_TITLES[kind]}
                selected={view.shown === kind}
                onPress={() => setView({ ...view, shown: kind })}
              />
            ))}
          </View>
          {column(view.shown)}
        </>
      )}
    </>
  );
}

function newItemId(): string {
  return Math.random().toString(36).slice(2, 8).padEnd(6, "0");
}

function TreeColumn({
  theme,
  kind,
  selectedFile,
  snapshot,
  actions,
  onOpen,
  onCreate,
}: {
  theme: Theme;
  kind: TreeKind;
  selectedFile: string | null;
  snapshot: Snapshot;
  actions: TreeActions;
  onOpen: (file: string) => void;
  onCreate: (title: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const { colors } = theme;
  const trees = snapshot.trees.filter((tree) => tree.kind === kind);
  const tree = trees.find(({ file }) => file === selectedFile) ?? trees[0];
  const suggestionsIn = (file: string) =>
    snapshot.suggestions.filter(({ operation }) => operation.file === file).length;
  const owner = kind === "what" && tree ? stepThatLinks(snapshot, tree.file) : null;

  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, padding: 12 }}>
        {trees.map((other) => {
          const count = suggestionsIn(other.file);
          const status = kind === "what" ? ` (${whatSummary(other)})` : "";
          return (
            <Button
              key={other.file}
              theme={theme}
              label={`${other.title}${status}${count > 0 ? ` • ${count} suggested` : ""}`}
              selected={other === tree}
              onPress={() => onOpen(other.file)}
            />
          );
        })}
        <Button
          theme={theme}
          icon="Plus"
          label={kind === "what" ? "New What tree" : "New How tree"}
          onPress={() => setCreating(true)}
        />
      </ScrollView>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 32 }}>
        {creating ? (
          <TextEditor
            theme={theme}
            label={kind === "what" ? "What is it about?" : "What are you building?"}
            saveLabel="Create"
            onSave={(title) => {
              onCreate(title);
              setCreating(false);
            }}
            onCancel={() => setCreating(false)}
          />
        ) : null}
        {tree ? (
          <>
            <Text style={{ color: colors.foreground, fontSize: fontSize(theme, "lg"), fontWeight: "600" }}>
              {tree.title}
            </Text>
            {owner ? (
              <Text style={{ color: colors.foregroundMuted, fontSize: fontSize(theme, "sm") }}>
                {`Built by “${owner.step}” in ${owner.plan}`}
              </Text>
            ) : null}
            <TreeView key={tree.file} theme={theme} tree={tree} snapshot={snapshot} actions={actions} />
          </>
        ) : creating ? null : (
          <Message theme={theme} color={colors.foregroundMuted}>
            {kind === "what"
              ? "Start here. A What tree works out what you want and what you still need to look into."
              : "A How tree breaks the work into steps. Each step can link What trees and wait for other steps."}
          </Message>
        )}
      </ScrollView>
    </View>
  );
}

function stepThatLinks(snapshot: Snapshot, file: string): { step: string; plan: string } | null {
  for (const tree of snapshot.trees) {
    const step = tree.items.find((item) => item.whats.includes(file));
    if (step) return { step: step.text, plan: tree.title };
  }
  return null;
}

function EditPermission({
  theme,
  until,
  suggestionCount,
  onAllow,
}: {
  theme: Theme;
  until: string | null;
  suggestionCount: number;
  onAllow: (minutes: 0 | (typeof FREE_EDIT_MINUTES)[number]) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const { colors } = theme;
  const status =
    until === null
      ? suggestionCount === 0
        ? "Agents suggest changes for you to accept."
        : `${suggestionCount} ${suggestionCount === 1 ? "suggestion waits" : "suggestions wait"} for you.`
      : `Agents can edit freely until ${new Date(until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`;
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface1,
      }}
    >
      <Text
        style={{
          flexGrow: 1,
          color: until === null ? colors.foregroundMuted : colors.statusWarning,
          fontSize: fontSize(theme, "sm"),
        }}
      >
        {status}
      </Text>
      {until !== null ? (
        <Button theme={theme} label="Stop" onPress={() => onAllow(0)} />
      ) : choosing ? (
        <>
          {FREE_EDIT_MINUTES.map((minutes) => (
            <Button
              key={minutes}
              theme={theme}
              label={minutes < 60 ? `${minutes} minutes` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`}
              onPress={() => {
                onAllow(minutes);
                setChoosing(false);
              }}
            />
          ))}
          <Button theme={theme} label="Cancel" onPress={() => setChoosing(false)} />
        </>
      ) : (
        <Button theme={theme} label="Let agents edit freely" onPress={() => setChoosing(true)} />
      )}
    </View>
  );
}
