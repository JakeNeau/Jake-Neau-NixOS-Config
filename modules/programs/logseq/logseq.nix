{
  # home-manager has no programs.logseq module, so the generator supplies the toggle
  flake.programs.logseq = {
    shared.install = [ "home" ];
    hasEnableOption = false;
    # nixpkgs' logseq is the Markdown-only OG edition; logseq_2 is the maintained DB edition
    shared.packages = pkgs: [ pkgs.logseq_2 ];
  };
}
