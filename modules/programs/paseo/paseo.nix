{
  # Paseo: one app for running coding agents. The daemon launches whichever
  # agent CLI is on its PATH, so it needs no per-agent configuration.
  flake.programs.paseo = {
    shared.install = [ "home" ];
    hasEnableOption = false;
    shared.packages = pkgs: [
      pkgs.paseo
      pkgs.paseo-desktop
    ];

    linux.config =
      { pkgs, lib, ... }:
      {
        systemd.user.services.paseo = {
          Unit = {
            Description = "Paseo daemon for coding agents";
            # the session imports the login shell's PATH, which locates the agents
            After = [ "graphical-session.target" ];
          };
          Service = {
            ExecStart = "${lib.getExe pkgs.paseo} daemon run";
            Restart = "on-failure";
          };
          Install.WantedBy = [ "graphical-session.target" ];
        };
      };

    macos.config =
      {
        pkgs,
        lib,
        config,
        ...
      }:
      {
        launchd.agents.paseo = {
          enable = true;
          config = {
            ProgramArguments = [
              (lib.getExe pkgs.paseo)
              "daemon"
              "run"
            ];
            # launchd agents do not inherit the login shell's PATH, which locates the agents
            EnvironmentVariables.PATH = lib.concatStringsSep ":" [
              "${config.home.profileDirectory}/bin"
              "/run/current-system/sw/bin"
              "/nix/var/nix/profiles/default/bin"
              "/usr/bin"
              "/bin"
              "/usr/sbin"
              "/sbin"
            ];
            RunAtLoad = true;
            KeepAlive.SuccessfulExit = false;
          };
        };
      };
  };
}
