{
  # Podman: a daemonless container engine.
  #
  # NixOS: the virtualisation.podman module, with docker CLI compat.
  #        On every workstation via role-desktop.
  # macOS: nixpkgs has no podman module for darwin, so this installs the
  #        pieces by hand: the podman CLI, a `docker` shim, and the
  #        Apple-native VM stack (vfkit + gvproxy) that `podman machine`
  #        uses to run the Linux VM that containers actually live in.
  #        Imported per-host (currently only the work laptop).

  flake.modules.nixos.podman = {
    virtualisation.podman = {
      enable = true;
      dockerCompat = true;
      defaultNetwork.settings.dns_enabled = true;
    };
  };

  flake.modules.darwin.podman = { lib, pkgs, ... }: {
    environment.systemPackages =
      let
        # krunkit needs gfxstream, which clang 23 rejects on darwin (NixOS/nixpkgs#607201).
        # `applehv` never runs krunkit; the warning below says when to restore pkgs.podman.
        podman = pkgs.podman.override { krunkit = null; };

        # Provide a real `docker` binary symlinked to podman, mimicking NixOS's
        # virtualisation.podman.dockerCompat (which is unavailable on darwin).
        docker-podman = pkgs.runCommand "docker-podman" { } ''
          mkdir -p $out/bin
          ln -s ${podman}/bin/podman $out/bin/docker
        '';
      in
      [
        docker-podman # `docker` aliased to podman
        pkgs.docker-compose # Provider for podman compose
        pkgs.gvproxy # Network plumbing for native VMs
        podman # Daemonless container engine
        pkgs.vfkit # Apple's hypervisor for launching native VMs
      ];

    # Watches podman because the pending gfxstream fix keeps gfxstream's version
    warnings =
      let
        lastBrokenVersion = "6.2.1";
      in
      lib.optional (pkgs.podman.version != lastBrokenVersion) ''
        podman changed from ${lastBrokenVersion} to ${pkgs.podman.version}, but it is still built without krunkit.
        Check whether krunkit builds now. From the repository root, run:
          nix build --inputs-from . nixpkgs#krunkit --no-link
        If it fails, set lastBrokenVersion to "${pkgs.podman.version}" in modules/programs/podman/podman.nix.
        If it builds, change the podman override there back to pkgs.podman and delete this warning.
      '';

    # Use Apple-native virtualization for `podman machine`.
    environment.variables.CONTAINERS_MACHINE_PROVIDER = "applehv";
  };
}
