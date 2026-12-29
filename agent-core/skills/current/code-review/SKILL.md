---
name: code-review
description: Review a PR, branch, commit range, or local changes for defects, project standards, and requirement gaps. Use for staged or unstaged work and requests like "review since X", not general design advice.
---

# Code review

## Match the comparison to the request

Use the supplied diff when that is the review target. Otherwise verify the requested revisions and inspect the actual patch, including new files. Ask only if plausible comparisons would change the review and the repository cannot resolve the scope.

- PR or branch: verify the target and head revisions. Use `git diff <base>...<head>` for changes since their merge base. Check that the local head matches the requested revision before relying on local files.
- Changes since an exact commit: use `git diff <commit> HEAD` for the committed snapshot comparison. Honor explicit endpoints and path limits.
- All uncommitted work: inspect `git status --short --untracked-files=all`, `git diff --cached`, and `git diff` separately. Read relevant untracked files directly without staging them. Use `git diff HEAD` for the combined tracked result when `HEAD` exists. A staged change can be reversed in the working tree.
- Staged or unstaged only: use `git diff --cached` or `git diff`, respectively. For staged content use `git show :<path>` when the working copy differs. Flag checks run on a different snapshot.

Distinguish an empty comparison from a missing revision or incomplete patch. State any coverage limit before drawing a conclusion.

## Check two independent questions

- **Standards:** Does the change violate a documented project rule? Cite the rule. Treat design smells as prompts to inspect concrete failure modes, not findings on their own.
- **Spec:** Does the change satisfy the request, including boundary cases, without unrelated behavior changes? Use the supplied requirements, linked issue, or relevant repository spec. Follow the project's tracker workflow. If requirements are unavailable, identify the gap and continue checking for regressions without inventing intent.

These are separate questions, not a required worker count. Review in the parent unless delegation is authorized and useful. Give any independent reviewer the same comparison and verify their evidence before reporting it.

## Check affected consumers

When a contract crosses components, trace it to an unchanged consumer even without a written spec. Identify the assumption that keeps it working, such as a reader accepting a writer's new output. Use the smallest authorized read-only check that could disprove it. If it cannot run, cite the code inspected and state what remains unverified.

## Report findings

Rank confirmed findings by severity across both questions. Report each defect once, with the triggering input, location, impact, evidence, and smallest effective correction. Identify the affected rule or requirement where applicable. State which checks were inconclusive or out of scope. If there are no findings, say so without treating missing evidence as a pass.
