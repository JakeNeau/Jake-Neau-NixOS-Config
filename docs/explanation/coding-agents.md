# Coding agents: pi and claude-code, routed per user

Which coding agent runs where, and why the routing is per user. On every
machine except cedar the agent is **`pi`** — Mario Zechner's minimal coding
agent — with focused declarative extensions. cedar keeps **Claude Code**.
What the modules concretely manage: [the Pi reference](../reference/pi.md),
[the Claude Code reference](../reference/claude-code.md), and
[the Claude Code subsystem](claude-code-config.md).

## The structural insight: a pure per-user swap

cedar is the only host with user `jake.neau`; redwood, spruce, and aspen have
only user `jakeneau`. So "every machine except cedar" is exactly "user
`jakeneau` gets pi, user `jake.neau` keeps claude-code" — the choice is pure
per-user routing through `flake.users` declarations, with **no host
conditionals anywhere**:

| user | hosts | agent | delivered by |
|---|---|---|---|
| `jakeneau` | redwood, spruce, aspen | pi | `flake.users.jakeneau.programs = ["pi"]` |
| `jake.neau` | cedar | claude-code | `flake.users."jake.neau".programs = ["claude-code"]` |

Both agents ride the same declaration channel: claude-code was converted from
a hand-written aspect into a `flake.programs.claude-code` declaration so that
swapping agents is a one-line change to a user's `programs` list
([add a per-user program](../how-to/declarations/add-a-per-user-program.md)).

## Self-contained policy trees

Neither coding agent's configuration may reference the other agent. Each agent
keeps its own copy of a policy that applies to both. This isolation lets either
agent change or disappear without breaking the other.

