# The pi module

`modules/programs/pi/pi.nix`: the `flake.programs.pi` declaration installing
and configuring the `pi` coding agent per user. It supplies two web
capabilities: structured research through **pi-web-access**, and real-browser
fallback through **pi-agent-browser-native** plus the `agent-browser` CLI. It
also installs `pi-subagents` for child-agent delegation and the `pi-acp` adapter
used by Neovim. Why pi, and why it routes per user:
[coding agents](../explanation/coding-agents.md).

## The declaration

- `shared.install = [ "home" ]`: per-user on both platforms. Delivered by
  `flake.users.jakeneau.programs`.
- `hasEnableOption = false` + `shared.packages`: the generator supplies the
  enable toggle and installs both pi and `agent-browser` behind it.
- `linux.config` and `macos.config` hold the platform-specific parts of the
  home configuration. The generator applies each only on its platform.
- Pi comes from `inputs.llm-agents.packages.<system>.pi`, via
  **llm-agents.nix** (`github:numtide/llm-agents.nix`). The input deliberately
  does not follow this flake's nixpkgs. The module runs the `ask-user` tests
  inside the Pi build, so Nix rebuilds the Bun executable locally with cached
  npm dependencies.
- `agent-browser` and `pi-acp` also come from llm-agents.nix. They update with
  Pi, so the CLI and `pi-agent-browser-native` stay on current upstream
  releases.

## Tool rows

The `pi-tidy-tools` extension compacts tool rows instead of hiding them. An
interactive session shows user prompts, all assistant text, and tool rows. Pi
hides thinking blocks.

Rows for `read`, `write`, `edit`, `bash`, `grep`, `find`, and `ls` use the
`default` layout:

- Line 1 shows the tool and the agent's goal for the call.
- Line 2 shows the target and a result summary.

An `edit` row summarizes its change as `+adds/-dels`. A text `write` row shows
a line count. `Alt+O` (`app.tools.expand`) expands every tool row. An expanded
`edit` row shows a colored diff with line numbers.

`/diff` shows the colored diffs of the previous turn's successful `edit` and
`write` calls. The diffs include new files and overwrites. The extension's
`Ctrl+Shift+O` shortcut for `/diff` conflicts with
`app.tree.filter.cycleBackward`, so use the command.

