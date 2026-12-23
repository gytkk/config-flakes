{
  lib,
  stdenvNoCC,
  fetchurl,
}:

let
  version = "0.88.1";

  platformMap = {
    "aarch64-darwin" = {
      target = "macos-arm64";
      hash = "sha256-n8nJxIc2m7xSZBC/xs14kildcGMQdNzl7oPHj7vsHto=";
    };

    "x86_64-darwin" = {
      target = "macos-x86_64";
      hash = "sha256-WRnuftz1OBh9CGuPRINq33ihvqD2odN2galj+8sak5Q=";
    };

    "x86_64-linux" = {
      target = "linux-musl-x86_64";
      hash = "sha256-VuDPInFHj1iqEVbJJKkQWutwS+KiIgj4821yKMlBoVQ=";
    };

    "aarch64-linux" = {
      target = "linux-musl-aarch64";
      hash = "sha256-w8w0752CwWubqP2BdXfW6fvfKOHA3Ho2gq663ZZSWuw=";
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
