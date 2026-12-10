{
  "pylv-sepia" = {
    kind = "nixos";
    system = "x86_64-linux";
    username = "gytkk";
    homeDirectory = "/home/gytkk";
    profile = "pylv";
    homeModules = [
      ./base/pylv/sepia.nix
      ./base/hindsight-client.nix
    ];
  };

  "pylv-onyx" = {
    kind = "nixos";
    system = "x86_64-linux";
    username = "gytkk";
    homeDirectory = "/home/gytkk";
    profile = "pylv";
    homeModules = [
      ./base/pylv/onyx.nix
      ./base/hindsight-client.nix
    ];
  };

  "pylv-denim" = {
    kind = "home-only";
    system = "x86_64-linux";
    username = "gytkk";
    homeDirectory = "/home/gytkk";
    profile = "pylv";
    isWSL = true;
    homeModules = [
      ./base/pylv/denim.nix
      ./base/hindsight-client.nix
    ];
  };

  "devsisters-macbook" = {
    kind = "home-only";
    system = "aarch64-darwin";
    username = "gyutak";
    homeDirectory = "/Users/gyutak";
    profile = "devsisters";
    homeModules = [
      ({ pkgs, ... }: { home.packages = [ pkgs.ollama ]; })
      ./base/devsisters/session-mining.nix
      ./base/hindsight-client.nix
    ];
  };

  "devsisters-macstudio" = {
    kind = "home-only";
    system = "aarch64-darwin";
    username = "gyutak";
    homeDirectory = "/Users/gyutak";
    profile = "devsisters";
    homeModules = [
      ./base/devsisters/session-mining.nix
      ./base/hindsight-client.nix
    ];
  };

  # The worker image owns the host configuration and imports our NixOS module.
  "devsisters-jari" = {
    kind = "nixos-module";
    system = "aarch64-linux";
    username = "jari";
    homeDirectory = "/home/jari";
    profile = "jari";
    flakeDirectory = "/workspace/repos/gytkk/config-flakes";
  };
}
