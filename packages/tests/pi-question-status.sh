#!/usr/bin/env bash
set -euo pipefail
: "${PI_SOURCE:?Set PI_SOURCE to the pinned Pi source checkout}"
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
core=packages/coding-agent/src/core
mkdir -p "$tmp/$core/extensions"
cp "$PI_SOURCE/$core/extensions/wrapper.ts" "$tmp/$core/extensions/"
chmod u+w "$tmp/$core/extensions/wrapper.ts"
ln -s "$PI_SOURCE/$core/tools" "$tmp/$core/tools"
patch -F0 -d "$tmp" -p1 < "$root/packages/apps/pi/question-status.patch"
WRAPPER="$tmp/$core/extensions/wrapper.ts" bun --input-type=module - <<'JS'
import assert from 'node:assert/strict';
const { wrapRegisteredTool } = await import(process.env.WRAPPER);
const calls = [];
const ui = { custom: (_factory, options) => calls.push(options) };
const runner = { createToolContext: () => ({ mode: 'tui', get ui() { return ui; } }) };
for (const [name, opens] of [['ask_user_question', false], ['ask_user_question', true], ['read', true]]) {
  const definition = { name, execute: (_id, _args, _signal, _update, ctx) => {
    if (opens) ctx.ui.custom(() => {}, { overlay: true });
  } };
  await wrapRegisteredTool({ definition }, runner).execute('id', {});
}
assert.deepEqual(calls, [
  { overlay: true, blocked: { kind: 'question', message: 'Waiting for an answer' } },
  { overlay: true },
]);
JS
