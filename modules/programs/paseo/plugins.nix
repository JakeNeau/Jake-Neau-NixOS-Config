{ inputs, lib, ... }:
let
  pluginSources =
    pkgs:
    [
      ./plan-trees
      inputs.paseo-agent-env
      inputs.paseo-doc-viewer
      inputs.paseo-genui
      inputs.paseo-jj-companion
      inputs.paseo-needs-you
      inputs.paseo-project-tree
    ]
    ++ lib.optional pkgs.stdenv.hostPlatform.isLinux inputs.paseo-noctalia-sync;

  pluginId = source: (lib.importJSON "${source}/paseo-plugin.json").id;

  # Modules that Paseo supplies to a plugin at runtime.
  hostModules = [
    "@getpaseo/plugin"
    "@tanstack/react-query"
    "react"
    "react-native"
    "zod"
  ];

  # The bundle uses only runtime packages.
  mkRuntimeModules =
    pkgs: source:
    pkgs.importNpmLock.buildNodeModules {
      npmRoot = source;
      inherit (pkgs) nodejs;
      derivationArgs.npmFlags = [ "--omit=dev" ];
    };

  # Paseo's compiler rescans /nix/store for every import, so an unbundled plugin takes minutes to load.
  mkPlugin =
    pkgs: source:
    pkgs.runCommand "paseo-plugin-${pluginId source}"
      {
        nativeBuildInputs = [ pkgs.esbuild ];
        # Paseo's own modules serve plugins that declare no runtime dependencies.
        NODE_PATH = lib.concatStringsSep ":" (
          lib.optional (
            (lib.importJSON "${source}/package.json").dependencies or { } != { }
          ) "${mkRuntimeModules pkgs source}/node_modules"
          ++ [ "${pkgs.paseo}/lib/paseo/node_modules" ]
        );
      }
      ''
        cp -R ${source} "$out"
        chmod -R u+w "$out"
        cd "$out"
        for entry in index.client.ts index.client.tsx index.server.ts index.server.tsx; do
          [ -e "$entry" ] || continue
          case "$entry" in
            index.client.*) platform=(--platform=neutral --main-fields=module,main) ;;
            index.server.*) platform=(--platform=node) ;;
          esac
          esbuild "$entry" --bundle --format=esm --jsx=automatic --loader:.svg=text \
            "''${platform[@]}" ${lib.escapeShellArgs (map (name: "--external:${name}") hostModules)} \
            --allow-overwrite --outfile="$entry"
        done
      '';

  mkPlugins =
    pkgs:
    lib.listToAttrs (
      map (source: lib.nameValuePair (pluginId source) (mkPlugin pkgs source)) (pluginSources pkgs)
    );

  mkPlanTreesCheck =
    pkgs:
    pkgs.runCommand "paseo-plan-trees" { nativeBuildInputs = [ pkgs.nodejs ]; } ''
      cp -R ${./plan-trees} plan-trees
      chmod u+w plan-trees
      ln -s ${pkgs.paseo}/lib/paseo/node_modules plan-trees/node_modules
      node --experimental-strip-types --test plan-trees/tests/*.test.ts
      touch "$out"
    '';

  mkPluginsCheck =
    pkgs:
    pkgs.runCommand "paseo-plugins" { nativeBuildInputs = [ pkgs.nodejs ]; } ''
      node ${./compile-plugins.mjs} ${pkgs.paseo}/lib/paseo ${pkgs.paseo.version} \
        ${lib.escapeShellArgs (lib.attrValues (mkPlugins pkgs))}
      touch "$out"
    '';
in
{
  flake-file.inputs = {
    paseo-agent-env = {
      url = "github:cleiter/paseo-agent-env";
      flake = false;
    };
    paseo-doc-viewer = {
      url = "github:nkwib/paseo-doc-viewer";
      flake = false;
    };
    paseo-genui = {
      url = "github:anh-chu/paseo-plugin-genui";
      flake = false;
    };
    paseo-jj-companion = {
      url = "github:wuzzeb/jj-companion-paseo";
      flake = false;
    };
    paseo-needs-you = {
      url = "github:multiplehats/paseo-needs-you";
      flake = false;
    };
    paseo-noctalia-sync = {
      url = "github:wlecki/paseo-noctalia-sync";
      flake = false;
    };
    paseo-project-tree = {
      url = "github:Shangshui0302/paseo-project-tree";
      flake = false;
    };
  };

  perSystem = { pkgs, ... }: {
    checks = {
      paseo-plan-trees = mkPlanTreesCheck pkgs;
      paseo-plugins = mkPluginsCheck pkgs;
    };
  };

  # Plugins run unsandboxed, so each user requests them separately from Paseo.
  flake.programs.paseo-plugins = {
    shared.install = [ "home" ];
    hasEnableOption = false;
    shared.packages = _: [ ];

    shared.config =
      {
        pkgs,
        lib,
        config,
        ...
      }:
      let
        plugins = mkPlugins pkgs;
        pluginPath = id: "${config.xdg.dataHome}/paseo/plugins/${id}";
        declaredConfig = pkgs.writeText "paseo-plugins.json" (
          builtins.toJSON {
            pluginsEnabled = true;
            plugins = lib.mapAttrs (id: _: {
              source = "directory";
              path = pluginPath id;
              enabled = true;
            }) plugins;
          }
        );
        writeConfig = pkgs.writeShellApplication {
          name = "paseo-plugins-write-config";
          runtimeInputs = [
            pkgs.coreutils
            pkgs.jq
          ];
          text = ''
            settings="$HOME/.paseo/config.json"
            mkdir -p "$(dirname "$settings")"
            temporary="$(mktemp "$settings.XXXXXX")"
            trap 'rm -f "$temporary"' EXIT

            # Paseo enables its relay when an existing file omits this field.
            existing='{"version":1,"daemon":{"relay":{"enabled":false}}}'
            if [ -e "$settings" ]; then
              existing="$(cat "$settings")"
            fi

            jq --slurpfile declared ${declaredConfig} '. + $declared[0]' <<<"$existing" >"$temporary"
            mv "$temporary" "$settings"
          '';
        };
        # The daemon reads plugin entries only at startup, and a restart would stop running agents.
        applyToDaemon = pkgs.writeShellApplication {
          name = "paseo-plugins-apply";
          runtimeInputs = [ pkgs.paseo ];
          text = ''
            if ! paseo reload >/dev/null 2>&1; then
              echo "Paseo is not running; plugin $1 loads when it starts"
            elif ! paseo plugin reload "$1" >/dev/null 2>&1; then
              paseo plugin install "$2" || echo "Paseo could not load plugin $1" >&2
            fi
          '';
        };
      in
      {
        xdg.dataFile = lib.mapAttrs' (
          id: plugin:
          lib.nameValuePair "paseo/plugins/${id}" {
            source = plugin;
            onChange = "${lib.getExe applyToDaemon} ${
              lib.escapeShellArgs [
                id
                (pluginPath id)
              ]
            }";
          }
        ) plugins;

        # The onChange hooks can start plugins only after this file enables them.
        home.activation.paseoPlugins = lib.hm.dag.entryBetween [ "onFilesChange" ] [ "writeBoundary" ] ''
          $DRY_RUN_CMD ${lib.getExe writeConfig}
        '';
      };

    # Noctalia renders its colors into the file that the noctalia-theme plugin reads.
    linux.config.programs.noctalia.settings.theme.templates.user.paseo = {
      input_path = "${inputs.paseo-noctalia-sync}/noctalia/palette.json.template";
      output_path = "$XDG_STATE_HOME/noctalia-paseo/palette.json";
    };
  };
}
