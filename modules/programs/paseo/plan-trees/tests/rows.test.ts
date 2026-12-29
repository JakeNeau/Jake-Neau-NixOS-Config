import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRows, destinations, type PendingSuggestion } from "../client/rows.ts";
import { parseTree } from "../server/markdown.ts";
import type { Operation, Tree } from "../shared/contract.ts";

function whatTree(source: string): Tree {
  const { file, kind, title, items } = parseTree("meals.what.md", source);
  return { file, kind, title, items: [...items], openQuestions: 0, settled: true, steps: {}, problem: null };
}

function pending(id: string, operation: Operation, problem: string | null = null): PendingSuggestion {
  return { id, operation, problem, author: "Planner", createdAt: "2026-01-01T12:00:00Z" };
}

test("a suggested item and its suggested child appear below the existing siblings", () => {
  const tree = whatTree("# Meals\n\n- Lunch ^aaaaaa\n  - Soup ^bbbbbb\n- Dinner ^cccccc\n");
  const suggestions = [
    pending("s1", { type: "add", file: "meals.what.md", id: "dddddd", parentId: "aaaaaa", kind: "want", text: "Salad" }),
    pending("s2", { type: "add", file: "meals.what.md", id: "eeeeee", parentId: "dddddd", kind: "want", text: "Dressing" }),
  ];

  const { rows } = buildRows(tree, suggestions, new Set());

  const shown = rows.map((row) => [row.depth, row.type === "item" ? row.item.text : row.suggestion.id]);
  assert.deepEqual(shown, [
    [0, "Lunch"],
    [1, "Soup"],
    [1, "s1"],
    [2, "s2"],
    [0, "Dinner"],
  ]);
});

test("a collapsed item hides its contents", () => {
  const tree = whatTree("# Meals\n\n- Lunch ^aaaaaa\n  - Soup ^bbbbbb\n");

  const { rows } = buildRows(tree, [], new Set(["aaaaaa"]));

  assert.equal(rows.length, 1);
});

test("a suggestion that no longer applies is listed apart from the tree", () => {
  const tree = whatTree("# Meals\n");
  const suggestion = pending("s1", { type: "remove", file: "meals.what.md", id: "aaaaaa" }, "No such item.");

  const { rows, outdated } = buildRows(tree, [suggestion], new Set());

  assert.deepEqual(rows, []);
  assert.deepEqual(outdated, [suggestion]);
});

test("an item can move past its siblings, into the one above, and out of its parent", () => {
  const { items } = whatTree("# Meals\n\n- Lunch ^aaaaaa\n  - Soup ^bbbbbb\n  - Salad ^cccccc\n- Dinner ^dddddd\n");

  const result = destinations(items, "cccccc");

  assert.deepEqual(result, {
    up: { parentId: "aaaaaa", index: 0 },
    down: null,
    in: { parentId: "bbbbbb", index: 0 },
    out: { parentId: null, index: 1 },
  });
});
