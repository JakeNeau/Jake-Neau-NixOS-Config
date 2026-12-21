# The declarative claude-code subsystem

Why Claude Code's configuration — skills, agents, hooks, MCP servers,
sandbox policy — is managed as a subsystem of this flake
(`modules/programs/claude-code/`), and the design choices that shape it.

## The goal: one config, wherever it's used

Claude Code normally stores its configuration under `~/.claude` on each
machine. This repository stores the durable files under
`modules/programs/claude-code/config/`. The `flake.programs.claude-code`
declaration installs them for each home that requests Claude Code.

The `jake.neau` user declaration requests Claude Code on cedar. The other
machines run Pi. See [coding agents](coding-agents.md) for the per-user routing.

This subsystem is self-contained. Every skill Claude Code loads lives under
`modules/programs/claude-code/config/skills/`, including its writing, comment,
and documentation policies. `writing-lint.nix` builds its prose linter from
`modules/programs/claude-code/writing/`. This subsystem reads nothing from
another agent's tree, and no other agent's configuration reads from this one.
Each agent keeps its own copy of any policy that more than one agent wants, so
neither depends on the other's layout. See [Claude Code's writing
system](claude-code-writing-system.md) for the reasoning behind the writing
policies.

The config directory remains at `~/.claude`. The module leaves `configDir`
unchanged so that live state and project history continue to work.

## Inline content, not symlinked directories

The module deliberately avoids home-manager's `agentsDir`/`commandsDir`
options, which symlink whole source directories into `~/.claude`. Instead
each file is read into a string and handed to the module's *content*
options, so home-manager materialises real files. The trade-off is
visible in skills: only each skill's `SKILL.md` is inlined, so a skill
needing supporting files would have to switch to the directory form.

## Owning files vs merging policy

The subsystem splits `~/.claude` by who writes it:

- **Claude rewrites `settings.json` at runtime** (theme, effort level), so
  a declarative read-only symlink would freeze those knobs. Policy keys —
  the sandbox settings, enabled plugins, status line, hook registrations —
  are instead deep-merged into the live file at home activation with `jq`
  (`'. * $policy'`, our keys win). The known sharp edge: the merge is
  additive — a key removed from the Nix side survives in the live file
  until deleted by hand — and jq's `*` replaces arrays wholesale, so each
  hook event must list its complete set. A hook event with no hook left
  therefore keeps an empty array, which clears the old registrations.
- **`keybindings.json` is read-only to Claude Code**, so it *is* a plain
  declarative file, like the status-line script.
- **The MCP and LSP servers arrive as a plugin**, which home-manager links as
  one symlink at `~/.claude/skills/claude-code-home-manager`. Claude Code
  loads a plugin from *every* subdirectory of `skills/`, and a backup keeps
  the `plugin.json` name it copied — so a backup left beside the managed
  plugin shadows it and the servers it carries disappear with no error. Since
  `hr` passes `-b backup`, the `claudeCodeSkillBackups` activation entry moves
  any `*.backup` out to `~/.claude/skill-backups/`, rather than deleting
  content that may not be reproducible.

## Sandbox and hooks as policy

The sandbox policy auto-allows sandboxed bash — read-only commands plus
network to the allowlisted domains in `_sandbox-allowed-domains.nix` —
while writes and unlisted hosts still prompt. Hook registrations wire the
hook scripts to events; the *scripts* are versioned in `config/hooks/` and
materialised executable.

Only two hooks remain, and each does a job that instructions cannot.
`agents-skills-context` lists a project's `.agents/skills/`, which Claude Code
does not discover. `clickup-read-only` decides a permission, because ClickUp
grants no read-only scope of its own.

An earlier design drove a staged development flow with hooks, first blocking
and then advisory. The instructions now live in `CLAUDE.md` and a small set of
skills, and Claude follows them by judgment. A short instruction set costs
less context in every session, and no hook repeats what the instructions
already state.

## LSP servers pinned to the store

Every language nvf configures an LSP for gets the same server registered
for Claude Code. The module pins each command to an absolute store path, so
the `claude` process resolves it regardless of PATH. The MCP side follows
the same declarative route: `programs.mcp.servers` plus
`enableMcpIntegration`, so a server added anywhere flows in automatically.

`open-claude-in-chrome.nix` depends on that route. It adds the Open Claude in
Chrome MCP server from its own file, beside a browser extension and a native
messaging host. Its `node` is a store path for the same reason. See [Chromium
extensions](chromium-extensions.md#open-claude-in-chrome).
