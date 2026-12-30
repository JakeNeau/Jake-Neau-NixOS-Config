# Feature index

One line per directory: every directory under `modules/`, plus the
non-module top-level directories. What a directory *is* (feature module,
host, role, ...) follows from its place in the tree; how the pieces
compose: [the flake machinery](../explanation/flake-machinery.md).

## Top level

- `docs/` — this documentation tree, organized by Diátaxis quadrant.
- `secrets/` — sops-encrypted secrets (`secrets.yaml`); the age key
  (`keys.txt`) is never committed. Flow: [Add a
  secret](../how-to/declarations/add-a-secret.md), [secrets](../explanation/secrets.md).
- `specs/` — transient pre-implementation design docs: write → implement →
  document → delete.
- `wallpapers/` — wallpaper images referenced by stylix and hosts.
- `modules/` — every `.nix` below is auto-imported as a flake-parts
  module.

## modules/config

- `hidden-desktop-entries/` — hides launcher entries for tools that ship a
  `.desktop` file but shouldn't appear (Qt shims, bare terminals, the
  NixOS manual).

## modules/factory

- `user/` — `flake.factory.user`: stamps a user's account aspects and home
  aspect from `(username, isAdmin)`. See [generated user
  artifacts](generated-user-artifacts.md).

## modules/host-config

Machine-level config: what needs root, shared by all users.

- `ac-power/` prevents idle system sleep on macOS while connected to AC power.
- `audio/` — the NixOS sound stack: pipewire (alsa/pulse bridges) and
  rtkit, plus the GUI tools to operate it.
- `caps-dual-role/` — caps lock as ctrl-when-held / escape-when-tapped on
  both platforms (kanata on NixOS, Karabiner on macOS).
- `cli/` — cross-platform command-line programs shared by NixOS desktops
  and macOS hosts.
- `config-group/` — the `config` group that grants members write to this
  repo without sudo. See [config-group](../explanation/config-group.md).
- `copy-paste-remaps/` — Linux-style ctrl+c/ctrl+v everywhere, GUI and
  terminal, both platforms.
- `graphics/` — GPU enablement plus per-vendor modules (amd, intel,
  nvidia, apple) that self-activate on `hostConstants.graphicsType`. See
  [graphics self-activation](../explanation/graphics-self-activation.md).
- `host-constants/` — the `hostConstants` option schema: declared facts
  about a host that features branch on. See [host
  facts](../explanation/host-facts.md).
- `key-repeat/` — key-repeat timing declared once, shared across
  platforms.
- `network/` — hostname wiring from `hostConstants.hostName` on both
  platforms.
- `printing/` — CUPS with avahi/mDNS discovery and the Rollo label-printer
  driver on NixOS; print-dialog defaults on macOS.
- `roles/` — layered baselines naming what a host *is*:
  - `minimal/` — `role-minimal`: baseline settings every system and home
    needs (nix daemon settings, `home.stateVersion`, ...).
  - `default/` — `role-default`: minimal plus the tooling used everywhere
    (secrets-management, config-group, git, direnv, printing, ...).
  - `desktop/` — `role-desktop`: the coarse desktop layer shared by every
    workstation.
  - `niri-desktop/` — the complete niri wayland desktop in one import
    (compositor, portals, greetd session, Noctalia shell, per-user wayland
    plumbing); NixOS-only.

## modules/hosts

Each holds the host's `flake.hosts` declaration plus its hand-written
quirks aspect.

- `aspen/` — Jake's personal MacBook (darwin).
- `cedar/` — the macOS work laptop (darwin).
- `redwood/`: the NixOS desktop, its generated hardware config,
  [Secure Boot procedure](../how-to/enable-secure-boot.md),
  [deep-only S3 suspend policy](../explanation/redwood-suspend.md), and Minecraft
  server definitions.
- `spruce/` — the NixOS laptop (placeholder hardware config until the
  machine exists).

## modules/nix

Flake-level machinery and third-party tool wiring.

