{
  config,
  flakeDirectory,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.modules.ttt;
  mkSymlink = path: config.lib.file.mkOutOfStoreSymlink "${flakeDirectory}/modules/ttt/files/${path}";
in
{
  options.modules.ttt.enable = lib.mkEnableOption "TTT editor configuration";

  config = lib.mkIf cfg.enable {
    home.packages = [
      (
        if pkgs.stdenv.hostPlatform.isDarwin && pkgs.ttt.version == "1.14.0" then
          pkgs.ttt.overrideAttrs (old: {
            # The forwarded path resolves /tmp to /private/tmp on Darwin.
            preCheck = (old.preCheck or "") + ''
              substituteInPlace cmd/ttt/startup_test.go \
                --replace-fail 'tempRoot = "/tmp"' 'tempRoot = "/private/tmp"'
            '';
          })
        else
          pkgs.ttt
      )
    ];

    xdg.configFile = {
      "ttt/settings.json".source = mkSymlink "settings.json";
      "ttt/keybindings.json".source = mkSymlink "keybindings.json";
      "ttt/plugins.ttt.json".source = mkSymlink "plugins.ttt.json";
    };
  };
}
