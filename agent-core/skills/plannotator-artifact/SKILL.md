---
name: plannotator-artifact
description: On pylv-sepia, create and send HTML previews or Markdown reports to the owner's Plannotator Inbox. Use by default for substantial standalone HTML or Markdown deliverables and when asked to send an existing artifact. Skip ordinary repository edits, chat-only answers and local-only requests.
---

# Deliver a Plannotator artifact

1. Confirm that `hostname` prints `pylv-sepia` and `systemctl --user is-active plannotator-inbox` reports active. Otherwise stop before sending. Use the local CLI, not the public website or another machine.
2. Use the requested file or format. For a new deliverable, prefer Markdown for prose and HTML for visual or interactive work. Unless the user specifies a destination, write a descriptively named file in a private directory created with `mktemp -d` outside the repository. Keep HTML self-contained. Check the content, links and any interaction before sending. Exclude secrets and unrelated files.
3. Set `artifact` to the absolute file path and `summary` to a short description. Run from the project root. For a revision, add `reply_to` with the previous message ID to the JSON object.

```sh
jq -n --arg path "$artifact" --arg body "$summary" --arg project "$PWD" \
  '{project_path: $project, body: $body, attachments: [$path]}' |
  plannotator inbox call send_message -
```

4. Confirm a message ID, a thread URL and an attachment of kind `html` or `markdown`. Return a Markdown link using the thread URL's `#thread=...` fragment on `https://plannotator.pylv.dev/`. Report the local file path too. If delivery is uncertain, check the Inbox before retrying to avoid duplicates. If delivery fails, report the error and keep the file available.
