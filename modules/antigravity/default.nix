{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.modules.antigravity;
  agentCoreOutput = import ../../agent-core/nix/render.nix { inherit pkgs; } {
    runtime = "antigravity";
  };
  managedSettings = pkgs.writeText "antigravity-managed-settings.json" (
    builtins.toJSON {
      model = cfg.defaultModel;
    }
  );
  syncSettings = pkgs.writeShellScript "antigravity-sync-settings" ''
    export PATH=${
      lib.makeBinPath (
        with pkgs;
        [
          coreutils
          jq
        ]
      )
    }:$PATH
    exec ${pkgs.bash}/bin/bash ${./files/sync-settings.sh} "$@"
  '';
in
{
  options.modules.antigravity = {
    enable = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "Enable Antigravity global instructions and CLI settings module";
    };

    defaultModel = lib.mkOption {
      type = lib.types.str;
      default = "Gemini 4 Carbon (High)";
      description = "Default Antigravity CLI model label merged into ~/.gemini/antigravity-cli/settings.json.";
    };
  };

  config = lib.mkIf cfg.enable {
    home.file.".gemini/AGENTS.md".source = "${agentCoreOutput}/AGENTS.md";

    home.activation.antigravitySettings = lib.hm.dag.entryAfter [ "writeBoundary" ] ''
      run ${syncSettings} ${managedSettings} "$HOME/.gemini/antigravity-cli/settings.json"
    '';
  };
}
