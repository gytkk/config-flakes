#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Usage: antigravity-sync-settings <managed-settings.json> <local-settings.json>" >&2
  exit 1
fi
managed="$1"
settings="$2"

if ! jq -e '
  type == "object"
  and (has("trustedWorkspaces") | not)
  and (has("permissions") | not)
  and (has("gcp") | not)
' "$managed" >/dev/null; then
  echo "Antigravity managed settings must be an object without user-local state: $managed" >&2
  exit 1
fi

if [ -e "$settings" ] || [ -L "$settings" ]; then
  if ! jq -e 'type == "object"' "$settings" >/dev/null; then
    echo "Antigravity local settings are not a readable JSON object; leaving them unchanged: $settings" >&2
    exit 1
  fi
fi

mkdir -p "$(dirname "$settings")"
tmp=$(mktemp "${settings}.XXXXXX")
trap 'rm -f "$tmp"' EXIT
if [ -e "$settings" ] || [ -L "$settings" ]; then
  jq --slurpfile managed "$managed" '. + $managed[0]' "$settings" > "$tmp"
else
  jq . "$managed" > "$tmp"
fi
chmod 600 "$tmp"

if [ ! -L "$settings" ] && [ -f "$settings" ] && cmp -s "$settings" "$tmp"; then
  chmod 600 "$settings"
else
  mv -f "$tmp" "$settings"
fi
