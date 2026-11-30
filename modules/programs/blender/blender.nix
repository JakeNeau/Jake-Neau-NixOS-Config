{
  flake.modules.nixos.blender =
    {
      config,
      lib,
      pkgs,
      ...
    }:
    {
      environment.systemPackages = [
        # 3D modeling / art
        # NVIDIA only: CUDA and OptiX for Cycles GPU rendering. Scoped to Blender
        # because a global cudaSupport rebuilds every CUDA-aware package locally.
        (pkgs.blender.override {
          cudaSupport = config.hostConstants.graphicsType == "nvidia";
        })
      ];
      # AMD only: build Blender with HIP for Cycles GPU rendering (its only AMD path).
      nixpkgs.config.rocmSupport = lib.mkIf (config.hostConstants.graphicsType == "amd") true;
    };
}
