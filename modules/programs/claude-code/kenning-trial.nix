{
  # ==========================================================================
  # TEST: kenning trial. REMOVE THIS FILE WHEN THE TRIAL ENDS.
  # ==========================================================================
  # Loads the kenning trial skills and role agents into Claude Code, and adds
  # the kenning hooks, for jake.neau on cedar only. Each skill and agent is an
  # out-of-store symlink into the kenning checkout, so an edit there needs no
  # rebuild. To end the trial, delete this file, run `hr`, and delete the
  # kenning-hook entries under UserPromptSubmit and SessionEnd in
  # ~/.claude/settings.json: no global policy sets those events, so `hr` leaves
  # them in place.
  flake.programs.kenning-trial = {
    shared.install = [ "home" ];
    hasEnableOption = false;
    # Config only: without this the generated toggle would install pkgs.kenning-trial.
    shared.packages = _: [ ];
    shared.config =
      {
        config,
        lib,
        pkgs,
        ...
      }:
      let
        checkout = "${config.home.homeDirectory}/Projects/kenning";
        link = path: {
          source = config.lib.file.mkOutOfStoreSymlink "${checkout}/${path}";
        };
        skills = [
          "kenning-read"
          "kenning-write"
          "kenning-session"
          "kenning-maintain"
          "probe"
          "map"
          "teach-plan"
          "explain"
          "review"
        ];
        agents = [
          "kenning-drafter"
          "kenning-adversary"
          "kenning-planner"
        ];
        hook = event: {
          hooks = [
            {
              type = "command";
              command = "${checkout}/scripts/kenning-hook ${event}";
              async = true;
            }
          ];
        };
        kenningHooks = {
          UserPromptSubmit = [ (hook "prompt") ];
          Stop = [ (hook "stop") ];
          SessionEnd = [ (hook "end") ];
        };
      in
      {
        home.file =
          lib.genAttrs' skills (name: lib.nameValuePair ".claude/skills/${name}" (link "skills/${name}"))
          // lib.genAttrs' agents (
            name: lib.nameValuePair ".claude/agents/${name}.md" (link "agents/${name}.md")
          );

        # Runs after the global policy merge, whose jq `*` replaces the Stop array wholesale.
        # Removing each entry before appending it keeps repeated `hr` runs from duplicating it.
        home.activation.kenningTrialHooks = lib.hm.dag.entryAfter [ "claudeCodeSettingsPolicy" ] ''
          settings="$HOME/.claude/settings.json"
          tmp="$(mktemp)"
          ${pkgs.jq}/bin/jq --argjson add ${lib.escapeShellArg (builtins.toJSON kenningHooks)} \
            'reduce ($add | to_entries[]) as $e (.; .hooks[$e.key] = ((.hooks[$e.key] // []) - $e.value) + $e.value)' \
            "$settings" > "$tmp"
          mv "$tmp" "$settings"
        '';
      };
  };

  flake.users."jake.neau".hosts.cedar.programs = [ "kenning-trial" ];
}
