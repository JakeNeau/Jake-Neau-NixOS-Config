import assert from "node:assert/strict";
import { test } from "node:test";
import { type Document, parseTree, renderTree, UnreadableTree } from "../server/markdown.ts";
import { applyOperation, RejectedChange } from "../server/operations.ts";
import { isSettled, openQuestions, stepStatuses } from "../server/status.ts";

function project(...documents: Document[]): Map<string, Document> {
  return new Map(documents.map((document) => [document.file, document]));
}

// ------------
// Files
// ------------

test("a What tree survives reading and writing unchanged", () => {
  const source = `# Plan meals

Notes about the feature.

- Works for several people ^a1b2c3
  - Each person has a diet ^d4e5f6
    - [?] What if two diets conflict? ^g7h8i9
      > Most planners pick the stricter diet.
      >
      > Ask a guest.
- [=] How many days ahead? ^j1k2l3
  = Seven
- [-] Order groceries ^m4n5o6
`;

  const result = renderTree(parseTree("meals.what.md", source));

  assert.equal(result, source);
});

test("a How tree survives reading and writing unchanged", () => {
  const source = `# First release

- [x] Save diets ^p7q8r9
  what: profiles.what.md
- [ ] Check conflicts ^s1t2u3
  > Start with allergies.
  what: meals.what.md, guests.what.md
  waits: ^p7q8r9
`;

  const result = renderTree(parseTree("release.how.md", source));

  assert.equal(result, source);
});

test("an item without an ID gets the same ID on every read", () => {
  const source = "# Meals\n\n- Works for several people\n";

  const first = parseTree("meals.what.md", source).items[0].id;
  const second = parseTree("meals.what.md", source).items[0].id;

  assert.match(first, /^[0-9a-f]{6}$/);
  assert.equal(first, second);
});

test("a copied item gets its own ID", () => {
  const source = "# Meals\n\n- Lunch ^aaaaaa\n- Lunch ^aaaaaa\n";

  const { items } = parseTree("meals.what.md", source);

  assert.equal(items[0].id, "aaaaaa");
  assert.notEqual(items[1].id, "aaaaaa");
});

test("text that is not part of a tree makes the file unreadable and names its line", () => {
  const source = "# Meals\n\n- Lunch ^aaaaaa\nA loose paragraph\n";

  assert.throws(
    () => parseTree("meals.what.md", source),
    (error: Error) => error instanceof UnreadableTree && error.message.startsWith("Line 4:"),
  );
});

test("a step marker in a What tree makes the file unreadable", () => {
  const source = "# Meals\n\n- [x] Lunch ^aaaaaa\n";

  assert.throws(() => parseTree("meals.what.md", source), UnreadableTree);
});

test("an item that skips a level makes the file unreadable", () => {
  const source = "# Meals\n\n- Lunch ^aaaaaa\n    - Soup ^bbbbbb\n";

  assert.throws(() => parseTree("meals.what.md", source), UnreadableTree);
});

// ------------
// What trees
// ------------

test("a question inside an item that is not included does not count as open", () => {
  const document = parseTree(
    "meals.what.md",
    "# Meals\n\n- Lunch\n- [-] Groceries\n  - Delivery\n    - [?] Which store?\n",
  );

  assert.equal(openQuestions(document), 0);
  assert.equal(isSettled(document), true);
});

test("an empty What tree is not settled", () => {
  const document = parseTree("meals.what.md", "# Meals\n");

  assert.equal(isSettled(document), false);
});

test("answering a question settles the tree", () => {
  const before = project(parseTree("meals.what.md", "# Meals\n\n- [?] How many days? ^aaaaaa\n"));

  const after = applyOperation(before, {
    type: "update",
    file: "meals.what.md",
    id: "aaaaaa",
    changes: { answer: "Seven" },
  });

  assert.equal(isSettled(after.get("meals.what.md")!), true);
});

test("wording that looks like a marker does not change the item's kind", () => {
  const before = project(parseTree("meals.what.md", "# Meals\n"));

  const after = applyOperation(before, {
    type: "add",
    file: "meals.what.md",
    id: "aaaaaa",
    parentId: null,
    kind: "want",
    text: "[x] Lunch\nand dinner",
  });

  assert.equal(renderTree(after.get("meals.what.md")!), "# Meals\n\n- Lunch and dinner ^aaaaaa\n");
});

// ------------
// Changes
// ------------

test("a new item goes to the requested place among its siblings", () => {
  const before = project(
    parseTree("meals.what.md", "# Meals\n\n- Lunch ^aaaaaa\n  - Soup ^bbbbbb\n- Dinner ^cccccc\n"),
  );

  const after = applyOperation(before, {
    type: "add",
    file: "meals.what.md",
    id: "dddddd",
    parentId: null,
    index: 1,
    kind: "want",
    text: "Snack",
  });

  assert.equal(
    renderTree(after.get("meals.what.md")!),
    "# Meals\n\n- Lunch ^aaaaaa\n  - Soup ^bbbbbb\n- Snack ^dddddd\n- Dinner ^cccccc\n",
  );
});

