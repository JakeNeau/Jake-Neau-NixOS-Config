---
name: writing-agents
description: >
  How to author a Claude Code subagent declaratively: a Markdown file with YAML
  frontmatter under modules/programs/claude-code/config/agents/, installed
  into ~/.claude/agents/ by Home Manager. Covers the frontmatter fields, tool
  restriction, and prompt design. Use before creating, editing, or removing a
  subagent.
---

# Writing Claude Code subagents

A subagent is one specialist that the `Agent` tool runs as a child session. It
is a Markdown file: YAML frontmatter on top, the child's system prompt below.
Subagents ship from `modules/programs/claude-code/config/agents/<name>.md` in
the Nix configuration, per [[skill:claude-code-config]]. Never write to
`~/.claude/agents/` directly.

## Read the contract first

Read <https://code.claude.com/docs/en/sub-agents> before writing a field. The
field list changes, so do not rely on memory. `web-researcher.md` beside the
new file is a working example.

## Minimum subagent

```yaml
---
name: scout
description: Fast codebase recon. Use when a question needs a sweep of many files.
tools: Read, Grep, Glob
---

Your system prompt goes here.
```

## Fields that matter most

- `name`: kebab-case, equal to the filename.
- `description`: the parent reads it to decide when to delegate. State what
  the subagent does and the situation that triggers it.
- `tools`: an allowlist. An absent field inherits every tool, so always set
  it. Keep a reviewer or researcher read-only.
- `model`: set only when the role needs a specific model. `inherit` uses the
  parent's model.

## Validate

Keep the prompt body to the role, its rules, and the shape of its final
response. The child sees none of the parent's conversation, so the prompt must
stand alone. Then dry-build the home per [[skill:claude-code-config]]. After
the user rebuilds, run `/agents` in a new session to confirm the subagent
lists.

## Related skills

- [[skill:claude-code-config]]: where Claude Code's configuration lives and how it is wired
- [[skill:system-config]]: the repository rules and edit procedures
- [[skill:machine-layout]]: where the repository is and how a change is applied
