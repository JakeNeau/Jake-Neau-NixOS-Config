{ inputs, ... }: {
  # The NixOS laptop ("spruce"). Same desktop experience as the desktop
  # host, minus the desktop-only hardware (GPU/audio rig, openrgb, minecraft).
  flake.hosts.spruce = {
    class = "nixos";
    system = "x86_64-linux";
    users = [ "jakeneau" ];
    globalPrograms = [
      "ghostty"
      "yazi"
      "fastfetch"
      "gh"
      "home-assistant"
      "logseq"
      "mullvad-vpn"
      "openpencil"
      "ungoogled-chromium"
    ];
    baselines = [
      "role-desktop"
      "niri-desktop"
      "stylix"
    ];
  };

  flake.modules.nixos.spruce = {
    imports = [
      inputs.self.modules.nixos.role-desktop
      inputs.self.modules.nixos.grub
      inputs.self.modules.generic.numtide-cache
    ];

    hostConstants.hostName = "spruce";
    hostConstants.displayResolution = {
      horizontal = 1920;
      vertical = 1080;
    };
    hostConstants.displayRefreshRate = 60.001;

    # Host facts features branch on (e.g. fastfetch's Power box).
    hostConstants.isLaptop = true;
    hostConstants.graphicsType = "nvidia";

    # Placeholder bus IDs — PRIME offload asserts they're set. Replace with the
    # real laptop's values.
    hardware.nvidia.prime = {
      nvidiaBusId = "PCI:1:0:0";
      intelBusId = "PCI:0:2:0";
    };

    # hibernating powers off RAM, so the LUKS keys do not survive a closed lid
    services.logind.settings.Login.HandleLidSwitch = "hibernate";

    # The first system version installed.
    system.stateVersion = "24.05";
  };
}
