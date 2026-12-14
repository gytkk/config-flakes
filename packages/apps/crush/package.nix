{
  lib,
  mkTarballCli,
}:
let
  version = "1.0.0";
  archive = platform: "crush_${version}_${platform.target}";
in
mkTarballCli {
  pname = "crush";
  inherit version;
  platforms = {
    x86_64-linux = {
      target = "Linux_x86_64";
      hash = "sha256-D0tcc34ICm2F2sx7lHUjGYcytUPInZi2hr96HV2ruZ4=";
    };
    aarch64-linux = {
      target = "Linux_arm64";
      hash = "sha256-X6V1t591Rr9qlTswd+/9ICbDCCWt4SwN/GcVDu/5qz4=";
    };
    aarch64-darwin = {
      target = "Darwin_arm64";
      hash = "sha256-AoZAeWlgtslTMgTU7PSd3ahhfIH5NPcevWYxHtCzUdc=";
    };
  };

  url =
    platform:
    "https://github.com/charmbracelet/crush/releases/download/v${version}/${archive platform}.tar.gz";
  sourceRoot = archive;
  extraInstall = ''
    install -Dm644 LICENSE.md "$out/share/licenses/crush/LICENSE.md"
    install -Dm644 manpages/crush.1.gz "$out/share/man/man1/crush.1.gz"
  '';

  meta = {
    description = "Terminal coding agent from Charm";
    homepage = "https://github.com/charmbracelet/crush";
    license = lib.licenses.fsl11Mit;
    mainProgram = "crush";
  };
}
