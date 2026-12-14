{
  config,
  lib,
  pkgs,
  flakeDirectory,
  ...
}:
{
  options.modules.crush.enable = lib.mkEnableOption "Crush coding agent";

  config = lib.mkIf config.modules.crush.enable {
    home.packages = [ pkgs.crush ];
    xdg.configFile."crush/crushrc".source =
      config.lib.file.mkOutOfStoreSymlink "${flakeDirectory}/modules/crush/files/crushrc";
  };
}
