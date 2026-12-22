{
  lib,
  stdenvNoCC,
  fetchurl,
}:

let
  version = "0.88.0";

  platformMap = {
    "aarch64-darwin" = {
      target = "macos-arm64";
      hash = "sha256-HoSBxzeGDHbH5jBnlviPoJ/MiZdUrwP9UWavp8AJhM8=";
    };

    "x86_64-darwin" = {
      target = "macos-x86_64";
      hash = "sha256-2AB2jNn9tNMj6pqiK47r4CrJprJ1OQQXCv9rOXHpOwk=";
    };

    "x86_64-linux" = {
      target = "linux-musl-x86_64";
      hash = "sha256-oKNz0OdVMI4TkXMD3ugjtyF4K0L6/S+oLcotGvm0gJE=";
    };

    "aarch64-linux" = {
      target = "linux-musl-aarch64";
      hash = "sha256-0OWjpM/prggBM21rpgFbatDE8COmMEX9gxpyAHWi1tI=";
    };
  };

  platform =
    platformMap.${stdenvNoCC.hostPlatform.system}
      or (throw "Unsupported system: ${stdenvNoCC.hostPlatform.system}");

  src = fetchurl {
    url = "https://github.com/steipete/CodexBar/releases/download/v${version}/CodexBarCLI-v${version}-${platform.target}.tar.gz";
    hash = platform.hash;
  };
in
stdenvNoCC.mkDerivation {
  pname = "codexbar";
  inherit version src;

  dontStrip = true;
  sourceRoot = ".";

  installPhase = ''
    runHook preInstall
    mkdir -p $out/bin $out/lib/codexbar
    cp -R ./* $out/lib/codexbar/
    ln -s $out/lib/codexbar/CodexBarCLI $out/bin/codexbar
    runHook postInstall
  '';

  meta = {
    description = "CLI for Codex and Claude usage and cost data";
    homepage = "https://codex.bar";
    license = lib.licenses.mit;
    platforms = builtins.attrNames platformMap;
    mainProgram = "codexbar";
  };
}
