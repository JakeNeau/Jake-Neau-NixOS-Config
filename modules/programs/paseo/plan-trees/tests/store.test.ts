import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PlanStore } from "../server/store.ts";

const NOON = new Date("2026-01-01T12:00:00Z");

async function projectWith(files: Record<string, string>) {
  const home = await mkdtemp(join(tmpdir(), "plan-trees-"));
  const root = join(home, "project");
  await mkdir(join(root, "plans"), { recursive: true });
  await Promise.all(
    Object.entries(files).map(([file, content]) => writeFile(join(root, "plans", file), content)),
  );
  const clock = { now: NOON };
  const store = new PlanStore({ stateDirectory: join(home, "state"), home, now: () => clock.now });
  const read = (file: string) => readFile(join(root, "plans", file), "utf8");
  return { root, store, clock, read };
}

// ------------
// Suggestions
// ------------

test("an agent's change waits for the user and leaves the file alone", async () => {
  const { root, store, read } = await projectWith({ "meals.what.md": "# Meals\n" });

  await store.changeAsAgent(root, "Planner", [
    { type: "add", file: "meals.what.md", id: "aaaaaa", parentId: null, kind: "want", text: "Lunch" },
  ]);

  const { suggestions } = await store.snapshot(root);
  assert.equal(await read("meals.what.md"), "# Meals\n");
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].author, "Planner");
});

test("accepting a suggestion with new wording writes that wording", async () => {
  const { root, store, read } = await projectWith({ "meals.what.md": "# Meals\n" });
  await store.changeAsAgent(root, "Planner", [
    { type: "add", file: "meals.what.md", id: "aaaaaa", parentId: null, kind: "want", text: "Lunch" },
  ]);
  const [suggestion] = (await store.snapshot(root)).suggestions;

  await store.decide(root, suggestion.id, "accept", "Lunch for two");

  assert.equal(await read("meals.what.md"), "# Meals\n\n- Lunch for two ^aaaaaa\n");
  assert.deepEqual((await store.snapshot(root)).suggestions, []);
});

test("accepting a suggested child also accepts its suggested parent", async () => {
  const { root, store, read } = await projectWith({ "meals.what.md": "# Meals\n" });
  await store.changeAsAgent(root, "Planner", [
    { type: "add", file: "meals.what.md", id: "aaaaaa", parentId: null, kind: "want", text: "Lunch" },
    { type: "add", file: "meals.what.md", id: "bbbbbb", parentId: "aaaaaa", kind: "want", text: "Soup" },
  ]);
  const [, child] = (await store.snapshot(root)).suggestions;

  await store.decide(root, child.id, "accept");

  assert.equal(await read("meals.what.md"), "# Meals\n\n- Lunch ^aaaaaa\n  - Soup ^bbbbbb\n");
});

test("rejecting a suggested parent also rejects its suggested child", async () => {
  const { root, store, read } = await projectWith({ "meals.what.md": "# Meals\n" });
  await store.changeAsAgent(root, "Planner", [
    { type: "add", file: "meals.what.md", id: "aaaaaa", parentId: null, kind: "want", text: "Lunch" },
    { type: "add", file: "meals.what.md", id: "bbbbbb", parentId: "aaaaaa", kind: "want", text: "Soup" },
  ]);
  const [parent] = (await store.snapshot(root)).suggestions;

  await store.decide(root, parent.id, "reject");

  assert.deepEqual((await store.snapshot(root)).suggestions, []);
  assert.equal(await read("meals.what.md"), "# Meals\n");
});

test("a suggestion for an item that the user removed says why it no longer applies", async () => {
  const { root, store } = await projectWith({ "meals.what.md": "# Meals\n\n- Lunch ^aaaaaa\n" });
  await store.changeAsAgent(root, "Planner", [
    { type: "update", file: "meals.what.md", id: "aaaaaa", changes: { text: "Brunch" } },
  ]);

  await store.changeAsUser(root, { type: "remove", file: "meals.what.md", id: "aaaaaa" });

  const [suggestion] = (await store.snapshot(root)).suggestions;
  assert.equal(suggestion.problem, "No item has the ID aaaaaa.");
});

test("one invalid change rejects the agent's whole submission", async () => {
  const { root, store } = await projectWith({ "meals.what.md": "# Meals\n" });

  const submission = store.changeAsAgent(root, "Planner", [
    { type: "add", file: "meals.what.md", id: "aaaaaa", parentId: null, kind: "want", text: "Lunch" },
    { type: "add", file: "meals.what.md", id: "bbbbbb", parentId: "zzzzzz", kind: "want", text: "Soup" },
  ]);

  await assert.rejects(submission, /No item has the ID zzzzzz/);
  assert.deepEqual((await store.snapshot(root)).suggestions, []);
});

