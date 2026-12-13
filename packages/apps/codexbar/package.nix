{
  lib,
  stdenvNoCC,
  fetchurl,
}:

let
  version = "0.87.0";

  platformMap = {
    "aarch64-darwin" = {
      target = "macos-arm64";
      hash = "sha256-yuuymP2ft/H2uc7OXe2I1khYrxXFVEjn3bCTVgSKTCE=";
    };

    "x86_64-darwin" = {
      target = "macos-x86_64";
      hash = "sha256-3l1XWN8lMNoZQrJr9ujSc42R7qu8C0BL7kCK1sVDrb8=";
    };

    "x86_64-linux" = {
      target = "linux-musl-x86_64";
      hash = "sha256-QxnaWNET+BdI+xajbymoQdH4RxBtR3gDZycyF0JEKME=";
    };

    "aarch64-linux" = {
      target = "linux-musl-aarch64";
      hash = "sha256-oiNq2j6ShI5E5Y5NF07JCE64dSt7eEW/LSQd1fOna1w=";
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
