---
name: plan-mapping
description: Runs the mapping stage of a plan. Mapping turns the possibilities that the user marked as wanted into a tree of concrete steps in Logseq. Each step is a Logseq task, and each child of a step is a subtask. Each top-level step links to the exploration block that it realizes. Use when the user asks to map a plan or asks for the steps for an explored topic. Use also when the user moves a plan from exploration to mapping.
---

# Plan mapping

**Mapping lists the concrete steps to complete.** Each block under `Mapping` is
a step. Each child of a step is a subtask of that step. Mapping uses only what
exploration marked as `wanted`.

Read [[skill:planning]] first. It holds the page format and the Logseq commands.

## The tree

```
- Mapping
  - TODO Read data from serial devices
    realizes:: Imperia could read data from serial devices
    - TODO Add a serial transport to the backend
      - TODO Mount the serial device into the container
      - TODO Open the port from configuration
    - TODO Test a poll against a serial simulator
```

- A step starts with a verb and names one result that someone can complete.
- Sibling steps run from top to bottom. Put a step after each step that it depends on.
- Split a step into subtasks until one person can start each leaf without a new decision.
- `realizes` links a step to the exploration block that the step makes real.
  Set it on each top-level step, and on a subtask when it realizes a different block.

## Procedure

1. Read the page with `logseq show` and collect the `wanted` exploration blocks.
2. If no block is `wanted`, tell the user and suggest a return to exploration.
3. Draft the steps for one wanted branch and show the draft to the user.
4. After the user accepts the draft, write the steps as child blocks of `Mapping`.
5. Mark each new block as a task with status `todo`.
6. Set `realizes` to the id of the exploration block.
7. Repeat from step 3 for the next wanted branch.

Write the steps in two commands. `logseq upsert task` cannot create a task
under a block, so create plain blocks first and then mark each one:

```sh
logseq upsert block --graph imperia --target-id <mapping-id> --output json \
  --blocks $'- Read data from serial devices\n  - Add a serial transport to the backend'
logseq upsert task --graph imperia --id <new-id> --status todo
logseq upsert block --graph imperia --id <new-id> --update-properties '{"realizes" <exploration-id>}'
```

Run `logseq upsert task` once for each id that the first command returns. Keep
the words `TODO` and `DONE` out of the block text. The task status holds them.

## Gaps

Mapping often exposes a decision that exploration did not settle. Do not guess
the answer inside a step.

1. Add the gap to the Exploration tree as a block with `plan-state:: open` and a `question`.
2. Tell the user that this step waits on that block.
3. Continue with the steps that do not depend on the gap.

The user decides whether to return to exploration for the gap. Exploration
blocks that are `open`, `dropped`, or `impossible` get no steps.

## When the plan changes

When the user drops a block that has steps, remove those steps or ask the user
what to keep. When a step completes, set its status with
`logseq upsert task --id <id> --status done`.

## Related skills

- [[skill:planning]]: the stage rules, the page format, and the Logseq commands
- [[skill:plan-exploration]]: the stage that produces the wanted blocks
