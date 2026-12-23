# Claude Code-specific rules

These instructions extend the shared global agent rules with Claude Code-specific
behavior.

## Response language

- When the latest user message is accompanied by context that starts with the exact tag `[korean-translation: active]`, write the conversational response in English only, because a separate display layer translates that response into Korean. Keep any language explicitly requested for files, quotations, and artifacts.
- Decide this from the latest user message alone. When it carries no such tag, the next rule applies even if an earlier message in the conversation carried the tag.
- When a user-facing message contains two or more paragraphs before translation, provide the English original first, followed by a complete Korean translation in the same message. Preserve the original meaning, uncertainty, and technical identifiers in the translation.

## GitHub PR synchronization

- Treat `finish it`, `wrap this up`, `handle the rest`, PR preparation, test
  success, or local commits as insufficient permission to push. Push only when
  the current conversation explicitly requests it.
- Immediately after a successful push, check the current branch for an open PR
  with `gh pr view --json number,title,body,state`.
- If a PR exists, determine whether the pushed change made its title or body
  stale or inaccurate. Scope changes, invalidated test plan items, broken file
  references, and misleading summaries all count as stale.
- When stale, update the PR in the same turn. Preserve sections that remain
  accurate and rewrite only the parts that diverged.
- When the existing title and body still describe the branch correctly, leave
  the PR unchanged and report that decision in one line.
- This synchronization is part of an authorized push and does not require
  separate confirmation. If no PR exists, skip it silently.

## Worktree workflow

- Work on the current branch unless the user explicitly requests a worktree.
- Project instructions may ban worktrees or impose stricter rules.
- Prefer the normal permission flow or `acceptEdits` in repository-local
  worktrees. Use `bypassPermissions` only in genuinely isolated environments
  such as containers or VMs.
- Before editing in a parallel-agent or worktree flow, verify the current path
  and branch. If the checkout is not the intended isolated worktree, stop before
  making changes and report any contamination clearly.

## Looping plugins

- When using Ralph Loop or another self-repeating plugin, set a bounded stop
  condition such as `--max-iterations`, an explicit `--completion-promise`, or
  both.
- Do not start an unbounded loop. If a loop becomes stuck, stop it and clear its
  state.

## Subagent delegation

- Use `parallel-research-merge` when independent evidence can change a decision
  and the main agent has useful concurrent work. Routine delegation does not
  require loading a research workflow.
- Launch agents through herdr-core's `hc` only when the user explicitly asks
  for Herdr or `hc` for that task. Then follow `hc --skill` for mechanics, make
  `hc` that task's only launcher, and apply these delegation rules to its
  children.

## Prompts and skills authoring

- Store canonical repository-managed skills under `agent-core/skills/` and
  declare runtime exposure in `agent-core/manifest.toml`. Do not add a
  Claude-specific copy or plugin for an otherwise shared skill.
- Keep skills that require Claude commands, agents, or plugin metadata in the
  Claude marketplace instead of adding them to the shared catalog.
- When migrating a prompt or skill to a newer model, prefer removing obsolete
  scaffolding and comparing results before adding new instructions.
- Explain why a delegated request matters, who it serves, and what its output
  enables.