Both agents use the same writing architecture without sharing files. See
[Pi's writing system](pi-writing-system.md) and
[Claude Code's writing system](claude-code-writing-system.md).

## pi, with focused extensions

The pi module keeps upstream pi small while declaratively adding a research
stack and typed-link navigation:

- **pi-web-access** performs structured search and source extraction.
- **pi-agent-browser-native** drives a real browser only when static retrieval
  cannot handle JavaScript or interaction.
- **typed-links** resolves global skills and project resources on demand without
  placing their bodies in the startup context.
- **the writing system** routes prose through controlled form and substantive
  structure policies. See [Pi's writing system](pi-writing-system.md) for its
  design.
- **the system prompt addendum** corrects the model's defaults without
  replacing pi's own prompt. Pi's built-in prompt and tool definitions total
  under a thousand tokens, and a replacement `SYSTEM.md` would drop the tool
  guidance to save almost nothing, so the module appends instead. Each line in
  the addendum targets a behaviour the model gets wrong unaided: over-built
  code, silent guessing, code that ignores the repository, reasoning-first
  explanations. The detailed house style for code, tests, and comments lives
  in three skills the addendum requires pi to load before that work, because
  a context file costs its tokens on every turn while a skill costs them only
  when used, and instruction-following measurably drops as the always-on
  instruction count rises.

Search is deliberately owned by one extension; the browser extension's
companion search tool is disabled. Browser-cookie extraction is also disabled,
and unattended search returns raw evidence to the main agent instead of opening
an interactive curator or invoking a second summarizing model. Pi's mutable
settings, auth, models, and sessions remain user-owned. See
[the pi reference](../reference/pi.md).

This remains intentionally narrower than the former **oh-my-pi (omp)** setup,
which carried a full config tree of subagents, MCP servers, hooks, and skills.
The upstream agent now has the focused capabilities needed for evidence-backed
research and progressively disclosed guidance; broader configuration can still
be added incrementally when earned.

## Paseo: one app over either agent

Both users also request `paseo`. Its daemon runs coding agents and serves the
desktop app and the `paseo` CLI.

The module names no agent. Paseo supports Pi and Claude Code itself, and its
daemon launches the `pi` or `claude` that it finds on its PATH. Each home
therefore gets its own agent, with that agent's existing login and
configuration. A user who changes agents does not change the Paseo module.

The daemon runs as a login service instead of as a child of the desktop app.
The app stops a daemon that it started when the user quits, and that stop
interrupts running agents. The app reuses a daemon that already runs, so agents
continue after the window closes.

The PATH is the one input that the module must supply, and each platform
supplies it differently:

- On Linux, the service starts after `graphical-session.target`. The niri
  session imports the login shell's PATH into the user manager before that
  point.
- On macOS, launchd passes no login shell PATH, so the module sets it.

The `paseo` module does not manage `~/.paseo/config.json`, because the app and
the CLI write to it. A new Paseo home listens on `127.0.0.1:6767` with the relay
disabled. Remote access is therefore a choice that the user makes on each
machine.

### Paseo plugins

The separate `paseo-plugins` program declares Paseo's plugins. Plugin code runs
unsandboxed with the user's files and credentials, so each user must request it.
Both users do.

| Plugin | Purpose | Platforms |
|---|---|---|
| Agent environment | Loads a project's direnv environment into its agents. The project needs `.paseo/plugins/paseo-agent-env/config.json`. | all |
| Document Viewer | Opens PDF, Office, and data files, and sends review notes to an agent. | all |
| Generative UI | Lets agents draw charts, diagrams, and forms in the chat. | all |
| jj Companion | Adds jj history, diff review, and workspaces. | all |
| Needs You | Lists the agents that wait for an answer. | all |
| Noctalia Sync | Gives Paseo a theme that follows Noctalia's colors. | Linux |
| Plan Trees | Plans a task as linked What and How trees. Jake maintains it in [its own repository](https://github.com/JakeNeau/paseo-plan-trees), which holds its documentation. | all |
| Project Tree | Nests projects in the sidebar. The user selects it under Settings > Sidebar. | all |

To add a plugin, add its repository as an input and list that input in
`pluginSources` in `modules/programs/paseo/plugins.nix`. The design has these
consequences:

- **The declaration owns the plugin list.** Each home activation replaces
  `plugins` and `pluginsEnabled` in `config.json` and keeps every other setting.
  A plugin that the user adds in the app lasts until the daemon restarts after an
  activation. A plugin that leaves the declaration also stops at that restart.
- **`nrr` updates plugin code.** The inputs follow each repository's default
  branch, so an update can bring code that nobody has reviewed. The
  `paseo-plugins` flake check compiles every plugin with Paseo's own compiler. It
  finds incompatible code, but it does not find malicious code.
- **An activation does not restart the daemon.** A restart would stop running
  agents. The activation loads each changed plugin into the running daemon.
- **Nix bundles each plugin.** Paseo compiles plugins when it loads them, and its
  compiler rescans `/nix/store` for every import. Unbundled plugins took minutes
  to load. A plugin with runtime dependencies gets them from its own
  `package-lock.json`, which carries their hashes. Other plugins get their
  libraries from the Paseo package.

## Editor integration

Which in-editor AI plugin a home gets follows the same no-host-conditionals
principle: the nvf module (`modules/programs/nvf/nvf.nix`) branches on the
*sibling program state in the same home*, read `attrByPath`-style since the
enable option only exists where the generated unit is imported.

- **claude-code homes** get **claudecode.nvim**, spawning the `claude` CLI.
- **pi homes** get **codecompanion.nvim** over ACP. The `pi-acp` process
  translates CodeCompanion's standard ACP transport to Pi's native RPC mode,
  so the editor uses the same Pi binary, extensions, authentication, and
  persistent sessions as the terminal.

## Removed along the way

- **The local-inference stack** — the `llama-server` service, the `local-ai`
  role, and the `hostConstants.localAi` fact — was removed during the earlier
  omp migration and did not return.
- **FIM (fill-in-the-middle) ghost-text autocomplete is gone everywhere**,
  with no replacement — nothing in the current stack offers inline completion.
- **The `<leader>ak`/`aq`/`ah` explain/ask/how shortcuts are gone.** They
  briefly lived as codecompanion prompt-library entries on omp homes; with
  codecompanion removed, no home has them.