Each `codemode` script starts with a `// @reasoning: <goal>` line, and the row
shows that goal. After the script finishes, a nested model call writes a
one-sentence summary of its output for the row. The main model never sees that
summary. The extension leaves the rows of MCP tools and of other extensions
unchanged. [Selectable questions](#selectable-questions) describes the
`ask_user` row.

A Home Manager activation merges these values into
`~/.pi/agent/pi-tidy-tools.json`:

- `enabled = true`
- `mode = "default"`
- `icons = true`
- `outputReasoning = true`

A second activation sets `hideThinkingBlock = true` in
`~/.pi/agent/settings.json`. A `/tidy` or `/settings` change to these keys
lasts only until the next activation. Other keys stay user-owned. For example,
`outputReasoningModel` stays unset, so the summary uses the extension's default
model.

The extension saves its file by an atomic rename. That rename would replace a
Home Manager link with a regular file, and Home Manager would then refuse to
overwrite it. Activation therefore merges the keys into the live file instead
of linking it.

The extension comes from the `packages/pi-tidy-tools` directory of the
`mikeyobrien/pi-tidy-tools` repository. The upstream repository is an npm
workspace, and `importNpmLock` rejects its lockfile. The build therefore runs
upstream's `bundle-core.mjs`, which vendors one file from `pi-tidy-core`, and
adds `semver` from the `npm/node-semver` repository. `semver` is the only
runtime dependency. Both inputs track their default branch. The package contains
no copies of Pi's host libraries.

The extension replaces Pi's own `bash` tool. Upstream creates the replacement
without Pi's `shellPath`, so agent commands would run in Bash. A local patch
passes the `shellPath` value from `~/.pi/agent/settings.json`. The `pi-fish-shell`
check runs a Fish command through the patched tool.

Sessions recorded before this extension can contain `minimal-transcript-diff`
entries. Pi no longer renders them.

## Selectable questions

The `ask-user` extension registers the `ask_user` tool. The agent calls this
tool when progress requires one user decision from a short list. Pi pauses the
tool call and shows a selection dialog instead of requiring a typed reply.

Each call contains one question and between 2 and 12 distinct preset options.
The question may contain up to 1,000 characters. Each option contains a label
of up to 200 characters and an optional Markdown preview of up to 4,000
characters. The schema descriptions ask the agent for at most 400 characters in
a question and 100 in a label. A small overrun of these targets therefore does
not fail the call.

The tool returns the selected label with its one-based index. The tool runs
sequentially, so parallel tool calls cannot open concurrent dialogs.

The agent must omit previews by default. It may add a preview when code,
commands, configuration, or another concrete example materially helps the user
compare options. It must not use a preview to repeat the label, add generic
explanation, or restate the question.

The dialog styles backtick code spans in the question and the labels. All other
Markdown in them stays literal.

The TUI shows the highlighted option's preview in a bordered Markdown panel.
The panel shows at most 16 lines, and a short terminal shows fewer. When the
rendered preview overflows, a right-edge scrollbar shows the current position.
The panel's bottom border then names the scroll keys. `Ctrl+Alt+J` scrolls down
by one line, and `Ctrl+Alt+K` scrolls up by one line. Holding either key repeats
the movement. Changing the highlighted option resets the preview to its first
line.

The dialog fits the terminal and follows a resize. It leaves six rows to Pi and
keeps one height while the selection moves. A shorter preview, or none,
therefore leaves blank rows. When space runs out, the preview shrinks first,
then the menu, then the question:

- A preview without room does not show, and the dialog does not say so.
- A long menu scrolls with the selection and shows its position, such as
  `(3/14)`. The count includes the two action rows.
- A question that does not fit ends with the notice
  `… enlarge the terminal to read the full question`.

The dialog follows Pi's `tui.select.up`, `tui.select.down`,
`tui.select.confirm`, and `tui.select.cancel` keybindings. The cancel keys are
Escape and `Ctrl+C` by default. They leave an input row first and cancel the
question from the menu. The help row names the configured confirm and cancel
keys.

Pi exposes mouse events to extensions in fullscreen mode. This extension does
not use them.

The dialog always includes actions for a free-form answer and a clarifying
question. Selecting either action turns that row into a one-line input. The
question and the other options remain visible while the user types, as far as
they fit the terminal. A pasted line break becomes a space. A cancel key or an
empty submission restores the action label. A nonempty free-form answer
completes the tool call.

While the dialog waits, Pi reports itself to the terminal as blocked. The status
message is the first line of the question.

The `ask_user` row in the transcript shows the question while its arguments
stream, and only the title while the dialog is open. The finished row shows the
question, the numbered labels, and the outcome. A `>` marks the selected option.
`Alt+O` adds the previews. The outcome of a clarification contains only the
user's words, not the instructions that the model receives. A failed call shows
the question and the error, and `Alt+O` adds the arguments that Pi repeats.

A clarifying question leaves the original decision pending. The agent must
reply to the clarification in visible text first. After Pi settles, the
extension reopens the original dialog unless the agent already called
`ask_user` again.

The tool refuses a call while a clarification is pending and no assistant text
follows it. The refusal is an error result, so the question stays pending.
Without this rule, a model can write its reply only in its thinking and ask
again at once, and the user never sees the reply. After a visible reply, the
agent may call `ask_user` with a revised question.

The extension sends the reopened dialog's answer as an `ask-user-answer`
custom message. The model reads it as user text, but it never enters the
editor's up-arrow history. The transcript shows the dimmed question above the
outcome, padded by the user's `outputPad` setting. The outcome is one of these:

- `User selected option <n>: <label>` for a preset option
- `User wrote: <text>` for a free-form answer
- `User asked: <clarification>` for another clarification

A cancelled reopen shows its question and `User cancelled the question.` The
same text appears when the extension drops a question after an answer run that
ended early. The padding of this row is always one column, because Pi does not
pass `outputPad` to its renderer.

A revised answer from `/tree` reaches the model as text that starts with
`Revised answer to the question`. The model then knows that the answer
replaces the earlier one.

The answer does not appear in the `/fork` selector or in the user-message count
of the session statistics. RPC clients receive it as a message with role
`custom`.

### Pending questions and the session branch

The extension derives the pending question from the current session branch.
The latest ask-user marker on the branch decides. Each of these entries is a
marker:

- an `ask_user` tool result with a `details.status`
- an `ask-user-answer` custom message
- an `ask-user` custom entry, which records a cancelled, unavailable, or dropped
  reopen outside the model context

The question is pending only when the latest marker is a clarification.
Navigation therefore changes the pending question.

In `/tree`, Pi hides an assistant message that holds only tool calls. The
question itself is therefore not a row. Each `ask_user` call appears as its
result row. That row shows the start of the call's arguments, such as
`[ask_user: {"question":"Which database should the p...]`, and not the outcome.
After `/tree`, when Pi is idle, the extension opens the dialog right away in two
cases:

- The question is pending. The extension sends the answer as for any reopen.
- The selected row is an `ask_user` result. The extension sends the answer as
  a revised answer. Escape keeps the earlier answer and records nothing.

| Path | Pending question afterward |
|---|---|
| `/tree` to an entry before the clarification | None |
| `/tree` to the clarification's tool result | Pending. The dialog reopens right away. |
| `/tree` to an answered `ask_user` result | None. The dialog reopens right away for a revised answer. |
| `/tree` to the `ask-user-answer` entry | Pending again. The dialog reopens right away. Pi copies the old answer into an empty editor, and the extension clears that copy. |
| `/fork` | The forked branch decides. |
| `/clone` | The copied branch decides. A clone made during the answer run keeps the question pending, and the source branch drops it. |
| `/new` | None |
| `/resume` or `pi -c` | The resumed branch decides. A pending question reopens after the next message. |
| `/reload` | The branch decides. Pi refuses `/reload` during a response. |
| Compaction | Unchanged |

The extension drops the question when the answer run ends early. It writes a
`cancelled` `ask-user` entry and opens no dialog. These events drop it:

- an abort, such as Escape, `/tree`, `/fork`, `/clone`, `/new`, `/resume`, or
  `/compact` during the run
- a cancelled auto-retry or a cancelled auto-compaction during the run
- a provider error with no retry left
- an extension that cancels an auto-compaction

A manual compaction that the user cancels while Pi is idle keeps the question
pending.

The tool is model-only. The model calls `ask_user` directly, but a `codemode`
script cannot call it.

The extension removes every bare carriage return (`\r`) from the question, each
label, and each preview before schema validation. A `\r\n` becomes `\n`. The
result text and the recorded label therefore carry the normalized label. A `\n`
stays and renders as an extra row.

Sessions saved before the custom message keep their synthetic user messages.
Each transcript rebuild still adds those messages to the up-arrow history. In
such a session, a branch whose last marker is a clarification reopens its
question once after the next message. Escape then dismisses it for good.

These limits remain:

- When one assistant message makes two `ask_user` calls, the later result is
  the latest marker. A clarification on the first call is lost.
- When the deferred answer run fails in Pi's `_prepareRun`, Pi saves no answer.
  The question stays closed until a different marker appears or `/tree` runs.
- `/tune` returns to the original entry through tree navigation. When that
  entry is an `ask_user` result, such as after Escape on a revised answer, the
  dialog reopens after `/tune`.
- `pi -c -p` on a session with a pending question reaches the reopen in print
  mode. Print mode has no dialog, so the reopen records `unavailable` and
  clears the question.

[Why ask-user follows the session branch](../explanation/pi-ask-user.md)
explains this design.

### Modes

The custom inline dialog, previews, and preview scrolling work only in TUI mode.
RPC mode uses Pi's separate selection and input dialogs. It accepts the same
option objects and does not render previews. In print and JSON modes, the tool
directs the agent to ask through normal text. The extension does not support
multiple selections or multiple questions in one call.

## Prompt tuning

The global `tune` extension registers the `/tune <draft>` command. The command
turns a draft prompt into a tuned prompt through an exchange with the agent.
After the user accepts the result, Pi removes the exchange from the model
context and submits the tuned prompt.

`/tune` works only in interactive mode. Pi rejects the command in these cases
and leaves the session unchanged:

- The draft is blank. Pi shows `Usage: /tune <draft prompt>`.
- Pi runs in RPC, print, or JSON mode.
- The agent is busy, or Pi has queued messages.
- Another `/tune` run is active.

The agent receives the draft with tuning instructions from
`modules/programs/pi/extensions/tune/instructions.md`. The agent also sees the
existing conversation. It reads the project's agent instructions and
documentation before code, and it answers repository questions from evidence.
It asks the user one material question per turn through `ask_user`. It does no
implementation work.

The agent ends each run with a `propose_prompt` call. The proposal must stand
alone without the exchange. It names the relevant files, documentation, and
skills, and it states constraints and success criteria. Outside a `/tune` run,
`propose_prompt` returns an error.

Pi shows the proposal with four choices:

- **Accept:** Pi rewinds the session and submits the proposal as the next user
  message.
- **Edit:** The user changes the proposal in an editor. Pi then shows the
  choices again. A blank edit keeps the earlier proposal.
- **Keep tuning:** The user enters feedback, and the agent produces a new
  proposal. Pi then shows the choices again. Blank feedback starts no run.
- **Cancel:** Pi rewinds the session and submits nothing. Escape has the same
  effect.

If a run ends without a proposal, Pi rewinds the session and submits nothing.
Pi then warns that the agent proposed no prompt. An agent question in plain
text causes this result.

The rewind uses no branch summary. It restores the model context from before
`/tune`, including an empty session. The rewind also keeps the editor text that
the user had before it. The exchange remains in the session tree as an
abandoned branch, and `/tree` can open it.

The instructions live in the extension directory instead of a skill. Pi lists
every skill in each session's startup context, so a skill would add that cost
to every session.

The `pi-tune` flake check runs the extension's unit tests. It also confirms
that the packaged Pi registers the `tune` command in RPC mode.

## Workflow manager

The `workflows` extension adds exclusive, artifact-driven workflow modes.
`Shift+Tab` cycles through `normal` and discovered workflows. Home Manager moves
Pi's thinking-level cycle to `Ctrl+Shift+L`.

Each agent stage runs in a fresh RPC child process with the user's selected
model and thinking level. The parent session stores validated stage artifacts as
non-context custom entries. Global workflows live with the extension. Trusted
projects may add declarative definitions under `.pi/workflows/`.

The bundled `/refine-spec [idea or area]` workflow reads the relevant project
evidence and proposes exact specification edits. The user approves the design
and file list before a bounded writer applies it. With no input, the workflow
selects one clear specification defect.

The bundled `/refine-plan [specification or area]` workflow proposes one concise
implementation plan. The plan names required files, symbols, behavior, data
flow, errors, tests, and documentation changes. Pi keeps the complete proposal
visible while the user approves one plan file before Pi writes it.

Each bundled refinement workflow uses one proposal stage and one writer stage.
It has no separate audit, conversation, retry, or verification pass.

[Pi workflow reference](pi-workflows.md) defines commands, definition fields,
stages, artifacts, safety rules, and limits. [The workflow
explanation](../explanation/pi-workflows.md) describes the architecture.
[Add a project-local Pi workflow](../how-to/add-a-pi-workflow.md) gives the
authoring procedure.

## Brainstorming skill

The global `brainstorming` skill turns an idea into an approved specification
before implementation. Pi inspects project evidence, asks one material question
at a time through `ask_user`, compares viable approaches, and validates the
design at proportionate checkpoints.

The skill blocks implementation until the design receives explicit approval.
It then writes only the design section in the project's specification format,
reviews that file, and requests file approval. In this repository it creates a
short-named file under `specs/` with `Spec`, `Plan`, and `Tasks` sections. The
last two remain empty for the `/refine-plan` workflow.

## OpenPencil integration

The Pi home installs the `openpencil` extension when a home requests Pi and
OpenPencil. The extension lazily starts OpenPencil's stdio MCP client and exposes
one `openpencil` tool. The tool searches the upstream MCP catalog or calls one
exact operation against the trusted project.

Read operations run without a prompt. Every mutation requires interactive user
approval. Noninteractive modes reject mutations. File arguments must remain
inside the trusted project. `save_file` joins Pi's exact-path mutation queue.
The extension disables the unrestricted OpenPencil `eval` operation and stops
its MCP child during session shutdown.

The OpenPencil program installs the desktop editor, `openpencil-mcp`, and
`openpencil-mcp-http`. The MCP process receives the current trusted project as
`OPENPENCIL_MCP_ROOT`. The desktop app must be open with a document loaded for
live canvas operations.

## Extension updates

Each GitHub extension input follows its repository's default branch.
`nix flake update` moves these inputs with llm-agents.nix, so `nr` updates them
with Pi. Each build reads its version from the extension's `package.json`.

`pi-usage-limits` is the exception. It exists only as an npm tarball, and the
tarball URL names version `0.1.4`. A new release requires a URL change.

An upstream `pi-usage-bar`, `pi-usage-limits`, or `pi-tidy-tools` change can stop
a local patch from applying. The home build then fails.

## Web extensions

Both extension sources are non-flake inputs:

- `pi-web-access`: `web_search`, content extraction, PDFs, GitHub, and video
  handling.
- `pi-agent-browser-native`: the native `agent_browser` tools for JavaScript
  rendering and interactive browser workflows.

Nix builds both with `buildNpmPackage` from each upstream `package-lock.json`.
The builds need no hash in this repository. Nix compiles
`pi-agent-browser-native` to `dist/`. Nix removes pi-web-access's development
packages and its copies of the libraries Pi supplies. Small generated
`index.ts` files under `~/.pi/agent/extensions/` import each extension from its
immutable store path.

The `pi-agent-browser-native` build removes the version from each top-level npm
`overrides` key. `importNpmLock` replaces direct dependency versions with store
paths, and npm rejects a versioned key that no longer matches.

## Side questions

`pi-btw` is a non-flake input that tracks its default branch. Its `/btw` commands
ask a side question in a separate sub-session while the main agent keeps
working. pi-btw has only peer dependencies, so a generated `index.ts`
re-exports `extensions/btw.ts` directly. pi-btw loads no extensions into its
side sessions unless a `btw.json` file lists them.

The local `status` extension adds `/status`. That command dispatches
`/btw:new` with a fixed question. The question asks for a fast, tool-free
summary of the run since the later of the last user message and the last
`ask_user` answer. `/status` uses `/btw:new` because that command reseeds the
side thread from the current session. A reused `/btw:ask` thread keeps the
context from its first question. The `pi-status` check runs the extension tests
and confirms that headless pi registers `/status`.

## Subagents

`pi-subagents` is a non-flake input. Nix installs
its runtime dependencies from the upstream lockfile without development
packages or physical copies of the libraries Pi supplies.

Home Manager installs a store-backed entry point at
`~/.pi/agent/extensions/subagent/index.ts`. The package discovers its bundled
agents from its immutable store directory. User and trusted-project agent
definitions can override bundled agents.

The bundled roles include `scout`, `researcher`, `evidence-auditor`, `worker`,
`reviewer`, `oracle`, and `delegate`. The research roles use the installed
`pi-web-access` extension. Foreground children run inside the parent Pi
process. Background children use a detached runner. Upstream fully validates
standalone background execution only with official Pi 0.86.1 on Linux x64.
This Nix package is outside that support target.

Home Manager also links the `council-mode` skill and all six bundled prompt
templates. The templates add `/council`,
`/gather-context-and-clarify`, `/parallel-cleanup`, `/parallel-research`,
`/parallel-review`, and `/review-loop`.

The extension registers these management commands:

- `/subagents` lists available agents.
- `/subagents guide [topic]` opens the installed reference.
- `/subagents doctor` checks the setup.
- `/subagents fleet` inspects active children.

Installing the extension does not start agents or enable automatic reviews.
Delegation requires a user request or applicable instructions. Model selection,
agent overrides, and other subagent settings remain user-owned. Pi's mutable
`settings.json` contains no package declaration for this extension.

The `pi-third-party-extensions` flake check loads every third-party extension
with the packaged Pi executable. Pi fails the check when an extension does not
load. The check also verifies command registration. It also checks bundled resources and the absence
of physical host-library copies. It does not make model requests or validate
background execution.

## Provider and usage extensions

Five more third-party extension sources are non-flake inputs. Home
Manager writes store-backed entry points under `~/.pi/agent/extensions/`.
Pi's mutable `settings.json` contains no package declarations for them.

- `pi-anthropic-auth` shapes Anthropic OAuth requests while leaving API
  key requests unchanged.
- Pi uses `pi-claude-bridge` to expose Claude Code models.
  Pi registers those models under `claude-bridge`.
  Nix builds the runtime dependencies.
  Nix removes physical copies of the libraries Pi supplies.
- `pi-usage` reports provider quota through a usage command.
- `pi-usage-bar` records local token and cost events, adds usage
  reports, and supplies the only custom footer. Its context gauge shows the
  [context warning levels](#context-warning-levels).
- `pi-usage-limits` publishes the active model's subscription limits as
  the `model-usage` extension status. Claude models from any provider show
  five-hour and seven-day utilization. Codex models show the short and weekly
  windows that the provider reports. Each window also shows when it resets.
  Unsupported models and request failures remain visible as extension
  statuses.

`pi-usage-limits` refreshes at session startup, after model changes, and after
agent runs settle. Refreshes run only in TUI mode and do not block Pi. A shared
60-second disk cache at `~/.pi/agent/cache/pi-usage-limits.json` limits requests
across concurrent Pi sessions.

The build patches the Claude quota query to use Pi's `anthropic` login. Upstream
runs the Claude Agent SDK, which needs a separate Claude Code login. The patch
sends the Pi OAuth token to the `api/oauth/usage` endpoint that Claude Code
calls. Anthropic does not document that endpoint, so the patch may need an
update after an API change. If Pi has no Anthropic login, the status shows
`Claude: run /login anthropic`.

A second patch adds a reset countdown and a local reset time to each window:

```text
5h: 75% ↻2h53m 13:30, 7d: 12% ↻1d4h Mon 15:00
```

- The reset time omits the weekday when the reset falls on the current day.
- The reset time uses the 24-hour clock.
- The patch rounds each reset time to the nearest minute.
- The countdown counts whole clock minutes. The current time plus the
  countdown equals the reset time.
- The extension redraws the status every minute from the last result. This
  redraw keeps the countdown current while Pi is idle and sends no request.

The build runs a test for the reset format and fails when the format is wrong.

`pi-usage-bar` renders the `model-usage` status in full at the end of the
second footer line. A narrow terminal cuts the end of that line first, so the
seven-day reset disappears before the five-hour status. The first line's
`extensions` segment holds every other extension status, truncated to 28
visible columns. When `/usage segments second-line off` hides the second line,
the limits status returns to that segment with the same truncation. The footer
removes status colors. A build test checks this placement.

The quota extension does not replace the footer or alter RPC, print, and JSON
behavior.

`pi-usage` and `pi-usage-bar` both register `usage`. Pi disambiguates the
commands as `usage:1` and `usage:2`.

### Context warning levels

The footer's context gauge tells the user when to start a new session. Pi does
not compact automatically, so these levels replace that safeguard. The level
depends on the share of the context window in use:

| Used context | Gauge color | Warning text |
|---|---|---|
| below 20% | green (`success`) | none |
| 20% to below 50% | yellow (`warning`) | `consider new session` |
| 50% and above | red (`error`) | `start new session` |

- The levels use the unrounded percentage. A context at 49.6% displays `50%`
  but stays yellow.
- Each boundary takes the higher level. Exactly 20% is yellow, and exactly 50%
  is red.
- The warning text follows the gauge inside the context segment and has the
  gauge color, for example `███░░░░░░░ 34% (200k) consider new session`.
- Footer truncation removes the end of the line first. Later segments therefore
  disappear before the warning text.
- When Pi reports no usage, the gauge stays muted and shows no warning text.
- Other footer segments keep their upstream colors.

Nix builds `pi-usage-bar` with a context-warning patch. The build also runs a
footer test, which fails the build when a level renders the wrong color or
text.

Home Manager activation sets `warningThreshold` to 20 and `errorThreshold` to
50 in `~/.pi/agent/pi-usage-bar/config.json`. It preserves the other keys. The
file stays mutable because `/usage` commands save their settings there. A saved
config overrides the upstream defaults, so a patched default alone would not
set the levels. A `/usage` change to either threshold lasts only until the next
activation.

Home Manager activation merges the Nix `claude` executable path into
`~/.pi/agent/claude-bridge.json`. The file stays mutable so Claude Bridge can
record notice fields and users can set other bridge options.

## Neovim ACP adapter

`pi-acp` comes from llm-agents.nix. Upstream Pi exposes `pi --mode rpc`, while
codecompanion.nvim speaks the standard Agent Client Protocol. `pi-acp` bridges
the two JSON protocols over stdio.

For homes with Pi enabled, the nvf module activates the CodeCompanion plugin.

The custom `pi` ACP adapter launches `pi-acp` with embedded context enabled. Pi
is the default chat adapter.

CodeCompanion receives streamed messages, tool activity, file diffs, model and
thinking options, slash commands, and persistent Pi sessions.

`<leader>an` creates a new chat, while `<leader>at` toggles the most recent chat.
`<leader>ab` attaches the current buffer as CodeCompanion context instead of
copying its text into the chat. Pi continues to execute filesystem and shell
tools locally. ACP filesystem and terminal delegation are not enabled.

## Typed-link navigation

The `typed-links` extension resolves the shared `[[type:name]]` convention
through the `follow_link` tool. Pi supports four link types:

- `skill`: loads a skill body and optional arguments.
- `command`: expands a Pi prompt template and its arguments.
- `spec`: loads a project specification.
- `doc`: loads a project documentation page.

Pi treats every other type as foreign and never guesses its targets. It ignores
typed-link examples inside Markdown code spans and fences. OpenPencil resources
remain ordinary project paths and identifiers rather than typed-link resources.

Home Manager builds the global registry at
`~/.pi/agent/link-registry.json` from:

- Pi skills under `modules/programs/pi/config/skills/`, which hold the writing,
  comment, and documentation policies as well as the Pi-specific skills
- Pi prompt templates under `modules/programs/pi/config/prompts/`

These two roots are the only sources. The `pi-typed-links` check pins the
complete set of global resource ids. It also requires an empty scanner
diagnostic list. It then asserts that the compiler read every entry from inside
one of those roots. Any resource that Pi does not own therefore fails the check.

The check also parses each resource's frontmatter with `yq`. The registry's own
frontmatter parser is lenient, but Pi drops any resource whose frontmatter is
not valid YAML. For example, a plain `description` value that contains `: `
fails. A folded `>` scalar must hold such prose.
The manifest contains metadata and immutable source paths, not resource bodies.

The same dependency-free compiler scans these project paths after Pi trusts the
project:

- `.agents/skills/**/SKILL.md`
- `.pi/skills/**/SKILL.md`
- `.pi/prompts/*.md`
- `specs/**/*.md`
- `docs/**/*.md`

Global and project registries remain separate. Links from a registered resource
resolve inside its own layer. Pi reports an unqualified user link as ambiguous
when it matches both layers. Ordinary `read` results containing supported links
gain a compact footer with canonical targets, but no target loads automatically.

At session startup, Pi reports the global and project entry counts and the
registry diagnostic total. It uses a warning when that total is nonzero. The
total combines scanner diagnostics with malformed or missing typed-link edges.

`/links` reports registry counts, `/links unresolved` lists diagnostics,
`/links <type>:<name>` inspects one resource, and `/links reload` reloads Pi's
resources and rescans the project. Tool output follows Pi's standard truncation
limits and points to the full source path when truncated.

Home Manager links every directory under `modules/programs/pi/config/skills/`
into `~/.pi/agent/skills/`, so every skill there is global. Each skill's name
and description enter the system prompt, and its body loads only through a
typed link. The `global:skill:pi-config` skill states that a new skill is
global unless the user says otherwise when creating it. Extension designs
must decide whether they introduce a durable resource kind that needs a
typed-link adapter.

## Configuration skills

Four global skills cover the Nix configuration itself:

- `global:skill:machine-layout` states that one repository is the root of all
  system configuration, where it is on each platform, which hosts exist, and
  that the user alone applies a change. It is not named `nix-config` because
  the repository's project skill `.agents/skills/nix-config` has that name.
  Pi keeps only the first of two skills with one name and warns.
- `global:skill:system-config` holds the repository's structure, the three
  declarations, the editing rules, the procedure for each kind of change, and
  the dry-build validation commands.
- `global:skill:pi-config` covers Pi's own configuration under
  `modules/programs/pi/`: the addendum, the context file, prompts, skills,
  extensions, and the registry test that pins the skill set.
- `global:skill:neovim` covers Neovim configuration with nvf's standalone
  builder.

The Pi skills link back to `global:skill:system-config` and
`global:skill:machine-layout`, so every change to Pi goes through the
repository.
`global:skill:writing-pi-extensions` and `global:skill:writing-pi-agents` link
to `global:skill:pi-config`.

Subagent profiles live under `modules/programs/pi/config/agents/<name>.md`.
Home Manager links each file into `~/.pi/agent/agents/`, where a profile with
a bundled agent's name replaces it. `global:skill:writing-pi-agents` states
the frontmatter fields and the council advisor convention.
[Pi typed-link navigation](../explanation/pi-typed-links.md) explains the
registry's design.

## System prompt

Pi assembles its system prompt from named sections in a fixed order. The
`preamble` is one identity sentence. `tools`, `rules`, and `docs` describe the
tools, their guidelines, and where Pi's own documentation lives. `addendum`
holds the managed `~/.pi/agent/APPEND_SYSTEM.md`. `project_context` holds the
managed `~/.pi/agent/AGENTS.md` and any project `AGENTS.md`. `skills` lists the
name and description of each skill linked under `~/.pi/agent/skills/`. `cwd`
closes the prompt.

`modules/programs/pi/config/APPEND_SYSTEM.md` supplies the addendum. It states
how Pi refines its picture of the task, when it asks the user, when it checks
the web before relying on memory, what it confirms before an irreversible
action, how it explains, and which approach it prefers. Its `Skills` section
requires Pi to load `global:skill:writing-code` before writing or changing
code, `global:skill:writing-tests` before tests, and
`global:skill:writing-comments` before comments. Those three skills hold the
detailed house style and reach Pi only through the typed-link registry, so
they cost no prompt tokens until loaded.

A trusted project's `.pi/APPEND_SYSTEM.md` replaces the global addendum rather
than extending it. No project in this flake carries one. A `SYSTEM.md` would
replace the preamble and drop the `tools`, `rules`, and `docs` sections, so the
module does not manage one.

## Documentation workflow

Two skills split the documentation discipline: one for reading documentation
and one for writing it. The managed `~/.pi/agent/AGENTS.md` requires Pi to load
`global:skill:reading-documentation` before using code for high-level project
navigation, and `global:skill:writing-documentation` after changing code.

The reading skill defines these requirements:

- Pi reads the project's documentation first and uses code for low-level
  implementation details.
- Missing high-level information found in code becomes a reported
  documentation gap, classified as a reference gap, a how-to gap, stale
  documentation, or misplaced documentation.
- A read-only investigation never creates a documentation system.

The writing skill defines these requirements:

- Existing project architecture, terms, style, and tooling take precedence.
- Pi recommends Diátaxis only when the user starts or refactors a
  documentation system.
- Pi corrects verified documentation errors during the same task.
- Every code change receives a documentation pass before completion.
- Each new capability receives durable documentation in the same task.
- A project without documentation receives the minimum required Diátaxis
  structure after Pi adds code.

Both skills link to `global:skill:diataxis`, which defines the four
documentation types and their placement rules. The writing skill builds a
page's content and applies its form through `global:skill:writing`. Pi runs
`pi-writing-lint` on changed Markdown and plain-text files.

## Writing system

The managed global context file `~/.pi/agent/AGENTS.md` contains one writing
route. Pi follows `global:skill:writing` before it writes or revises prose. The
route covers user output, documentation, comments, plans, reviews, and interface
text.

The skill holds two policies in one body. The substance policy controls
purpose, claims, support, relations, consequences, and artifact order. The form
policy controls terms, vocabulary, sentences, voice, lists, paragraphs, and
protected text. It omits the reply rules that the system prompt addendum
already states. Two artifacts load a further policy through a typed link:

- `global:skill:writing-comments` controls whether a code comment exists and
  what it says.
- `global:skill:writing-documentation` controls documentation architecture
  and placement when those decisions are part of the task.

Policy bodies remain outside startup context. Pi loads each selected body at
most once per task.

The `pi-writing-lint` command checks Markdown, plain text, or standard input. It
returns `0` without diagnostics, `1` with diagnostics, and `2` for input errors.
Use `--json` for structured output. Deterministic and heuristic diagnostics both
produce exit code `1`. Heuristic diagnostics include a `candidate` marker.

Pi runs the linter after it changes a supported standalone prose file. Embedded
comments and interface strings use model review because a whole source file
mixes code with prose. User output uses an internal final check because Pi has no
safe revise-before-send event.

The global `/writing-review [scope]` prompt reviews substance before form. Its
default scope is prose changed in `git diff HEAD`. A supplied path, directory,
or range replaces the default.

The design rationale is in
[Pi's writing system](../explanation/pi-writing-system.md).

## Comment policy

The writing router and the system prompt's `Skills` section both send Pi to
`global:skill:writing-comments` before it writes, changes, or reviews a code
comment. The skill is one document: a comment exists only to say why one side
of a trade-off was chosen or why surprising code is right, a doc comment states
what the signature cannot, and sections cover rationale, invariants,
workarounds, doc comments, structural markers, task markers, verbatim
directives and provenance, and disabled code. Ordinary prose targets one line
and has a two-line ceiling.

The global `/comment-review [scope]` prompt conforms comments automatically. Its
default scope is comments added, deleted, or modified in `git diff HEAD`. A
supplied path or range replaces that default. Naming a file reviews every
comment in it. The workflow changes comments only, works deletion-first, and
preserves functional directives and legal or generated provenance verbatim.

## Secret handling

The managed `~/.pi/agent/AGENTS.md` forbids Pi to read a secret's value into
its context. Pi never reads a private key, credential, token, or decrypted
secret file. It never runs a command whose output contains a secret's value.
Pi may inspect metadata such as paths, permissions, and Git status. When a task
needs a value, Pi asks the user to run that step.

The rule is an instruction,
not enforcement. The `600` mode on `secrets/keys.txt` does not stop Pi. The
desktop role sets `security.sudo.wheelNeedsPassword = false`, so Pi can read the
file through `sudo`.

## Managed policy

Home Manager owns the following focused policy and integration files:

- `~/.pi/agent/mcp.json` conditionally registers the Home Assistant MCP server.
  `programs.home-assistant.enableMcpIntegration` controls this file. Linux also
  requires `programs.home-assistant.enable`. When
  `programs.home-assistant-filesystem.enable` is active, the same file adds a
  filesystem MCP server rooted at `/mnt/home-assistant-www`. Home Manager does
  not manage the OAuth tokens in `~/.pi/agent/mcp-auth.json`. See the [Home
  Assistant control app](home-assistant.md).
- `~/.pi/web-search.json` selects Exa, disables the interactive curator with
  `workflow = "none"`, and forbids browser-cookie extraction. This makes
  unattended runs return raw evidence to the main agent.
- `~/.pi/config/pi-agent-browser-native/config.json` disables that extension's
  companion search tool. pi-web-access owns search. `agent_browser` remains the
  JavaScript-capable fallback.

API keys are not stored in Nix. pi-web-access reads `EXA_API_KEY`,
`BRAVE_API_KEY`, and its other supported provider variables from the process
environment. Add credentials through sops-nix when needed.

Nix does not manage Pi's authentication, model catalog, or session state. Each
machine with the integration enabled authenticates once with
`pi mcp login home-assistant`. The module also leaves
`~/.pi/agent/settings.json` mutable except for `shellPath`,
`compaction.enabled`, and `hideThinkingBlock`. Users can change every other setting through
`/settings`.

A Home Manager activation merges `shellPath` into the live JSON when the home
enables Fish. It removes only that key when the home disables Fish.

A second activation always sets `compaction.enabled` to `false`. It preserves
the other `compaction` keys. The setting has these effects:

- Pi never compacts at the size threshold.
- Pi skips its compact-and-retry recovery on context overflow. A full context
  therefore shows a provider error.
- Manual `/compact` remains available.

The [context warning levels](#context-warning-levels) prompt a new session
before the context fills. A `/settings` change to `compaction.enabled` lasts
only until the next activation. Existing Pi processes require a restart after
activation to read the key.

Each activation that edits Pi JSON refuses malformed JSON and symbolic links
instead of replacing them. This rule covers the shell, compaction, Claude
Bridge, usage-bar threshold, tidy-tools, and hide-thinking activations. Do not
save `/settings`, `/usage`, or `/tidy` changes during home activation because
Pi and Home Manager do not share a lock.

A trusted project's `.pi/settings.json` can override the global shell path for
user `!` commands. The agent's `bash` tool ignores that override. The patched
extension reads only the global value because it loads before it can check
project trust.

The managed path names the Fish package selected by Home Manager. Pi starts
Fish non-interactively, so normal shell initialization and autoloaded functions
such as `nr` remain available. Interactive aliases, prompts, completions,
keybindings, and plugin setup remain inactive. The generated global context
tells Pi to use Fish syntax only when the home enables Fish. Existing Pi
processes require a restart after home activation to read the changed setting.

The module owns the extension entry points, global context, link manifest,
prompts, writing linter, and focused skill links. It also owns the two web policy
files above.

## The numtide cache aspect

`flake.modules.generic.numtide-cache`, in the same file, appends
`https://cache.numtide.com` and its trusted key to the daemon settings. Hosts
import it at system scope. Homes never do. It reaches the daemon on the next
system rebuild.