test("moving an item takes everything inside it along", () => {
  const before = project(
    parseTree("meals.what.md", "# Meals\n\n- Lunch ^aaaaaa\n  - Soup ^bbbbbb\n- Dinner ^cccccc\n"),
  );

  const after = applyOperation(before, {
    type: "move",
    file: "meals.what.md",
    id: "aaaaaa",
    parentId: "cccccc",
    index: 0,
  });

  assert.equal(
    renderTree(after.get("meals.what.md")!),
    "# Meals\n\n- Dinner ^cccccc\n  - Lunch ^aaaaaa\n    - Soup ^bbbbbb\n",
  );
});

test("an item cannot move inside itself", () => {
  const before = project(parseTree("meals.what.md", "# Meals\n\n- Lunch ^aaaaaa\n  - Soup ^bbbbbb\n"));

  assert.throws(
    () =>
      applyOperation(before, {
        type: "move",
        file: "meals.what.md",
        id: "aaaaaa",
        parentId: "bbbbbb",
        index: 0,
      }),
    RejectedChange,
  );
});

test("removing a step removes its contents and the links that wait for them", () => {
  const before = project(
    parseTree(
      "release.how.md",
      "# Release\n\n- [ ] Storage ^aaaaaa\n  - [ ] Table ^bbbbbb\n- [ ] Screen ^cccccc\n  waits: ^bbbbbb\n",
    ),
  );

  const after = applyOperation(before, { type: "remove", file: "release.how.md", id: "aaaaaa" });

  assert.equal(renderTree(after.get("release.how.md")!), "# Release\n\n- [ ] Screen ^cccccc\n");
});

// ------------
// Steps
// ------------

test("a step is done when all its smaller steps are done", () => {
  const before = project(
    parseTree(
      "release.how.md",
      "# Release\n\n- [ ] Storage ^aaaaaa\n  - [x] Table ^bbbbbb\n  - [ ] Backup ^cccccc\n",
    ),
  );

  const after = applyOperation(before, {
    type: "update",
    file: "release.how.md",
    id: "cccccc",
    changes: { done: true },
  });

  assert.equal(after.get("release.how.md")!.items[0].done, true);
});

test("a step waits for an unfinished step in another branch, and so do its smaller steps", () => {
  const how = parseTree(
    "release.how.md",
    "# Release\n\n- [ ] Storage ^aaaaaa\n- [ ] Planner ^bbbbbb\n  waits: ^aaaaaa\n  - [ ] Conflicts ^cccccc\n",
  );

  const statuses = stepStatuses(how, project(how));

  assert.deepEqual(statuses.aaaaaa, { state: "ready", reasons: [] });
  assert.deepEqual(statuses.cccccc, { state: "waiting", reasons: ["Waits for “Storage”"] });
});

test("a step waits until its linked What tree has no open question", () => {
  const how = parseTree("release.how.md", "# Release\n\n- [ ] Planner ^aaaaaa\n  what: meals.what.md\n");
  const what = parseTree("meals.what.md", "# Meals\n\n- [?] How many days?\n");

  const statuses = stepStatuses(how, project(how, what));

  assert.deepEqual(statuses.aaaaaa, { state: "waiting", reasons: ["“Meals” has 1 open question"] });
});

test("two steps cannot wait for each other", () => {
  const before = project(
    parseTree("release.how.md", "# Release\n\n- [ ] Storage ^aaaaaa\n- [ ] Planner ^bbbbbb\n  waits: ^aaaaaa\n"),
  );

  assert.throws(
    () =>
      applyOperation(before, {
        type: "update",
        file: "release.how.md",
        id: "aaaaaa",
        changes: { waits: ["bbbbbb"] },
      }),
    /would wait for itself/,
  );
});

test("a step cannot wait for the step that contains it", () => {
  const before = project(
    parseTree("release.how.md", "# Release\n\n- [ ] Storage ^aaaaaa\n  - [ ] Table ^bbbbbb\n"),
  );

  assert.throws(
    () =>
      applyOperation(before, {
        type: "update",
        file: "release.how.md",
        id: "bbbbbb",
        changes: { waits: ["aaaaaa"] },
      }),
    /would wait for itself/,
  );
});

test("one step can link several What trees", () => {
  const before = project(
    parseTree("release.how.md", "# Release\n\n- [ ] Planner ^aaaaaa\n"),
    parseTree("meals.what.md", "# Meals\n"),
    parseTree("guests.what.md", "# Guests\n"),
  );

  const after = applyOperation(before, {
    type: "update",
    file: "release.how.md",
    id: "aaaaaa",
    changes: { whats: ["meals.what.md", "guests.what.md"] },
  });

  assert.deepEqual(after.get("release.how.md")!.items[0].whats, ["meals.what.md", "guests.what.md"]);
});

test("a What tree cannot belong to two steps", () => {
  const before = project(
    parseTree(
      "release.how.md",
      "# Release\n\n- [ ] Planner ^aaaaaa\n  what: meals.what.md\n- [ ] Groceries ^bbbbbb\n",
    ),
    parseTree("meals.what.md", "# Meals\n"),
  );

  assert.throws(
    () =>
      applyOperation(before, {
        type: "update",
        file: "release.how.md",
        id: "bbbbbb",
        changes: { whats: ["meals.what.md"] },
      }),
    /already belongs to “Planner”/,
  );
});
