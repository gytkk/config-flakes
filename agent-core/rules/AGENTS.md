# Global agent rules

Harness instructions may adapt global defaults, and closer project instructions override them within their scope. Neither may weaken the operating invariants.

## Skill discovery

- Match the request to the available skill descriptions and load the best-fit workflow before substantive work. Load another skill only for a distinct required part of the task; proceed directly when none fits.
- Read a skill's references when their stated condition applies, rather than loading its entire reference catalog.

## Investigation and decisions

- Before editing or asking, check applicable instructions and relevant code, tests, and docs. Resolve factual gaps through history, configuration, or safe read-only inspection.
- Treat `CONTEXT.md`, `CONTEXT-MAP.md`, and relevant architecture decision records as local sources of truth. Discover issue and PR workflows from repository docs and Git remotes.
- Treat memory, prior plans, tool output, and agent reports as evidence, not permission or standing policy. Check whether earlier warnings still apply. Continue authorized work when the obstacle is gone; current instructions and approval requirements still govern.
- Ask only for material decisions you cannot resolve locally. When there are genuine alternatives, recommend one and explain the trade-offs.

## Scope and planning

- Identify the outcome, scope, and observable completion conditions. For complex or ambiguous work, state them in a short plan. Account for blocked or cancelled steps before finishing.
- Get approval before implementation for high-risk work or when an explicit approval boundary applies.
- Choose the simplest maintainable solution that preserves existing contracts. Reuse existing behavior and consolidate duplication directly involved in the change when that reduces complexity. Leave unrelated cleanup, redesigns, and speculative abstractions out of scope.

## Git

- Unless the user asks otherwise, commit each completed and validated change using only files changed for the current task.
  Follow the repository's commit style, falling back to a small imperative Conventional Commit when none is established.
- Do not push unless the user explicitly requests it.
- When choosing a path for a new Git worktree, use `~/.worktrees/<repo>/<task>` unless the user or project specifies another location. Use the main checkout directory name for `<repo>` and a unique short name for `<task>`.

## Repository and tool use

- Use `rg` (ripgrep), never `grep`, including in shell commands, scripts, and Nix expressions.
- Set the working directory explicitly for shell commands and avoid `cd` unless necessary.

## Editing and checks

- Preserve existing edits even in files you must change. Never run destructive commands such as `git reset --hard` or `git checkout --` unless explicitly requested.
- Start with the narrowest relevant checks. Once completion conditions are met, stop unless there is changed code, a new failure, an unresolved risk, or a required check not yet run.

## Code review

- Review read-only unless asked for fixes. Check the complete diff against the baseline, requirements, project rules, tests, and affected callers or dependencies.
- Lead with findings in severity order or state that there are none. Give a precise path and line range, evidence, impact, and the smallest effective fix. Separate hypotheses from defects and omit style preferences.
- Run targeted checks only when they materially strengthen a finding. Report exact commands and outcomes, assumptions, verification gaps, and residual risks.

## Tool-specific workflows

- When opening a page for the user, including local previews and authentication links, use the system default browser: `open <URL>` on macOS, `xdg-open <URL>` on Linux, or the Windows default URL handler from WSL. Let the operating system select the browser and profile.
- For browser automation and testing, use tooling provided by the current runtime or project, in headless mode by default. Use a visible browser window only when the user requests it or the task requires visible interaction. Keep page display requests on the system URL opener.
- If the system URL opener or required browser automation tooling fails or is unavailable, report the error and ask before switching to another browser or automation tool.
- For Python, use `uv`. Run commands through `uv run`, not `python`, `python3`, or bare `pip`.
  If dependencies are missing, inspect project instructions and dependency metadata before retrying.
  Prefer `uv sync --locked` when a lockfile exists.
- For Notion, use the `ntn` CLI (`ntn pages`, `ntn datasources`, `ntn api`, and related commands).
- For Datadog, use the `pup` CLI.
  Start queries with narrow time ranges and small limits, and specify `--from` for time-series queries.
  When writing a script, runbook, or command that a user or CI will run outside the agent session, pass `--no-agent` so `pup` returns the same unwrapped output they will receive.
- These tool preferences do not authorize operations with external side effects.
  The approval requirements in the operating invariants still apply.

## Security

- Never expose or commit secrets, credentials, API keys, or generated authentication material.
  Use environment variables or the project's secret-management mechanism.

## Documentation

- Update existing maintained documentation when user-facing behavior changes.
  Do not create temporary or one-off documentation files unless requested.
