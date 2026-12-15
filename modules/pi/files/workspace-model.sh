#!/usr/bin/env bash
set -eu
pi=$1
model=$2
shift 2

if [[ ${PI_SUBAGENT_CHILD:-} == 1 || ( $PWD != "$HOME/workspace" && $PWD != "$HOME/workspace/"* ) ]]; then
  exec "$pi" "$@"
fi

# Pi recognizes management commands only before session options.
case ${1:-} in
  install|remove|uninstall|update|list|config|auth|mcp) exec "$pi" "$@" ;;
esac
for arg in "$@"; do
  case $arg in
    --) break ;;
    --model|--models|--provider|--agent-dir|--no-extensions|-ne|--list-models|--help|-h|--version|-v|\
    -c|--continue|-r|--resume|--session|--session-id|--fork) exec "$pi" "$@" ;;
  esac
done
exec "$pi" --model "$model" "$@"
