{
  config,
  lib,
  pkgs,
  flakeDirectory,
  themeExports,
  ...
}:
let
  theme = config.modules.commonTheme;
  setTheme = pkgs.writeShellApplication {
    name = "crush-set-theme";
    runtimeInputs = with pkgs; [
      coreutils
      jq
    ];
    text = builtins.readFile ./files/set-theme.sh;
  };
in
{
  options.modules.crush.enable = lib.mkEnableOption "Crush coding agent";

  config = lib.mkIf config.modules.crush.enable {
    home.packages = [ pkgs.crush ];
    xdg.configFile."crush/crushrc".source =
      config.lib.file.mkOutOfStoreSymlink "${flakeDirectory}/modules/crush/files/crushrc";
    xdg.configFile."crush/themes/${theme}.json".source = themeExports.file "crush" "${theme}.json";
    home.activation.crushTheme = lib.hm.dag.entryAfter [ "linkGeneration" ] ''
      run ${lib.getExe setTheme} ${lib.escapeShellArg "${config.xdg.dataHome}/crush/crush.json"} ${lib.escapeShellArg theme}
    '';
  };
}
