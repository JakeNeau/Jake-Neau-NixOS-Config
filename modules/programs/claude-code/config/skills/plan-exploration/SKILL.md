---
name: plan-exploration
description: Runs the exploration stage of a plan. Exploration grows a tree of possibilities in Logseq from a topic, with no goal fixed at the start. Each block states something we could do, and its children state the ways to make it possible. The tree records what is possible, what is impossible, and what the user wants, and its open questions direct the discussion with the user. Use when a plan is in the exploration stage, or when the user asks what is possible for a topic. Use also when the user moves a plan back from mapping to exploration.
---

# Plan exploration

**Exploration maps the possibility space. It does not test a goal.** At the
start nobody knows what the user wants. The tree exists to find that out, and
to direct the discussion that finds it.

Read [[skill:planning]] first. It holds the page format and the Logseq commands.

## The tree

The root block under `Exploration` is a topic, such as `Serial devices and
Imperia`. The root never states a goal.

Each block below the root states one possibility in the form "X could do Y".
Each child of a block states one way to make the parent possible, or one thing
that the parent needs. Sibling blocks may be alternatives to each other.

```
- Serial devices and Imperia
  plan-state:: open
  - Imperia could read data from serial devices
    plan-state:: wanted
    why:: Two customers have outstations with no network port.
    - The backend could own the serial port
      plan-state:: open
      question:: Do you accept a backend that is tied to one host?
    - A small gateway could turn serial into TCP
      plan-state:: open
      note:: Imperia then needs no serial code.
    - The frontend could read the port in the browser
      plan-state:: impossible
      why:: The browser does not run next to the device.
```

## Properties

Every block carries `plan-state`.

| `plan-state` | Meaning | Required support |
|---|---|---|
| `open` | Nobody has decided yet | none |
| `wanted` | The user chose this possibility | `why` |
| `dropped` | The user declined this possibility | `why` |
| `impossible` | This possibility cannot work | `why` with the evidence |

- `question` holds one question that the user must answer before the block can grow or close.
- `note` holds a trade-off or a fact that helps the user decide.

Only the user sets `wanted` or `dropped`. You set `impossible`, and only with
evidence from the code, the documentation, or an outside source. Keep dropped
and impossible blocks in the tree. They stop a later session from exploring the
same branch again.

## The loop

1. Read the current tree with `logseq show`.
2. Choose one open block to expand. Tell the user which block you chose.
3. If the user points at a different block, expand that block instead.
4. Investigate the block in the code, the documentation, and outside sources.
5. Add each possibility that you find as a child block with `plan-state:: open`.
6. Mark a child `impossible` when the evidence rules it out.
7. Write a `question` on each block that needs a decision from the user.
8. Ask the user one question from the tree. Name the block that it belongs to.
9. Record the answer on the block as `plan-state` and `why`.
10. Remove the answered `question` from the block.
11. Repeat from step 1.

Write each change to Logseq when it happens. The page must always match the
discussion, because the user reads the tree while the discussion continues.

## What you must not do

- Do not state a goal before the tree supports it.
- Do not decide for the user. A recommendation goes in a `note`.
- Do not write steps or tasks here. Steps belong to [[skill:plan-mapping]].
- Do not ask more than one question in a message.

## When exploration is enough

Exploration has no fixed end. Tell the user when the `wanted` blocks describe a
coherent result and no `question` remains on a wanted branch. The user then
decides whether to move to mapping. The user may also move earlier.

## Related skills

- [[skill:planning]]: the stage rules, the page format, and the Logseq commands
- [[skill:plan-mapping]]: the stage that turns wanted blocks into steps
