set -euo pipefail

settings=$1
theme=$2
if [[ -L $settings || ( -e $settings && ! -f $settings ) ]]; then
  echo "Not replacing non-regular Crush settings: $settings" >&2
  exit 1
fi

mkdir -p "$(dirname "$settings")"
tmp=$(mktemp "${settings}.XXXXXX")
trap 'rm -f "$tmp"' EXIT
if [[ -f $settings ]]; then
  jq -es --arg theme "$theme" '
    if length == 1 and (.[0] | type == "object") then
      .[0] | .options.tui.active_theme = $theme | .options.tui.transparent = false
    else error("Invalid Crush settings") end
  ' "$settings" > "$tmp"
  if jq -e --arg theme "$theme" '.options.tui | .active_theme == $theme and .transparent == false' "$settings" >/dev/null; then
    exit 0
  fi
else
  jq -n --arg theme "$theme" '{options:{tui:{active_theme:$theme,transparent:false}}}' > "$tmp"
fi
mv -f "$tmp" "$settings"
