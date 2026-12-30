{ inputs, ... }: {
  # Claude Code: Anthropic's terminal coding assistant.
  #
  # Cross-platform: nixpkgs builds claude-code on both Linux and macOS, so
  # one declaration installs it per-user on both platforms, for whichever
  # users list it in flake.users.<name>.programs. The nvf editor integration
  # (claudecode.nvim, modules/programs/nvf) spawns this same `claude` CLI.
  #
  # Configuration lives in the user's home folder at its upstream default
  # (~/.claude) — `configDir` is left untouched so the existing config, memory
  # and project history keep working and no CLAUDE_CONFIG_DIR is exported.
  #
  # The extra config (agents/commands/hooks/rules/skills/context) is authored
  # as plain files in ./config and inlined declaratively: each file is read
  # into a string and handed to the module's *content* options (`agents`,
  # `commands`, …). We deliberately avoid the `agentsDir`/`commandsDir`/… "Dir"
  # options because those symlink a whole source directory into ~/.claude; here
  # home-manager instead materialises each file from its text, so the config is
  # shared across machines through the flake rather than via a symlink farm.
  flake.programs.claude-code = {
    shared.install = [ "home" ];
    # home-manager's real programs.claude-code module supplies the enable
    # toggle, so hasEnableOption keeps its default.
    shared.config =
      {
        pkgs,
        lib,
        config,
        ...
      }:
      let
        # Source tree for the declarative config (see ./config/README.md).
        configSrc = ./config;

        # Markdown folders (agents, commands, rules): map each `<name>.md` to
        # { <name> = <file contents> }. `.gitkeep` and any non-markdown file are
        # ignored, so an otherwise-empty folder yields {} (the option default).
        readMarkdown =
          dir:
          lib.mapAttrs'
            (name: _: lib.nameValuePair (lib.removeSuffix ".md" name) (builtins.readFile (dir + "/${name}")))
            (
              lib.filterAttrs (name: type: type == "regular" && lib.hasSuffix ".md" name) (builtins.readDir dir)
            );

        # Hooks keep their full filename (the module writes hooks/<name> verbatim
        # and marks it executable), so map filename -> contents and skip .gitkeep.
        readHooks =
          dir:
          lib.mapAttrs (name: _: builtins.readFile (dir + "/${name}")) (
            lib.filterAttrs (name: type: type == "regular" && name != ".gitkeep") (builtins.readDir dir)
          );

        # Each subdirectory of skills/ is one skill; inline its SKILL.md as a
        # string (the module writes skills/<name>/SKILL.md). This single-file form
        # is the trade-off for not symlinking: a skill that ships supporting files
        # alongside SKILL.md would need the directory form instead.
        readSkills =
          dir:
          lib.mapAttrs (name: _: builtins.readFile (dir + "/${name}/SKILL.md")) (
            lib.filterAttrs (_: type: type == "directory") (builtins.readDir dir)
          );

        # Global context (CLAUDE.md). Empty file -> "" -> nothing is written.
        context = builtins.readFile (configSrc + "/CLAUDE.md");

        # Auto-allow sandboxed bash: read-only commands, plus network to the
        # allowlisted domains in ./_sandbox-allowed-domains.nix. Writes and any
        # non-allowlisted host still fall back to a permission prompt.
        settingsPolicy.sandbox = {
          enabled = true;
          autoAllowBashIfSandboxed = true;
          network.allowedDomains = import ./_sandbox-allowed-domains.nix;
        };

        # Stops self-written per-project notes only; CLAUDE.md and rules still load.
        settingsPolicy.autoMemoryEnabled = false;

        # The default reads AGENTS.md only in projects without a CLAUDE.md.
        settingsPolicy.instructionFiles = "claude-md-and-agents-md";

        # Force-enable plugins. Claude Code never auto-fetches plugins from settings
        # alone, so each machine's cache is populated once via `claude plugin install
        # <plugin>@claude-plugins-official`; these entries just keep them enabled
        # across rebuilds and machines.
        settingsPolicy.enabledPlugins."security-guidance@claude-plugins-official" = false; # removed; false keeps it off on machines that still cache it
        settingsPolicy.enabledPlugins."code-simplifier@claude-plugins-official" = false; # disabled: JS/TS-flavored, redundant with comment-style-enforcer + code-reviewer, fires proactively
        settingsPolicy.enabledPlugins."claude-md-management@claude-plugins-official" = true; # CLAUDE.md audit/maintenance

        # Points at the script materialised by home.file below; shows real
        # subscription usage from Claude Code's own /usage payload on stdin.
        settingsPolicy.statusLine = {
          type = "command";
          command = "${config.home.homeDirectory}/.claude/statusline-usage.sh";
          padding = 0;
        };

        # Declarative hook registration, deep-merged into settings.json by the same
        # policy path as the keys above. jq's `*` replaces arrays wholesale, so each
        # event must list its COMPLETE set — anything omitted here is dropped.
        settingsPolicy.hooks =
          let
            cmd = command: {
              inherit command;
              type = "command";
              timeout = 10;
            };
          in
          {
            # Auto-approves ClickUp's read tools and escalates every other one to
            # the user, because ClickUp grants no read-only scope of its own.
            PreToolUse = [
              {
                matcher = "mcp__(plugin_hm_)?clickup__.*";
                hooks = [ (cmd "~/.claude/hooks/clickup-read-only") ];
              }
            ];
            # The merge never removes a key, so empty lists clear the hooks an
            # earlier policy registered for these events.
            PostToolUse = [ ];
            Stop = [ ];
            # Claude Code does not discover .agents/skills/; list those skills
            SessionStart = [
              {
                hooks = [ (cmd "~/.claude/hooks/agents-skills-context") ];
              }
            ];
          };

        # LSP servers mirroring every language nvf configures an LSP for
        # (modules/programs/nvf). Commands are pinned to absolute store paths so
        # the `claude` process always resolves them regardless of PATH.
        lspServers = {
          bash = {
            command = "${pkgs.bash-language-server}/bin/bash-language-server";
            args = [ "start" ];
            extensionToLanguage = {
              ".sh" = "shellscript";
              ".bash" = "shellscript";
            };
          };
          clang = {
            command = "${pkgs.clang-tools}/bin/clangd";
            args = [ ];
            extensionToLanguage = {
              ".c" = "c";
              ".h" = "c";
              ".cc" = "cpp";
              ".cpp" = "cpp";
              ".hpp" = "cpp";
            };
          };
          css = {
            command = "${pkgs.vscode-langservers-extracted}/bin/vscode-css-language-server";
            args = [ "--stdio" ];
            extensionToLanguage = {
              ".css" = "css";
              ".scss" = "scss";
              ".less" = "less";
            };
          };
          dart = {
            command = "${pkgs.dart}/bin/dart";
            args = [ "language-server" ];
            extensionToLanguage = {
              ".dart" = "dart";
            };
          };
          go = {
            command = "${pkgs.gopls}/bin/gopls";
            args = [ ];
            extensionToLanguage = {
              ".go" = "go";
            };
          };
          html = {
            command = "${pkgs.vscode-langservers-extracted}/bin/vscode-html-language-server";
            args = [ "--stdio" ];
            extensionToLanguage = {
              ".html" = "html";
            };
          };
          java = {
            command = "${pkgs.jdt-language-server}/bin/jdtls";
            args = [ ];
            extensionToLanguage = {
              ".java" = "java";
            };
          };
          json = {
            command = "${pkgs.vscode-langservers-extracted}/bin/vscode-json-language-server";
            args = [ "--stdio" ];
            extensionToLanguage = {
              ".json" = "json";
              ".jsonc" = "jsonc";
            };
          };
          lua = {
            command = "${pkgs.lua-language-server}/bin/lua-language-server";
            args = [ ];
            extensionToLanguage = {
              ".lua" = "lua";
            };
          };
          markdown = {
            command = "${pkgs.marksman}/bin/marksman";
            args = [ "server" ];
            extensionToLanguage = {
              ".md" = "markdown";
              ".markdown" = "markdown";
            };
            # marksman reads our [[type:name]] links as wikilinks and flags each as a
            # broken reference, with no per-link escape; disabling diagnostics silences
            # them while keeping navigation/hover.
            diagnostics = false;
          };
          nix = {
            command = "${pkgs.nil}/bin/nil";
            args = [ ];
            extensionToLanguage = {
              ".nix" = "nix";
            };
          };
          python = {
            command = "${pkgs.pyright}/bin/pyright-langserver";
            args = [ "--stdio" ];
            extensionToLanguage = {
              ".py" = "python";
            };
          };
          rust = {
            command = "${pkgs.rust-analyzer}/bin/rust-analyzer";
            args = [ ];
            extensionToLanguage = {
              ".rs" = "rust";
            };
            # Checks keep their own build dir so they never wait on the lock
            # of a build-dir that a parent .cargo/config.toml shares with builds.
            initializationOptions.cargo.extraEnv.CARGO_BUILD_BUILD_DIR = "{workspace-root}/target/rust-analyzer";
          };
          svelte = {
            command = "${pkgs.svelte-language-server}/bin/svelteserver";
            args = [ "--stdio" ];
            extensionToLanguage = {
              ".svelte" = "svelte";
            };
          };
          toml = {
            command = "${pkgs.taplo}/bin/taplo";
            args = [
              "lsp"
              "stdio"
            ];
            extensionToLanguage = {
              ".toml" = "toml";
            };
          };
          typescript = {
            command = "${pkgs.typescript-language-server}/bin/typescript-language-server";
            args = [ "--stdio" ];
            extensionToLanguage = {
              ".ts" = "typescript";
              ".tsx" = "typescriptreact";
              ".js" = "javascript";
              ".jsx" = "javascriptreact";
              ".mts" = "typescript";
              ".cts" = "typescript";
            };
          };
          yaml = {
            command = "${pkgs.yaml-language-server}/bin/yaml-language-server";
            args = [ "--stdio" ];
            extensionToLanguage = {
              ".yaml" = "yaml";
              ".yml" = "yaml";
            };
          };
        };
      in
      {
        programs.claude-code = {
          enable = true;

          # Pull MCP servers declared in `programs.mcp.servers` into Claude Code's
          # config. No-op until that module is enabled with servers; wired here so
          # adding one elsewhere is automatically picked up.
          enableMcpIntegration = true;

          inherit context lspServers;

          # NOTE: settings.json is deliberately NOT managed via the module's
          # `settings` option, which writes a read-only Nix-store symlink — Claude
          # Code mutates that file at runtime (effort level, theme), so that would
          # freeze those knobs. Policy keys are instead merged in at activation
          # (see home.activation.claudeCodeSettingsPolicy below).

          # Declarative config inlined from ./config (see helpers above).
          agents = readMarkdown (configSrc + "/agents");
          commands = readMarkdown (configSrc + "/commands");
          rules = readMarkdown (configSrc + "/rules");
          hooks = readHooks (configSrc + "/hooks");
          skills = readSkills (configSrc + "/skills");
        };

        # Writing skills invoke `claude-writing-lint`, so it must be on PATH. The
        # declaration's `packages` applies only when hasEnableOption = false.
        home.packages = [ inputs.self.packages.${pkgs.stdenv.hostPlatform.system}.claude-writing-lint ];

        # MCP servers (flow into Claude via enableMcpIntegration above). mcp-nixos:
        # live search of nixpkgs packages and NixOS/home-manager/nix-darwin options,
        # so Claude looks them up instead of guessing. No credentials needed.
        programs.mcp = {
          enable = true;
          # A fastmcp test rejects a field that mcp 1.30.0 added (NixOS/nixpkgs#607352), so
          # skip its tests; the warning below says when to restore pkgs.mcp-nixos.
          servers.nixos.command = lib.getExe (
            pkgs.mcp-nixos.override {
              python3Packages = pkgs.python3Packages.overrideScope (
                _: prev: { fastmcp = prev.fastmcp.overridePythonAttrs { doCheck = false; }; }
              );
            }
          );

          # ClickUp's first-party remote server. Auth is OAuth-only (it rejects
          # personal API tokens), so no secret belongs here — authorize once per
          # machine with `/mcp` in a Claude Code session.
          servers.clickup.url = "https://mcp.clickup.com/mcp";
        };

        warnings =
          let
            lastBrokenVersion = "3.4.7";
            inherit (pkgs.python3Packages.fastmcp) version;
          in
          lib.optional (version != lastBrokenVersion) ''
            fastmcp changed from ${lastBrokenVersion} to ${version}, but mcp-nixos still builds it without tests.
            Check whether its tests pass now. From the repository root, run:
              nix build --inputs-from . nixpkgs#mcp-nixos --no-link
            If it fails, set lastBrokenVersion to "${version}" in modules/programs/claude-code/claude-code.nix.
            If it builds, change servers.nixos.command there back to lib.getExe pkgs.mcp-nixos and delete this warning.
          '';

        # Merge our policy into the live settings.json rather than owning the file:
        # Claude rewrites it at runtime, so a read-only symlink would freeze theme/effort/hooks.
        home.activation.claudeCodeSettingsPolicy = lib.hm.dag.entryAfter [ "writeBoundary" ] ''
          settings="$HOME/.claude/settings.json"
          mkdir -p "$(dirname "$settings")"
          [ -f "$settings" ] || echo '{}' > "$settings"
          tmp="$(mktemp)"
          ${pkgs.jq}/bin/jq --argjson policy ${lib.escapeShellArg (builtins.toJSON settingsPolicy)} \
            '. * $policy' "$settings" > "$tmp"  # deep-merge, our keys win
          mv "$tmp" "$settings"
        '';

        # Claude Code loads a plugin from every subdirectory of skills/, and a
        # home-manager backup keeps the plugin.json name it copied — so a backup
        # left beside the managed plugin shadows it, and the MCP servers the
        # plugin carries vanish with no error. Move any backup out of the tree
        # rather than deleting it: the clashing content may not be reproducible.
        home.activation.claudeCodeSkillBackups = lib.hm.dag.entryAfter [ "linkGeneration" ] ''
          for backup in "$HOME"/.claude/skills/*.backup; do
            [ -e "$backup" ] || continue
            mkdir -p "$HOME/.claude/skill-backups"
            # Timestamped, so a later clash cannot nest inside an earlier backup
            mv "$backup" "$HOME/.claude/skill-backups/$(basename "$backup").$(date +%s)"
          done
        '';

        # keybindings.json, unlike settings.json, is read-only to Claude Code (it
        # never rewrites it), so a declarative Nix-store symlink is safe here.
        # alt+j/k scroll by line and alt+shift+j/k by half page, in both the
        # fullscreen Scroll view and the Ctrl+O Transcript view.
        home.file.".claude/keybindings.json".text =
          let
            scrollBinds = {
              "alt+k" = "scroll:lineUp";
              "alt+j" = "scroll:lineDown";
              "alt+shift+k" = "scroll:halfPageUp";
              "alt+shift+j" = "scroll:halfPageDown";
            };
          in
          builtins.toJSON {
            "$schema" = "https://www.schemastore.org/claude-code-keybindings.json";
            "$docs" = "https://code.claude.com/docs/en/keybindings";
            bindings = [
              {
                context = "Transcript";
                bindings = scrollBinds;
              }
              {
                context = "Scroll";
                bindings = scrollBinds;
              }
            ];
          };

        # Status line script, materialised from ./config (the claude-code module has
        # no status-line option, so this bypasses it the same way keybindings.json
        # does). settingsPolicy.statusLine above points settings.json at this path.
        home.file.".claude/statusline-usage.sh" = {
          text = builtins.readFile (configSrc + "/statusline-usage.sh");
          executable = true;
        };
      };
  };
}
