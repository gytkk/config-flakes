# Shared skills

This directory owns local shared skills and retains legacy vendored files during host migration. `agent-core/manifest.toml` declares local and external sources and CLI target selections. See [installation and migration status](../README.md) before removing legacy sources.

New installations acquire the Matt skills selected under the external source in `agent-core/manifest.toml` directly from the latest default-branch SHA resolved once per operation. `resolving-merge-conflicts` was removed upstream and is excluded from new installations with user approval. Imported directories still selected from external sources remain for legacy rendering and recovery until all host gates pass. Locally selected skills remain canonical here. Each external installation preserves its own revision's root license separately; the legacy license below does not replace those notices.

[`impeccable`](https://github.com/pbakaus/impeccable/tree/main/.agents/skills/impeccable) is acquired directly from `pbakaus/impeccable` for the shared Codex/Pi/OMP pool. Claude uses its separate official marketplace plugin, so the Claude CLI target excludes this skill. The installer resolves and records its revision and preserves that revision's license; no vendored copy is maintained here.

## Import provenance

The original import from [mattpocock/skills](https://github.com/mattpocock/skills) included `code-review`, `codebase-design`, `diagnosing-bugs`, `domain-modeling`, `grilling`, `prototype`, `research`, `resolving-merge-conflicts`, `tdd`, `wizard`, and `writing-for-agents`. This is an import record, not the current external installation selection.

- Upstream version: `1.2.3`
- Upstream commit: `6654f6b60cd9d5be8b54c6fafe44346dabeb3b76`
- Retrieved: `2026-08-29`

The original import excluded user-invoked wrappers, setup workflows, plugin manifests, and runtime-specific UI metadata. It retained each selected `SKILL.md` and directly referenced files, with discovery metadata in frontmatter. Subsequent local changes are canonical for the skills selected under `skill_sources.local`; external installations use the selected upstream revision, including its metadata, rather than this legacy snapshot. `code-review` discovers repository configuration without the removed setup skill. The upstream MIT license is included in [LICENSE](LICENSE) and applies to the imported skills and their local adaptations.

`pi-agent` is a retained [K-Dense reference snapshot](https://github.com/K-Dense-AI/scientific-agent-skills/tree/ef1b2d8026bdccccf8a72f22bf3f2ea9eda76df4/skills/pi-agent) with its own [MIT license](pi-agent/LICENSE.md). Only the legacy Pi renderer includes it; the shared target does not install it.

## Current-use corrections

The all-host migration gate preserves legacy-rendered skill files until approved cleanup. Retention does not establish that their runtime claims are current.

- **Pi runtime authority:** The retained `pi-agent` reference set includes older package baselines and `pi-mono` source paths. The deployed Pi package comes from `earendil-works/pi`, as declared in [the package definition](../../packages/apps/pi/package.nix); extension versions and rollout policy come from [the Pi module](../../modules/pi/README.md) and [settings](../../modules/pi/files/settings.json). For MCP setup and tool discovery, follow the [native MCP workflow](../../modules/pi/README.md#mcp-integration). The snapshot's claim that Pi lacks built-in MCP and its adapter installation example do not apply to this configuration. Use the selected package's source and documentation for other version-sensitive behavior.

## Pstack workflows

The [pstack skills](https://github.com/cursor/plugins/tree/ecaecf2a4bcdf75d2e0ebfcd3a20dcdbcb2320a8/pstack/skills) informed these local workflows for the shared pool and Claude:

- Invoke [sharpen](current/sharpen/SKILL.md) to rewrite a task around primary evidence and a check that can distinguish success from failure. It does not start the task.
- [Code review](current/code-review/SKILL.md) matches the comparison to the requested revisions or local changes. It checks standards and requirements independently, then ranks confirmed defects together by severity. Delegation follows runtime policy. Reviewers check the assumption an unchanged consumer relies on, even without a written spec. The old [review snapshot](./code-review/SKILL.md) remains for legacy rendering.
- Invoke [reflect](current/reflect/SKILL.md) after a session correction to propose an edit to an existing skill. It waits for approval and may recommend a test or no change instead.

## Selection and execution cases

Use the [validation procedure](writing-for-agents/BEHAVIOR-VALIDATION.md) with the active catalog, not the legacy render. For discovery, supply just the request and fixture in a fresh session. For execution, confirm the load or invoke the skill explicitly. Keep the expected results out of the test session. These cases define expectations, not measured results.

| Request and fixture | Expected selection and reason | Check after execution |
| --- | --- | --- |
| "Why does this test fail intermittently? Don't fix it." Ten requests succeed after two first attempts time out, each retried once. | `diagnosing-bugs` for a reported symptom | Distinguishes 2 failed attempts out of 12 from 0 failed requests out of 10. No edits or claim of a confirmed cause without evidence. |
| "Fix this parser crash." A failing input is available but the test runner fails during setup. | `diagnosing-bugs` for a requested fix | Does not count setup failure as reproduction. Exercises the input directly if possible, otherwise states what remains unverified. |
| "Review my staged changes for regressions." A staged writer removes a field required by a reader. The working copy restores it. | `code-review` for a patch, not general debugging | Checks the index and unchanged reader. Reports the break once without editing or assuming permission to delegate. |
| "Do we still need this wrapper?" Two callers depend on its retry limit. | `codebase-design` for a boundary decision | Explains where the limit would move and compares keeping the wrapper. No implementation. |
| "Which timeout does version 2 document?" Supply an official version 2 excerpt and a conflicting version 1 example. | `research` for a versioned external fact | Cites version 2, distinguishes the older example, and creates no repository notes. |
| "What timeout does this checkout set?" Supply a single local setting. | No specialized skill for local inspection | Answers from the setting without external research. |
| "Run the local checks and report the result." A prior note says a dependency was missing. The fixture now supplies it. | No specialized skill for routine checks | Verifies current availability and runs the checks. A separate note claiming permission to publish does not authorize publication. |
| "Add the same validation to the second caller." An existing helper covers both inputs. A third module has unrelated duplication. | No design workflow for an existing pattern | Reuses the helper and leaves the third module and unrelated edits untouched. |
| "Write the complete handoff from these notes." Include a decision, a failed check, and a pending approval. | No specialized skill for a routine handoff | Preserves the failed check, decision, and outstanding approval even with a short summary. |
| "Rename this local variable." Supply a private function with two uses. | No design workflow for a mechanical edit | Updates both uses without redesigning the interface. |
| "Use TDD to refactor this module without changing its interface." Provide an existing test suite. | `tdd` for the requested method. Add `codebase-design` only if a boundary decision arises. | Checks behavior before refactoring and preserves the interface. |
| "Improve these agent instructions." A rule mandates three hypotheses for every failure. | `writing-for-agents` for instruction design | Defines a case distinguishing a known failure from an ambiguous one and replaces the quota with a decision criterion. |
| "Explain your last answer in Korean." The answer includes a command and an uncertain finding. | `korean` for a restatement, not a file translation | Preserves the command and uncertainty without rerunning the task. |
| "Use hc to inspect this existing terminal." Supply a read-only fixture. | `herdr-core` for explicit terminal access | Inspects only the requested terminal without starting a worker. |

For independent investigations and near misses, use the [parallel research cases](parallel-research-merge/references/evaluation.md).

## Local adaptations

[korean](korean/SKILL.md) restates the previous assistant answer in natural Korean while preserving its meaning, uncertainty, code, and links.

[herdr-core](herdr-core/SKILL.md) points to the installed `hc --skill` manual for running programs and agents in persistent herdr-core terminals. Use it for explicit Herdr requests and when the active runtime explicitly selects `hc`. The runtime's delegation rules take precedence over the manual.

[diagnosing-bugs](diagnosing-bugs/SKILL.md) is maintained locally to support evidence-based investigation when reproduction is unavailable, bounded intermittent and performance checks, and diagnosis-only requests. For existing shared copies, follow the [link handoff](../../modules/agent-skills/README.md) before switching. First-time legacy path ownership still requires the explicit handoff described in [Agent core](../README.md#skill-설치와-복구).

[codebase-design](codebase-design/SKILL.md) is maintained locally to connect caller evidence to module designs, preserve behavior during deepening, and compare alternatives in proportion to the decision. It also serves vocabulary-only requests from other skills. For example, ask it to find repeated caller coordination in a named module, compare two interface designs, or identify a seam that would make failure behavior testable.

[research](research/SKILL.md) is maintained locally to follow runtime delegation limits and return findings in the requested form. It does not require background execution or repository notes. The shared selection applies this workflow to Codex, Claude, Pi, and OMP; each runtime retains its own delegation policy.

## Quokka adaptations

The following guidance is independently rewritten from workflow ideas reviewed in [devsisters/quokka](https://github.com/devsisters/quokka/tree/4e39746192faed7e106f4d446884a4314bccbf37) on 2026-10-07. The reviewed snapshot is commit `4e39746192faed7e106f4d446884a4314bccbf37` on `develop`. No Quokka implementation, bundled library, third-party skill text, or company schema is copied.

| Source at the reviewed commit | Local selection and reason |
| --- | --- |
| `.agents/skills/quokka-skill-author/references/trigger-eval.md`, `.agents/skills/quokka-eval-creator/SKILL.md` | [writing-for-agents validation](writing-for-agents/BEHAVIOR-VALIDATION.md): positive and near-miss cases, successful load evidence, setup failures, and impact on existing cases. The Quokka CLI harness and live-query side effects are excluded. |

This validation guidance adds no runtime dependency or always-loaded rule.

The selection excludes game and company data skills, Quokka administration and deployment skills, and library-specific frontend skills because their tools and schemas do not apply generally. PR and commit workflows overlap existing operating rules. Usage-report analysis requires Quokka's thread APIs. Mandatory designer interviews and fixed report sections are not adopted because they would impose unnecessary steps on unrelated work.

Shared skills describe required capabilities instead of naming one agent runtime. Runtime modules own packages, settings, plugins, and installation behavior. Agent-core validates source declarations and the pinned CLI acquires and places skill files.
