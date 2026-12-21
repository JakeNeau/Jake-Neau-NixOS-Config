---
name: claude-code-config
description: >
  How to change Claude Code's own configuration: the global CLAUDE.md, skills,
  agents, slash commands, rules, hooks, settings policy, and the MCP and LSP
  servers. All of it is generated from modules/programs/claude-code/ in the
  user's Nix configuration. Use before creating, editing, or removing any of
  those, including every new skill.
---

# Editing Claude Code's configuration

Claude Code's configuration is part of the Nix configuration. Follow
[[skill:system-config]] for the repository rules and [[skill:machine-layout]]
for where the repository is and how the user applies a change. Never edit the
managed files under `~/.claude/` directly. Home Manager regenerates them on
every rebuild.

This tree is self-contained. It shares no file with another coding agent's
configuration and never names one.

## Where it lives

Everything is under `modules/programs/claude-code/`:

- `claude-code.nix`: the `flake.programs.claude-code` declaration, the settings
  policy, the MCP and LSP servers, and the wiring of every file below into
  `~/.claude/`.
- `config/CLAUDE.md`: the global context file.
- `config/skills/<name>/SKILL.md`: the skills.
- `config/agents/<name>.md`: subagents, per [[skill:writing-agents]].
- `config/commands/<name>.md`: slash commands, each a `/<name>` command.
- `config/rules/<name>.md`: rules, loaded into every session as memory.
- `config/hooks/<name>`: hook scripts, installed executable.
- `writing/`: the `claude-writing-lint` command.

`docs/reference/claude-code.md` describes the whole module and names each
skill, agent, and command. Update it in the same change.

## Skills

Every skill under `config/skills/` is global. A new skill for Claude Code goes
there unless the user states otherwise when creating it. A skill that belongs
to one project stays in that project's `.agents/skills/` and is never made
global.

A global skill's name and description enter every session's context, so keep
the description to the trigger and the scope. The body loads only when Claude
Code invokes the skill with the `Skill` tool. A `[[skill:<name>]]` link names a
skill to load that way.

To add or remove a skill:

1. Create or delete `config/skills/<name>/SKILL.md` with `name` and
   `description` frontmatter. The module reads only `SKILL.md`, so a skill
   cannot ship supporting files.
2. Add or remove every `[[skill:<name>]]` link that points at it.
3. Describe it in `docs/reference/claude-code.md`.

## Commands, rules, and context

A slash command is a Markdown file with `description` and `argument-hint`
frontmatter. Its body is the prompt, and `$ARGUMENTS` holds the text after the
command name. A rule is a Markdown file that every session loads, so keep it
short. `claude-code.nix` reads every file under `config/commands/` and
`config/rules/` automatically. `CLAUDE.md` is read verbatim.

## Hooks

A hook needs two declarations:

1. The script under `config/hooks/<name>`. It reads the event as JSON on
   standard input.
2. Its registration in `settingsPolicy.hooks` in `claude-code.nix`.

Each event's list in `settingsPolicy.hooks` must be complete. The activation
merge replaces a list and never removes a key, so clear an event with an empty
list instead of deleting it.

## Settings, MCP servers, and LSP servers

Claude Code rewrites `~/.claude/settings.json` at runtime, so Nix does not own
that file. Home activation merges the `settingsPolicy` attribute set into it.
Sandbox policy, plugins, the status line, and hooks belong there.

Declare an MCP server in `programs.mcp.servers` and an LSP server in the
`lspServers` attribute set, both in `claude-code.nix`. Pin each command to a
Nix store path. Keep secrets out of both.

## Validate

```sh
nix flake check
nix build '.#homeConfigurations."<user>@<host>".activationPackage' --no-link
```

`git add` a new file first, because flake evaluation ignores untracked files.
Never run `hr` or a `switch` command. The `nr-nrr` rule governs `nr` and `nrr`.

## Related skills

- [[skill:system-config]]: the repository rules and edit procedures
- [[skill:machine-layout]]: where the repository is and how a change is applied
- [[skill:writing-agents]]: creating and changing subagents
