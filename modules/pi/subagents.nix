{ pkgs }:
let
  rev = "5781b5946a1df709e6021ce71875a6b4091cebfe";
in
pkgs.buildNpmPackage {
  pname = "pi-subagents";
  version = "0.90.0-unstable-${builtins.substring 0 8 rev}";
  src = pkgs.fetchzip {
    url = "https://codeload.github.com/nicobailon/pi-subagents/tar.gz/${rev}";
    extension = "tar.gz";
    hash = "sha256-TR+1wCP4DG4RL6JwcHv9lWWsrkQtFc7aW9kySLUe8+A=";
  };
  npmDepsHash = "sha256-iUL7l5zEKAbkDPKf7ZbhWyQd/5xUgqw3+OpkLTMG1Yk=";
  patches = [ ./files/herdr-core-placement.patch ];
  npmBuildScript = "build:pkg";
  installPhase = ''
    runHook preInstall
    npm prune --omit=dev --ignore-scripts --no-save
    mv dist-pkg "$out"
    mv node_modules "$out/"
    runHook postInstall
  '';
}
