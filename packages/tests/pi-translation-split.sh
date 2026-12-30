#!/usr/bin/env bash
set -euo pipefail
: "${PI_SOURCE:?Set PI_SOURCE to the unpatched Pi source matching the installed version}"
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
installed=${PI_TEST_NODE_MODULES:-$(dirname "$(dirname "$(realpath "$(command -v pi)")")")/lib/pi/node_modules}
installed=$(realpath "$installed")
scope=@earendil-works
version=$(jq -er .version "$PI_SOURCE/packages/coding-agent/package.json")
[[ $(jq -er .version "$installed/$scope/pi-coding-agent/package.json") == "$version" ]]

# Apply the complete package patch order, including earlier changes to interactive mode.
for pkg in coding-agent tui; do
  mkdir -p "$tmp/packages/$pkg"
  cp -R "$PI_SOURCE/packages/$pkg/src" "$tmp/packages/$pkg/"
done
chmod -R u+w "$tmp/packages"
nix-instantiate --eval --strict --json --expr 'map builtins.toString (import ./packages/apps/pi/patches.nix)' |
  jq -r '.[]' | while IFS= read -r file; do
    patch --batch --forward -p1 -d "$tmp" < "$file"
  done

# Exercise patched runtime code with the installed dependencies, never the active session.
mkdir -p "$tmp/node_modules/$scope"
for path in "$installed"/* "$installed/$scope"/*; do
  name=${path#"$installed/"}
  case "$name" in
    "$scope") ;;
    "$scope/pi-coding-agent")
      cp -RL "$path" "$tmp/node_modules/$name"
      chmod -R u+w "$tmp/node_modules/$name" ;;
    *) ln -s "$path" "$tmp/node_modules/$name" ;;
  esac
done
cp -R "$root/modules/pi/files/extensions/korean-translation" "$tmp/"
cp "$root/packages/tests/pi-translation-split.ts" "$tmp/"
PI_CODING_AGENT_DIR="$tmp/agent" PI_SUBAGENT_CHILD=0 bun "$tmp/pi-translation-split.ts"
