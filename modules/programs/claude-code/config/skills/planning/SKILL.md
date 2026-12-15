---
name: planning
description: Runs high-level planning for a topic as a two-stage tree in Logseq, and holds the stage rules and the Logseq page format. Exploration maps the possibility space and finds out what the user wants. Mapping turns the wanted possibilities into ordered steps and subtasks. Planning starts in exploration, and the user can move between the stages at any time. Use when the user asks to plan something at a high level or to explore what is possible. Use also when the user asks to map out steps for a topic or to continue an existing plan page.
argument-hint: "[topic or existing plan page]"
---

# Planning

**A plan is one Logseq page that holds two trees.** The Exploration tree records
what is possible and what the user wants. The Mapping tree records the steps to
complete. Logseq is an outliner. Each line is a block, and an indented block is
a child of the block above it.

## Stages

| Stage | Purpose | Skill |
|---|---|---|
| Exploration | Find what is possible and what the user wants | [[skill:plan-exploration]] |
| Mapping | Turn the wanted possibilities into steps and subtasks | [[skill:plan-mapping]] |

1. Start in exploration unless the user names the mapping stage.
2. When the user asks for the other stage, switch to that stage at once.
3. Load the skill of a stage when you enter the stage.
4. Never switch stages without a request. You may suggest a switch in one sentence.

No condition gates a switch. The user may map while exploration blocks are still
open, and may return to exploration from any mapping step. Both trees stay on
the page, so a switch loses nothing.

## Start or resume a plan

1. List the graphs with `logseq graph list`.
2. Use the graph that the user names. With no name, use the graph `imperia`.
3. If that graph does not exist, ask the user before you create it.
4. Search for the plan page with `logseq search page`.
5. If the page exists, read it with `logseq show` and continue from its content.
6. If no page exists, create one as the next section describes.

## Page format

The page name is `Plan - <Topic>`. A page name must not contain `/`. The page
carries the tag `Plan`. The page has two top-level blocks, `Exploration` and
`Mapping`.

Create the properties, the tag, and the page once for each graph and topic:

```sh
for p in plan-state why question note; do
  logseq upsert property --graph imperia --name $p --type default --cardinality one
done
logseq upsert property --graph imperia --name realizes --type node --cardinality one
logseq upsert tag --graph imperia --name Plan
logseq upsert page --graph imperia --page "Plan - <Topic>" --update-tags '["Plan"]'
logseq upsert block --graph imperia --target-page "Plan - <Topic>" \
  --blocks $'- Exploration\n- Mapping' --output json
```

Logseq reserves the name `state`, so the property name is `plan-state`.

## Logseq commands

This machine runs the database version of Logseq. A plan page is not a Markdown
file. Write and read the page only through the `logseq` command.

| Action | Command |
|---|---|
| Read the tree and its block ids | `logseq show --graph G --page "Plan - <Topic>"` |
| Add child blocks | `logseq upsert block --graph G --target-id <parent-id> --blocks $'- Text\n  plan-state:: open' --output json` |
| Set properties on a block | `logseq upsert block --graph G --id <id> --update-properties '{"plan-state" "wanted" "why" "Reason."}'` |
| Remove a property | `logseq upsert block --graph G --id <id> --remove-properties '["question"]'` |
| Change the text of a block | `logseq upsert block --graph G --id <id> --content 'New text'` |
| Mark a block as a task | `logseq upsert task --graph G --id <id> --status todo` |
| List the tasks | `logseq list task --graph G` |

- In `--blocks`, indent a child by two spaces. Write a property as a `key:: value` line under its block.
- `--output json` returns the new block ids in the order of the blocks.
- Take each id from `--output json` or from `logseq show`. Never guess an id.
  A wrong id changes a different block without an error.
- Quote `--content` with single quotes so the shell does not read backticks.
- Run `logseq <command> --help` before you use an option that this table does not show.

The `logseq` command writes lock files under
`~/Library/Application Support/Logseq`. The Bash sandbox blocks that path, so a
sandboxed call fails with `server-cleanup-failed`. Run each `logseq` call
outside the sandbox.

## Related skills

- [[skill:plan-exploration]]: the exploration tree and the discussion that grows it
- [[skill:plan-mapping]]: the mapping tree of steps and subtasks
