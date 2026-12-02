{
  # home-manager has no programs.logseq module, so the generator supplies the toggle
  flake.programs.logseq = {
    shared.install = [ "home" ];
    hasEnableOption = false;
    shared.packages =
      pkgs:
      let
        # nixpkgs' logseq is the Markdown-only OG edition; logseq_2 is the maintained DB edition
        logseq = pkgs.logseq_2;
        versionWithBrokenCliWorker = "2.0.2";
        appResources =
          if pkgs.stdenv.hostPlatform.isDarwin then
            "${logseq}/Applications/Logseq.app/Contents/Resources"
          else
            "${logseq}/share/logseq/resources";
        workingWorkerScript = "${appResources}/app.asar/js/db-worker-node.js";
        # the packaged CLI starts app.asar/db-worker-node.js, which cannot load
        # chrono-node, so every graph command fails; the desktop app's js/ copy works
        cliWithWorkingWorker =
          pkgs.runCommand "logseq-cli-${logseq.version}" { nativeBuildInputs = [ pkgs.makeWrapper ]; }
            ''
              makeWrapper ${logseq}/bin/logseq $out/bin/logseq \
                --set LOGSEQ_DB_WORKER_NODE_SCRIPT ${workingWorkerScript}
            '';
      in
      pkgs.lib.throwIf (logseq.version != versionWithBrokenCliWorker)
        ''
          logseq_2 is now ${logseq.version}, but modules/programs/logseq/logseq.nix wraps
          the logseq CLI to work around a defect verified only in ${versionWithBrokenCliWorker}.
          Recheck that failure path before changing this file:
            env -u LOGSEQ_DB_WORKER_NODE_SCRIPT ${logseq}/bin/logseq server start --graph <any graph>
          If it starts the server, nixpkgs fixed the defect: delete the wrapper and this check.
          If it fails with "server-start-failed", confirm that ${workingWorkerScript}
          exists, then set versionWithBrokenCliWorker to "${logseq.version}".
        ''
        [
          logseq
          # outranks the unwrapped bin/logseq that logseq_2 also provides
          (pkgs.lib.hiPrio cliWithWorkingWorker)
        ];
  };
}
