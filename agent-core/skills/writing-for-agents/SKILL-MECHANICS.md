# Skill mechanics

## Invocation and frontmatter

Use a stable name and a short description. Follow the target runtime's naming, format, and discovery rules.

- For automatic discovery, describe the capability in the third person and include the request types that should trigger it. Use terms from real requests. Add an exclusion when it distinguishes a likely near miss. Keep procedures in the body.
- For a workflow that should run only on explicit request, use `disable-model-invocation: true` where supported and write the description for the user. Verify how each runtime handles the flag. Keep references needed by other workflows accessible without depending on automatic selection of a manual skill.

## One entry point or several

Give a workflow its own skill when users ask for it independently or another skill must invoke it. If only one branch needs extra detail, link a reference directly from that branch instead of adding another always-visible description.

Use a router only when several distinct workflows share an entry point and the agent can choose among them from the request. State each distinguishing condition and link directly to the matching workflow. Test adjacent cases for unintended selection.
