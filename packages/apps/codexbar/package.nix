{
  lib,
  stdenvNoCC,
  fetchurl,
}:

let
  version = "0.88.3";

  platformMap = {
    "aarch64-darwin" = {
      target = "macos-arm64";
      hash = "sha256-71khasDYD+gLx0Dl3Nd5QQADlTSc8vc3wCV1ydI0mJc=";
    };

    "x86_64-darwin" = {
      target = "macos-x86_64";
      hash = "sha256-3M+ga95eLOGeEWh+dUv50Evw2MYk+lXRSlTOvxZYNs4=";
    };

    "x86_64-linux" = {
      target = "linux-musl-x86_64";
      hash = "sha256-F+ntxS/j1U/SVravHXDsi4W9N15hAdWxUBedHcm483E=";
    };

    "aarch64-linux" = {
      target = "linux-musl-aarch64";
      hash = "sha256-xh2DyCsn4UN7Ru/Y10WNXnIsrWGK9bvhkOmBekRTmDk=";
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