- `flake-parts/` — the flake-parts substrate: `dendritic-tools.nix`
  (flake-parts + flake-file + import-tree), `factory.nix` (the
  `flake.factory` option), `darwinConfigurations-fix.nix` (declares the
  `flake.darwinConfigurations` option nix-darwin doesn't).
  - `declarations/` — the three generators: `programs.nix`, `hosts.nix`
    (including the boundary priority wrapper), `users.nix`.
- `tools/` — one folder per external Nix tool:
  - `home-manager/` — the home-manager flake input and
    `flake.homeConfigurations` option, plus the
    [common nixpkgs module](common-nixpkgs.md).
  - `lanzaboote/`: Redwood's signed systemd-boot integration for UEFI Secure
    Boot. See [Enable Secure Boot on Redwood](../how-to/enable-secure-boot.md).
  - `mac-app-util/` — real trampoline apps so LaunchServices sees
    Nix-installed macOS apps.
  - `nix-darwin/` — the nix-darwin input: declarative macOS system config.
  - `nix-homebrew/` — declarative Homebrew installation management.
  - `nix-minecraft/` — declarative Minecraft servers; importing it means
    "this host runs a minecraft server".
  - `nixfmt/` — the `nix fmt` formatter output (nixfmt over the whole tree).
  - `nixpkgs/` — the package set everything builds from.
  - `nur/` — the Nix User Repository overlay (community packages, e.g.
    browser addons).
  - `stylix/` — system-wide theming. See [stylix
    theming](../explanation/stylix-theming.md).

## modules/programs

One folder per program feature; converted ones carry a `flake.programs`
declaration, the rest are hand-written aspects.

- `blender/` — 3D modeling/art, with HIP GPU rendering on AMD hosts and
  CUDA/OptiX GPU rendering on NVIDIA hosts.
- `candy-icons/` — gradient vector icon theme.
- `claude-code/`: Anthropic's terminal coding assistant, declaratively
  configured as `jake.neau`'s agent. Its `config/skills/` carries every
  skill it loads, including its writing, comment, and documentation policies.
  The `writing-lint.nix` file packages the `claude-writing-lint` binary from
  `writing/`. The `open-claude-in-chrome.nix` file adds the Open Claude in
  Chrome extension, its native messaging host, and its MCP server. See [the
  Claude Code module](claude-code.md) and [Chromium
  extensions](../explanation/chromium-extensions.md). Design: [claude-code
  config](../explanation/claude-code-config.md), [Claude Code's writing
  system](../explanation/claude-code-writing-system.md), [coding
  agents](../explanation/coding-agents.md).
- `cli-tools/` — cross-platform command-line tools via home-manager.
- `davinci-resolve/` — professional video editor, with Rusticl OpenCL on
  AMD hosts.
- `direnv/` — per-project environments with nix-direnv caching.
- `fastfetch/` — system-info splash, branched on `hostConstants` facts.
- `firefox/` — the multi-way declaration: home-manager install by default,
  macOS cask via `installOverrides` where the nix package breaks.
- `fish/` — the default interactive shell, plus the autoloaded functions
  (`nr`, `hr`, `mc-*`, ...). See the [`nr` reference](nr.md).
- `fuzzel/` — wayland application launcher.
- `gh/`: cross-platform GitHub CLI through Home Manager.
- `ghostty/` — GPU-accelerated terminal; Linux home install, macOS cask
  with home-manager config.
- `grub/`: Spruce's UEFI bootloader and Tela theme, using the
  firmware-selected graphics mode. See [GRUB theming](../explanation/grub-theming.md).
- `git/` — git identity at both the per-user and system level. The home-manager
  half also allowlists this repo's paths in `safe.directory`, scopes
  `core.sharedRepository = "group"` to it via `gitdir:` includes, and warns at
  activation about an unmanaged `~/.gitconfig`.
- `homebrew/` — the Homebrew cask list for packages that work better
  outside nixpkgs.
- `home-assistant/`: Home Assistant control app for personal machines. Linux
  uses a Chromium app launcher, while macOS uses the official Companion cask.
  See [Home Assistant control app](home-assistant.md).
- `home-assistant-filesystem/`: Redwood-only companion program that exposes
  Home Assistant's `/config/www` through a restricted filesystem MCP server.
  See [Home Assistant control app](home-assistant.md#filesystem-mcp-companion).
- `hyprlock/` — styled screen locker for niri sessions.
- `jujutsu/` — jj, a git-compatible VCS, configured through home-manager.
- `karabiner/` — the macOS key-remapping daemon (app from homebrew).
- `kubernetes/` — install-only declaration: kubectl + k9s behind a
  generated enable toggle.
- `libreoffice/` — office suite.
- `librewolf/` — privacy-hardened Firefox fork with separate work, strict,
  compatibility, and development profiles. See [LibreWolf](librewolf.md).
- `logseq/`: outliner notes app. Every host receives it through
  `globalPrograms`. The generated toggle installs nixpkgs' `logseq_2`, the
  DB edition, instead of the Markdown-only OG edition that nixpkgs ships as
  `logseq`. The package provides the `logseq-app` desktop app and the
  `logseq` CLI. In 2.0.2, the packaged CLI starts a worker script that cannot
  load its dependencies, so every graph command fails with
  `server-start-failed`. A higher-priority wrapper replaces `bin/logseq` and
  sets `LOGSEQ_DB_WORKER_NODE_SCRIPT` to the desktop app's working copy. Any
  other `logseq_2` version fails evaluation with an error that says to recheck
  the defect, then delete the wrapper or raise the verified version.
- `mullvad-vpn/`: Mullvad VPN on Redwood, Spruce, and Aspen. On NixOS its
  `"custom"` way installs the daemon and GUI through `linux.systemConfig`. On
  macOS it installs the cask. Each platform's `systemConfig` also sets the
  `hostConstants.vpn` fact that excludes `excludeFromVpn` programs. See [Set
  up Mullvad VPN](../how-to/set-up-mullvad-vpn.md) and [VPN exclusion and
  Mullvad split tunneling](../explanation/mullvad-split-tunneling.md).
- `nautilus/`: graphical file manager installed for Redwood users.
- `noctalia/`: Wayland desktop shell. The `niri-desktop` role requests it, so
  do not also add it to `globalPrograms`.
- `nvf/` — declarative Neovim, the same editor on every host. `indent.nix` holds
  every tab and space setting. See [Neovim indentation
  settings](neovim-indentation.md), [Neovim
  indentation](../explanation/neovim-indentation.md), [Neovim git diff
  keymaps](neovim-git-diff.md), and [Neovim git
  diff](../explanation/neovim-git-diff.md).
- `onedrive/`: macOS OneDrive app installed through a Homebrew cask.
- `openpencil/` — local open-source UI design editor plus its MCP servers. Every host receives it through `globalPrograms`.
- `papirus-icon-theme/` — fallback icon set.
- `paseo/`: app for running coding agents, requested by both users. It installs
  the desktop app and the `paseo` CLI from nixpkgs. A daemon starts at login,
  through a systemd user service on Linux and a launchd agent on macOS. Paseo
  owns its mutable state in `~/.paseo`, except for the plugin settings of a user
  who requests `paseo-plugins`. `plugins.nix` declares that program, which both
  users request. `plan-trees/` holds the source of the Plan Trees plugin.
  See [coding
  agents](../explanation/coding-agents.md#paseo-one-app-over-either-agent).
- `pavucontrol/` — sound settings GUI.
- `pi/` — `jakeneau`'s coding agent, with declarative web research, native
  browser access, and a bounded OpenPencil MCP bridge. Its `config/skills/`
  carries every skill it indexes, including writing, comment, and
  documentation policies. `writing/` holds the
  `pi-writing-lint` source. See [pi](pi.md), [Pi's writing
  system](../explanation/pi-writing-system.md), [Pi's ask-user
  extension](../explanation/pi-ask-user.md), [coding
  agents](../explanation/coding-agents.md).
- `podman/` — daemonless container engine.
- `qpwgraph/` — pipewire patchbay.
- `secrets-management/` — sops-nix + age: the `sops`/`age` CLIs per user on
  both platforms, plus the hand-written `nixos` aspect that decrypts
  `secrets/secrets.yaml` at activation. See [Add a
  secret](../how-to/declarations/add-a-secret.md),
  [secrets](../explanation/secrets.md).
- `sioyek/` — keyboard-driven PDF reader. Its home configuration disables the
  Stylix target because Sioyek's custom-color shader distorts PDF colors, and
  maps `h` to Vim-style movement instead of the upstream highlight command.
- `spotify/` — Spotify, wrapped to launch with `--in-process-gpu`.
- `steam/` — Steam, which bypasses every VPN through `excludeFromVpn`.
  NixOS installs it through the `"custom"` way and the NixOS Steam module.
  On macOS it installs as a cask. Redwood and Aspen list it as a global program.
  Redwood's host config sets its other `programs.steam` options, including a
  bounded font set. See [Steam font
  compatibility](../explanation/steam-font-compatibility.md) and [Repair Steam
  font rendering](../how-to/repair-steam-fonts.md).
  `steamvr.nix` holds the SteamVR aspects. `nixos.steamvr` applies the amdgpu
  kernel patch that SteamVR needs. `homeManager.steamvr` hides SteamVR's URI
  handlers from the launcher and keeps the handlers. Redwood imports the NixOS
  aspect and lists `steamvr` in its baselines. See [VPN exclusion and Mullvad
  split tunneling](../explanation/mullvad-split-tunneling.md).
- `swaybg/` — wayland wallpaper setter.
- `udiskie/` — automatic removable-media mounting.
- `ungoogled-chromium/`: Chromium with Google integration removed. Every host
  receives it through `globalPrograms`. Its home configuration installs uBlock
  Origin as a local CRX from the `nix-browser-addons` input. The
  `nix-browser-addons-data` input tracks that flake's daily data branch, so
  `nr` carries new uBlock Origin releases. See [Chromium
  extensions](../explanation/chromium-extensions.md) and [Enable Nix-installed
  Chromium extensions](../how-to/enable-chromium-extensions.md).
- `windows-app/`: macOS Windows App installed through a Homebrew cask.
- `wl-clip-persist/` — keeps clipboard contents alive after the source
  window closes.
- `wl-clipboard/` — command-line copy/paste for wayland.
- `xwayland-satellite/` — rootless Xwayland for niri.
- `yazi/` — TUI file browser; on Linux also the xdg-desktop-portal file
  chooser (hand-written `nixos` aspect).

## modules/users

Each holds the user's `flake.users` declaration (where one exists), the
factory instantiation, and per-user config.

- `jake.neau/` — Jake's work user; cedar only; claude-code, paseo,
  paseo-plugins, and secrets-management via `programs`, kubernetes via
  `hosts.cedar.programs`.
- `jakeneau/` — Jake's personal user; the NixOS machines and the personal
  MacBook; paseo, paseo-plugins, pi, and secrets-management via `programs`.
