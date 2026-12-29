import type { Item, Operation, Snapshot, Tree } from "../shared/contract.ts";

export type PendingSuggestion = Snapshot["suggestions"][number];

export type Row =
  | {
      readonly type: "item";
      readonly item: Item;
      readonly depth: number;
      readonly hasChildren: boolean;
      /** Suggested changes to this item. */
      readonly suggestions: readonly PendingSuggestion[];
    }
  | { readonly type: "addition"; readonly suggestion: PendingSuggestion; readonly depth: number };

export interface Rows {
  readonly rows: readonly Row[];
  /** Suggestions that no longer apply, so they have no place in the tree. */
  readonly outdated: readonly PendingSuggestion[];
}

export interface Destination {
  readonly parentId: string | null;
  readonly index: number;
}

export type Direction = "up" | "down" | "in" | "out";

export function buildRows(
  tree: Tree,
  suggestions: readonly PendingSuggestion[],
  collapsed: ReadonlySet<string>,
): Rows {
  const own = suggestions.filter(({ operation }) => operation.file === tree.file);
  const applicable = own.filter(({ problem }) => problem === null);
  const additionsTo = (parentId: string | null) =>
    applicable.filter(({ operation }) => operation.type === "add" && operation.parentId === parentId);

  const within = (parentId: string | null, depth: number): Row[] => [
    ...tree.items
      .filter((item) => item.parentId === parentId)
      .flatMap((item): Row[] => {
        const hasChildren =
          tree.items.some((child) => child.parentId === item.id) || additionsTo(item.id).length > 0;
        return [
          {
            type: "item",
            item,
            depth,
            hasChildren,
            suggestions: applicable.filter(
              ({ operation }) => operation.type !== "add" && operation.id === item.id,
            ),
          },
          ...(collapsed.has(item.id) ? [] : within(item.id, depth + 1)),
        ];
      }),
    ...additionsTo(parentId).flatMap((suggestion): Row[] => [
      { type: "addition", suggestion, depth },
      ...within(suggestion.operation.id, depth + 1),
    ]),
  ];

  return { rows: within(null, 0), outdated: own.filter(({ problem }) => problem !== null) };
}

export function destinations(
  items: readonly Item[],
  id: string,
): Record<Direction, Destination | null> {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) return { up: null, down: null, in: null, out: null };
  const siblingsIn = (parentId: string | null) => items.filter((other) => other.parentId === parentId);
  const siblings = siblingsIn(item.parentId);
  const index = siblings.indexOf(item);
  const parent = items.find((candidate) => candidate.id === item.parentId);
  return {
    up: index > 0 ? { parentId: item.parentId, index: index - 1 } : null,
    down: index < siblings.length - 1 ? { parentId: item.parentId, index: index + 1 } : null,
    in:
      index > 0
        ? { parentId: siblings[index - 1].id, index: siblingsIn(siblings[index - 1].id).length }
        : null,
    out: parent
      ? { parentId: parent.parentId, index: siblingsIn(parent.parentId).indexOf(parent) + 1 }
      : null,
  };
}

/** Says what a suggested change does to its item. */
export function describeChange(operation: Operation, tree: Tree, trees: readonly Tree[]): string {
  const itemText = (id: string) => tree.items.find((item) => item.id === id)?.text ?? id;
  switch (operation.type) {
    case "add":
      return operation.text;
    case "remove":
      return "Remove this and everything inside it";
    case "move":
      return operation.parentId === null
        ? "Move to the top level"
        : `Move inside “${itemText(operation.parentId)}”`;
    case "update": {
      const { text, answer, note, kind, whats, waits, done } = operation.changes;
      const titles = whats?.map((file) => trees.find((other) => other.file === file)?.title ?? file);
      return [
        ...(text === undefined ? [] : [`Reword: ${text}`]),
        ...(answer === undefined ? [] : [answer === "" ? "Reopen the question" : `Answer: ${answer}`]),
        ...(note === undefined ? [] : [note === "" ? "Remove the note" : `Note: ${note}`]),
        ...(kind === undefined ? [] : [`Change to: ${KIND_NAMES[kind]}`]),
        ...(titles === undefined ? [] : [titles.length === 0 ? "Unlink every What tree" : `Link: ${titles.join(", ")}`]),
        ...(waits === undefined
          ? []
          : [waits.length === 0 ? "Wait for nothing" : `Wait for: ${waits.map(itemText).join(", ")}`]),
        ...(done === undefined ? [] : [done ? "Mark done" : "Mark not done"]),
      ].join("\n");
    }
  }
}

export const KIND_NAMES: Record<Item["kind"], string> = {
  want: "Want",
  question: "Question",
  excluded: "Not included",
  step: "Step",
};

/** The wording that the user can edit before accepting, or null when there is none. */
export function editableText(operation: Operation): string | null {
  if (operation.type === "add") return operation.text;
  if (operation.type !== "update") return null;
  const { text, answer, note } = operation.changes;
  return text ?? answer ?? note ?? null;
}
