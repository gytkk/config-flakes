#!/usr/bin/env bash
set -euo pipefail

app=$(cd "$(dirname "${BASH_SOURCE[0]}")/../apps/crush" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp "$app"/{package.nix,update.sh} "$tmp/"
export PATH="$tmp:$PATH"

cat > "$tmp/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
case "${!#}" in
  */latest) echo 'https://github.com/charmbracelet/crush/releases/tag/v99.0.0' ;;
  */checksums.txt)
    for target in Linux_x86_64 Linux_arm64 Darwin_arm64; do
      printf '%s  crush_99.0.0_%s.tar.gz\n' "$(printf %s "$target" | nix hash file --base16 /dev/stdin)" "$target"
    done ;;
  *) exit 1 ;;
esac
EOF
cat > "$tmp/nix-prefetch-url" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
target=${3##*/crush_99.0.0_}
target=${target%.tar.gz}
if [[ $target == "${CORRUPT:-}" ]]; then target=invalid; fi
printf %s "$target" | nix hash file --base32 /dev/stdin
EOF
chmod +x "$tmp/curl" "$tmp/nix-prefetch-url"

if CORRUPT=Darwin_arm64 bash "$tmp/update.sh" > "$tmp/log" 2>&1; then
  echo 'Updater accepted a corrupt archive' >&2
  exit 1
fi
rg -F 'checksum mismatch for crush_99.0.0_Darwin_arm64.tar.gz' "$tmp/log"
cmp "$tmp/package.nix" "$app/package.nix"
bash "$tmp/update.sh"
rg -F 'version = "99.0.0";' "$tmp/package.nix"
for target in Linux_x86_64 Linux_arm64 Darwin_arm64; do
  hash=$(printf %s "$target" | nix hash file /dev/stdin)
  rg -F -A1 "target = \"$target\";" "$tmp/package.nix" | rg -F "hash = \"$hash\";"
done
CORRUPT=Linux_x86_64 bash "$tmp/update.sh" | rg -F 'Already at latest version: 99.0.0'
