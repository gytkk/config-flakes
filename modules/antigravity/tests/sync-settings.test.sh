#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
sync_script="$script_dir/../files/sync-settings.sh"
tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

managed="$tmpdir/managed.json"
printf '%s\n' '{"model": "Gemini 4 Carbon (High)"}' > "$managed"

# 1. Creates a new file with mode 0600 when absent.
target="$tmpdir/fresh/settings.json"
bash "$sync_script" "$managed" "$target"
test "$(jq -r '.model' "$target")" = "Gemini 4 Carbon (High)"
mode=$(stat -c '%a' "$target" 2>/dev/null || stat -f '%Lp' "$target")
test "$mode" = "600"

# 2. Merges model while preserving existing user-local keys.
existing="$tmpdir/existing/settings.json"
mkdir -p "$(dirname "$existing")"
cat <<'EOF' > "$existing"
{
  "agentMode": "auto",
  "model": "Gemini 4 Neon (High)",
  "permissions": {
    "allow": ["command(git status)"]
  },
  "trustedWorkspaces": ["/tmp/project"]
}
EOF
bash "$sync_script" "$managed" "$existing"
test "$(jq -r '.model' "$existing")" = "Gemini 4 Carbon (High)"
test "$(jq -r '.agentMode' "$existing")" = "auto"
test "$(jq -r '.permissions.allow[0]' "$existing")" = "command(git status)"
test "$(jq -r '.trustedWorkspaces[0]' "$existing")" = "/tmp/project"

# 3. Replaces a symlink target with a regular 0600 file while preserving keys.
backing="$tmpdir/backing.json"
printf '%s\n' '{"colorScheme": "light"}' > "$backing"
linked="$tmpdir/linked/settings.json"
mkdir -p "$(dirname "$linked")"
ln -s "$backing" "$linked"
bash "$sync_script" "$managed" "$linked"
test ! -L "$linked"
test "$(jq -r '.model' "$linked")" = "Gemini 4 Carbon (High)"
test "$(jq -r '.colorScheme' "$linked")" = "light"

# 4. Rejects malformed local JSON without overwriting it.
broken="$tmpdir/broken/settings.json"
mkdir -p "$(dirname "$broken")"
printf '{not-json' > "$broken"
if bash "$sync_script" "$managed" "$broken" 2>/dev/null; then
  echo "expected malformed local JSON to fail" >&2
  exit 1
fi
test "$(cat "$broken")" = "{not-json"

# 5. Rejects user-local state keys in managed settings.
bad_managed="$tmpdir/bad-managed.json"
printf '%s\n' '{"model": "Gemini 4 Carbon (High)", "trustedWorkspaces": []}' > "$bad_managed"
if bash "$sync_script" "$bad_managed" "$tmpdir/out.json" 2>/dev/null; then
  echo "expected forbidden managed key to fail" >&2
  exit 1
fi

echo "antigravity sync-settings tests passed"
