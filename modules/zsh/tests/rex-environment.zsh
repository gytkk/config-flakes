#!/usr/bin/env zsh
set -eu

script=${0:A:h:h}/rex-environment.zsh
tmp=$(mktemp -d)
trap 'rm -rf $tmp' EXIT
# The real REX_BIN_DIR contains spaces.
bin="$tmp/Rex Server.app/MacOS"
mkdir -p $bin
cat >$bin/rex <<'EOF'
#!/bin/sh
[ -n "${REX_FAIL:-}" ] && { echo "cannot connect" >&2; exit 1; }
printf '{\n  "session_id": "session:for-%s",\n  "block_id": "%s"\n}\n' "$REX_BLOCK" "$REX_BLOCK"
EOF
chmod +x $bin/rex
export REX_BIN_DIR=$bin

(
  unset REX_SESSION REX_SESSION_BLOCK
  export REX_BLOCK=b1
  source "$script"
  [[ $REX_SESSION == session:for-b1 && $REX_SESSION_BLOCK == b1 && -z ${rex_whoami+x} ]]
)
(
  # A value looked up for this block is kept without another lookup.
  export REX_BLOCK=b1 REX_SESSION=session:kept REX_SESSION_BLOCK=b1 REX_FAIL=1
  source "$script"
  [[ $REX_SESSION == session:kept ]]
)
(
  # A value inherited from another pane is replaced.
  export REX_BLOCK=b2 REX_SESSION=session:for-b1 REX_SESSION_BLOCK=b1
  source "$script"
  [[ $REX_SESSION == session:for-b2 && $REX_SESSION_BLOCK == b2 ]]
)
(
  unset REX_SESSION REX_SESSION_BLOCK REX_BLOCK
  source "$script"
  [[ -z ${REX_SESSION+x} ]]
)
(
  unset REX_SESSION REX_SESSION_BLOCK
  export REX_BLOCK=b1 REX_FAIL=1
  [[ $(source "$script" 2>&1) == *"could not read the Rex session for b1: cannot connect"* ]]
  source "$script" 2>/dev/null
  [[ -z ${REX_SESSION+x} ]]
)
