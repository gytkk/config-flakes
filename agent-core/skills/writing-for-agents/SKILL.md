---
name: writing-for-agents
description: Designs and revises instructions for agents, including skills, AGENTS.md, CLAUDE.md, and linked guidance. Covers invocation, context placement, sequencing, and completion criteria.
---

# Agent instruction design

## Start with a failure case

Identify a request where the current guidance produces a wrong action, a missed check, or unnecessary work. Specify the input and observable result that would distinguish success. For a new requirement without a recorded failure, label the risk as anticipated. Define the comparison before drafting a rule.

For a new skill, a change to discovery or scope, or a rule covered by examples or evaluations, read [behavior validation](BEHAVIOR-VALIDATION.md) before editing. Test selection separately from what happens after loading.

## Choose where the requirement belongs

- Prefer configuration, a script, or a test when it can reliably enforce the requirement. Keep human preferences, reasons, and decisions that require judgment in prose.
- Put shared expectations in common instructions, repository conventions in project guidance, and tool mechanics in the runtime that owns them. Keep each rule in one authoritative place.
- For skills, read [skill mechanics](SKILL-MECHANICS.md) to choose invocation and frontmatter. Keep the trigger and essential safeguards visible. Link conditional details directly from the decision that needs them, naming the condition and what the reference supplies.
- Keep related conditions, exceptions, and completion criteria together. Split a workflow only when a different trigger, permission boundary, or handoff warrants it.

## Match the procedure to the risk

- When several paths are valid, specify the outcome and decision criterion. For example, require evidence that distinguishes plausible causes rather than a fixed number of hypotheses.
- When consistency matters but inputs vary, give a preferred pattern and say what can vary. A review can use the same evidence standard for different comparisons.
- When order, safety, reproducibility, or an external contract makes variation unacceptable, specify exact steps, prerequisites, validation, and when to stop. Never move a required approval behind an optional reference.

## Check the result

State what the agent must cover and what evidence marks completion. Define what to do when that evidence is unavailable. Give examples only where they distinguish cases the agent might confuse.

Compare the revision with the baseline. Remove duplicated or obsolete guidance, and retain rules that protect a real constraint even if the model usually follows them without prompting. Report untested behavior as such.
