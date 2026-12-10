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
    home.packages = [ pkgs.ttt ];

    xdg.configFile = {
      "ttt/settings.json".source = mkSymlink "settings.json";
      "ttt/keybindings.json".source = mkSymlink "keybindings.json";
      "ttt/plugins.ttt.json".source = mkSymlink "plugins.ttt.json";
    };
  };
}
