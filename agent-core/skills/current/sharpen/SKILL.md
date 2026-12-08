---
name: sharpen
description: Rewrite a task with a concrete method and an independent check, keeping its scope unchanged.
disable-model-invocation: true
---

Return a rewritten request, not an implementation. Preserve the user's goal, scope, constraints and unresolved preferences. Start from the most direct evidence available to the person doing the work: for example, the failing input rather than a summary of the failure. If the evidence is missing, say what to obtain rather than inventing it.

Specify the method and the observable result that would distinguish success from a plausible wrong answer. Where a small experiment could settle a technical choice, ask for the comparison and a recommendation based on its result. Leave choices about product behavior or preferences to the user. Stop after the rewritten request.
