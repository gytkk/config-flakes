---
name: diagnosing-bugs
description: Investigates reported failures, incorrect behavior, intermittent bugs, and performance regressions. Covers diagnosis-only requests and bug fixes, not general code review or speculative optimization.
---

# Diagnosing bugs

## Establish the failure

Identify the trigger, expected behavior, observed symptom, and affected environment. Before editing, run the narrowest check that would detect the symptom. Record the inputs, command or steps, and baseline result. A setup failure, unrelated error, or successful exit without a relevant assertion is inconclusive. For a manual step, use the [human feedback template](scripts/hitl-loop.template.sh) or equivalent steps and observable results.

Preserve the original scenario as you simplify it. When several explanations fit, choose a probe whose result distinguishes them. Separate the immediate mechanism from the origin of its inputs. A recent change or a nearby error disappearing does not establish causality.

## When the evidence needs special handling

- **Sensitive inputs:** Redact secrets before displaying or saving output. Retain only necessary fields. Replay in an isolated fixture or authorized test environment with external writes disabled or stubbed. Get authorization for stress testing or production instrumentation.
- **Intermittent failures:** Bound attempts or time. Record failures and totals, separating individual attempts from final outcomes after retries. Preserve relevant seeds, timing, and concurrency. Check the original trigger separately if instrumentation changes it. A short failure-free run does not prove a fix.
- **Performance regressions:** Define the user-visible metric. Compare repeated measurements against a known working state under equivalent workload, resources, configuration, and warm-up. Separate cold and warm runs when relevant. Report variability and test the suspected source of cost.
- **Unavailable reproduction:** Use logs, traces, and code to separate observations from hypotheses. When local investigation cannot help further, request the smallest missing input or user-run check. Never describe a static diagnosis as a reproduced failure.

## Finish within scope

For diagnosis only, give the supporting evidence, remaining uncertainty, and smallest justified correction without editing. If expected behavior is unclear, identify the missing requirement.

For a requested fix, reuse or add regression coverage at the failing boundary. Confirm failure for the reported reason on the original code when possible. A synthetic mutation tests the harness, not the original bug. Apply the correction and rerun the same check without weakening expectations. Recheck the original scenario and affected adjacent behavior under comparable conditions.

Remove only your temporary diagnostics. Distinguish mitigation from correction. If verification remains blocked, label the fix unverified and give the exact follow-up check.
