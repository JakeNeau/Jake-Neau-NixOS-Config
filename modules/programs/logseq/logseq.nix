{
  # home-manager has no programs.logseq module, so the generator supplies the toggle
  flake.programs.logseq = {
    shared.install = [ "home" ];
    hasEnableOption = false;
  };
}