// ------------
// Direct changes
// ------------

test("an agent marks a ready step done without approval", async () => {
  const { root, store, read } = await projectWith({
    "release.how.md": "# Release\n\n- [ ] Storage ^aaaaaa\n",
  });

  await store.changeAsAgent(root, "Builder", [
    { type: "update", file: "release.how.md", id: "aaaaaa", changes: { done: true } },
  ]);

  assert.equal(await read("release.how.md"), "# Release\n\n- [x] Storage ^aaaaaa\n");
});

test("an agent cannot mark a waiting step done", async () => {
  const { root, store } = await projectWith({
    "release.how.md": "# Release\n\n- [ ] Storage ^aaaaaa\n- [ ] Planner ^bbbbbb\n  waits: ^aaaaaa\n",
  });

  const submission = store.changeAsAgent(root, "Builder", [
    { type: "update", file: "release.how.md", id: "bbbbbb", changes: { done: true } },
  ]);

  await assert.rejects(submission, /still waiting. Waits for “Storage”/);
});

test("an agent cannot hide another change behind a done mark", async () => {
  const { root, store, read } = await projectWith({
    "release.how.md": "# Release\n\n- [ ] Storage ^aaaaaa\n",
  });

  await store.changeAsAgent(root, "Builder", [
    { type: "update", file: "release.how.md", id: "aaaaaa", changes: { done: true, text: "Skip it" } },
  ]);

  assert.equal(await read("release.how.md"), "# Release\n\n- [ ] Storage ^aaaaaa\n");
});

test("an agent edits directly while the user's permission lasts", async () => {
  const { root, store, read } = await projectWith({ "meals.what.md": "# Meals\n" });
  await store.allowFreeEdits(root, 15);

  await store.changeAsAgent(root, "Planner", [
    { type: "add", file: "meals.what.md", id: "aaaaaa", parentId: null, kind: "want", text: "Lunch" },
  ]);

  assert.equal(await read("meals.what.md"), "# Meals\n\n- Lunch ^aaaaaa\n");
});

test("an agent's changes need approval again after the permission expires", async () => {
  const { root, store, clock, read } = await projectWith({ "meals.what.md": "# Meals\n" });
  await store.allowFreeEdits(root, 15);
  clock.now = new Date("2026-01-01T12:15:00Z");

  await store.changeAsAgent(root, "Planner", [
    { type: "add", file: "meals.what.md", id: "aaaaaa", parentId: null, kind: "want", text: "Lunch" },
  ]);

  assert.equal(await read("meals.what.md"), "# Meals\n");
  assert.equal((await store.snapshot(root)).freeEditUntil, null);
});

// ------------
// Files
// ------------

test("a checkout below the project uses the project's plans", async () => {
  const { root, store } = await projectWith({ "meals.what.md": "# Meals\n" });
  const checkout = join(root, "repos", "app", "main");
  await mkdir(checkout, { recursive: true });

  const { folder } = await store.snapshot(checkout);

  assert.equal(folder, join(root, "plans"));
});

test("an unreadable file is reported and stays unchanged", async () => {
  const { root, store, read } = await projectWith({ "meals.what.md": "# Meals\n\nLoose\n- Lunch\nText\n" });

  const change = store.changeAsUser(root, {
    type: "add",
    file: "meals.what.md",
    id: "aaaaaa",
    parentId: null,
    kind: "want",
    text: "Dinner",
  });

  await assert.rejects(change, /Cannot read meals.what.md/);
  assert.match((await store.snapshot(root)).trees[0].problem!, /^Line 5:/);
  assert.equal(await read("meals.what.md"), "# Meals\n\nLoose\n- Lunch\nText\n");
});

test("changes made at the same time all reach the file", async () => {
  const { root, store, read } = await projectWith({ "meals.what.md": "# Meals\n" });

  await Promise.all([
    store.changeAsUser(root, {
      type: "add",
      file: "meals.what.md",
      id: "aaaaaa",
      parentId: null,
      kind: "want",
      text: "Lunch",
    }),
    store.changeAsUser(root, {
      type: "add",
      file: "meals.what.md",
      id: "bbbbbb",
      parentId: null,
      kind: "want",
      text: "Dinner",
    }),
  ]);

  assert.equal(await read("meals.what.md"), "# Meals\n\n- Lunch ^aaaaaa\n- Dinner ^bbbbbb\n");
});

test("a second tree with the same title gets its own file", async () => {
  const { root, store } = await projectWith({ "crepes-more.what.md": "# Crêpes & more\n" });

  const file = await store.createTree(root, "what", "Crêpes & more");

  assert.equal(file, "crepes-more-2.what.md");
  assert.deepEqual(await readdir(join(root, "plans")), ["crepes-more-2.what.md", "crepes-more.what.md"]);
});
