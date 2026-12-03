{
  lib,
  mkTarballCli,
}:

let
  version = "0.23.35";
in
mkTarballCli {
  pname = "notion-cli";
  inherit version;
  platforms = {
    x86_64-linux = {
      target = "x86_64-unknown-linux-musl";
      hash = "sha256-VZVpVSMmcj7AoMHiXVJlgudhYSz8CkVqGIDmW6uVfps=";
    };
    aarch64-linux = {
      target = "aarch64-unknown-linux-musl";
      hash = "sha256-fg8ueYTJFmsH0VZgo+P2xmu5ESlg3kOaQjQytDq52K0=";
    };
    x86_64-darwin = {
      target = "x86_64-apple-darwin";
      hash = "sha256-RS81WvrB2sfjDBnW/bmpZ3x/hdMA5LGNkBes3XAQ/bw=";
    };
    aarch64-darwin = {
      target = "aarch64-apple-darwin";
      hash = "sha256-g9Pky0B897DBkXq2nEzYG/CHTnCPzMbhVvYqkdmA5D0=";
    };
  };

  url = platform: "https://ntn.dev/releases/v${version}/ntn-${platform.target}.tar.gz";
  sourceRoot = platform: "ntn-${platform.target}";

  extraInstall = ''
    install -Dm644 README.md "$out/share/doc/notion-cli/README.md"
    install -Dm644 LICENSE.md "$out/share/licenses/notion-cli/LICENSE.md"
  '';

  meta = {
    description = "Official Notion CLI for Workers and public API operations";
    homepage = "https://github.com/makenotion/cli";
    license = lib.licenses.mit;
    mainProgram = "ntn";
  };
}
