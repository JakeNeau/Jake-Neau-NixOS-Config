## Spec

Add Plan Trees, a Paseo plugin that this repository owns. The user plans a task
in two kinds of tree. A What tree works out what the user wants. A How tree works
out how to build it. One How tree can coordinate many What trees.

### What tree

An item is one of these kinds:

- **Want:** something the user wants. A want can contain smaller wants.
- **Question:** something the user must look into. A question can sit under any
  item. An answered question stays in the tree with its answer.
- **Not included:** something the user decided against.

A What tree is settled when it has at least one item and no open question. A
question inside a "not included" item does not count.

### How tree

Each item is a step. A step can contain smaller steps.

- A step with smaller steps is done when all of them are done. The user marks
  only the innermost steps.
- A step can link any number of What trees. Each What tree links to at most one
  step in the project.
- A step can wait for any other step in the same How tree. The plugin rejects a link
  that makes steps wait for each other.

Every step has one state:

- **Done:** the step is complete.
- **Waiting:** the step, or a step that contains it, waits for an unfinished step
  or links a What tree that is not settled.
- **Ready:** the user can start the step now.

### Files

Trees are Markdown files in `plans/`, so version control records their history:

```markdown
# Plan meals for the week

- Works for several people ^a1b2c3
  - Each person has their own diet ^d4e5f6
  - [?] What if two diets conflict? ^g7h8i9
    > Most planners pick the stricter diet.
- [=] How many days ahead? ^j1k2l3
  = Seven
- [-] Order groceries ^m4n5o6
```

```markdown
# First release

- [x] Save each person's diet ^p7q8r9
  what: profiles.what.md
- [ ] Check for diet conflicts ^s1t2u3
  what: meals.what.md
  waits: ^p7q8r9
```

- `<name>.what.md` holds a What tree. `<name>.how.md` holds a How tree.
- `^id` identifies an item, so links survive edits. The plugin adds missing IDs
  when it next writes the file.
- `>` lines hold notes.
- The plugin finds `plans/` in the workspace folder or the nearest folder above
  it, and stops at the home directory. A checkout under `repos/` therefore uses
  its project root's plans. Without existing plans, the plugin creates `plans/`
  in the workspace folder.
- The plugin never writes a file that it cannot read completely. It shows the
  line that it did not understand.

### Agent access

Every Paseo agent gets three tools:

- `plan_trees_read` returns the trees, step states, and open suggestions.
- `plan_trees_create` creates an empty tree. An empty tree records no decision, so
  it needs no approval.
- `plan_trees_change` adds, updates, moves, or removes items.

By default, a change becomes a suggestion. The user accepts it, edits its text and
accepts it, or rejects it. Accepting a suggestion also accepts the suggested items
that it depends on. Rejecting a suggested item also rejects the suggestions that
depend on it.

Two exceptions apply:

- An agent marks a step done or not done directly, because this reports progress.
  It cannot mark a waiting step done.
- The user can let agents edit freely for 15 minutes, 1 hour, or 4 hours, and can
  stop this early. The permission covers one project and expires by itself.

The rule guides agents but does not contain them. An agent with file access can
still edit the Markdown. When a project has plans, the plugin instructs its agents
to use the tools instead.

Suggestions and the free-edit expiry are not decisions. They stay in
`$PASEO_HOME/plugin-data/plan-trees/`, outside the repository.

### Panel

The "Plan" panel opens as a workspace tab or in the Explorer.

- A wide panel shows both trees side by side. A narrow panel shows one at a time.
- A How step shows its linked What trees and their open question counts. Pressing
  one opens that tree.
- Suggestions appear in place, with Accept, Edit, and Reject.
- The user can send a question to the focused chat's message box. The user reviews
  and sends the message.
- The panel reads the files every two seconds, so outside edits appear.

### Non-goals

- Links from a step to a single want.
- Waiting for a step in another How tree.
- Starting agents from a step.
- Deleting a tree from the panel. The user deletes the file.

### Acceptance criteria

- Reading a file and writing it back keeps every item, link, note, and ID.
- An unreadable file stays unchanged.
- Agent changes stay suggestions unless an exception applies.
- An expired permission no longer allows direct edits.
- Circular waits fail with a message that names the problem.
- The panel works in a wide and a narrow window.

## Plan

The plugin lives in `modules/programs/paseo/plan-trees/`. `plugins.nix` lists it
beside the external plugins, so it uses the same bundling and activation.

| Module | Responsibility |
|---|---|
| `shared/contract.ts` | Schemas and RPC contracts |
| `server/markdown.ts` | Reads and writes tree files |
| `server/operations.ts` | Applies one validated change to a project |
| `server/status.ts` | Computes step states and settled What trees |
| `server/suggestions.ts` | Applies the approval rule, accepts, and rejects |
| `server/store.ts` | Finds `plans/`, serializes writes, and keeps private state |
| `server/tools.ts` | Defines the agent tools |
| `client/` | Draws the panel |

The domain modules do no input or output. Node's test runner covers them in the
`paseo-plan-trees` flake check.

## Tasks

1. Write the domain modules and their tests.
2. Write the store and its tests against a temporary folder.
3. Write the agent tools and the panel.
4. Add the plugin and its check to `plugins.nix`.
5. Exercise the tools and the panel on an isolated Paseo daemon.
6. Document the plugin and run the repository checks.
