#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
package="$script_dir/package.nix"
releases=https://github.com/charmbracelet/crush/releases
release=$(curl -fsSL --retry 3 -o /dev/null -w '%{url_effective}' "$releases/latest")
latest=${release#"$releases/tag/v"}
if [[ ! $latest =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Unexpected Crush release URL: $release" >&2
  exit 1
fi
current=$(rg -o 'version = "([^"]+)";' --replace '$1' "$package")
if [[ $current == "$latest" ]]; then
  echo "Already at latest version: $latest"
  exit 0
fi

workdir=$(mktemp -d "$script_dir/.update.XXXXXX")
trap 'rm -rf "$workdir"' EXIT
base="$releases/download/v$latest"
curl -fsSL --retry 3 "$base/checksums.txt" > "$workdir/checksums.txt"
candidate="$workdir/package.nix"
cp "$package" "$candidate"
for target in Linux_x86_64 Linux_arm64 Darwin_arm64; do
  archive="crush_${latest}_${target}.tar.gz"
  checksum=$(awk -v name="$archive" 'NF == 2 && $2 == name {print $1}' "$workdir/checksums.txt")
  if [[ ! $checksum =~ ^[0-9a-f]{64}$ ]]; then
    echo "Missing or invalid checksum for $archive" >&2
    exit 1
  fi
  expected=$(nix hash convert --hash-algo sha256 --to sri "$checksum")
  actual=$(nix-prefetch-url --type sha256 "$base/$archive")
  if [[ $(nix hash convert --to sri "sha256:$actual") != "$expected" ]]; then
    echo "Release checksum mismatch for $archive" >&2
    exit 1
  fi
  TARGET="$target" HASH="$expected" perl -0pi -e '
    my $count = s/(target = "\Q$ENV{TARGET}\E";\s+hash = ")[^"]+/$1 . $ENV{HASH}/eg;
    die "Expected one hash for $ENV{TARGET}\n" unless $count == 1;
  ' "$candidate"
done

LATEST="$latest" perl -0pi -e '
  my $count = s/version = "[^"]+";/version = "$ENV{LATEST}";/g;
  die "Expected one Crush version\n" unless $count == 1;
' "$candidate"
mv "$candidate" "$package"
echo "Updated Crush $current -> $latest"
