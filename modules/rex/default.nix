{
  config,
  flakeDirectory,
  lib,
  ...
}:

{
  options.modules.rex.enable = lib.mkEnableOption "Rex configuration";

  config = lib.mkIf config.modules.rex.enable {
    xdg.configFile."rex/init.lua".source =
      config.lib.file.mkOutOfStoreSymlink "${flakeDirectory}/modules/rex/files/init.lua";
  };
}
