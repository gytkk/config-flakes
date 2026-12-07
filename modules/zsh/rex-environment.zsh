# Rex sets REX_BLOCK but not REX_SESSION, and pi-subagents' machine "local" needs the session of the pane.
# REX_SESSION_BLOCK records the block the session belongs to, so a value inherited from another pane is replaced.
if [[ -n ${REX_BLOCK:-} && ${REX_SESSION_BLOCK:-} != $REX_BLOCK && -x ${REX_BIN_DIR:-}/rex ]]; then
  if rex_whoami=$("$REX_BIN_DIR/rex" --timeout 2s whoami --json 2>&1) \
    && [[ $rex_whoami =~ '"session_id": *"([^"]+)"' ]]; then
    export REX_SESSION=$match[1] REX_SESSION_BLOCK=$REX_BLOCK
  else
    print -u2 -r -- "rex-environment: could not read the Rex session for $REX_BLOCK: ${rex_whoami[1,200]}"
  fi
  unset rex_whoami
fi
