# Reading long Korean translations in Pi

Scope: Pi 1.12.0, [translation extension](files/extensions/korean-translation/) at `200de966`. This investigation distinguishes shipped behavior from design options. See the [operating instructions](README.md#korean-conversation-translation) for current commands.

## Reported problem and evidence

The user reported that a long bottom view obscured the live English answer and appeared to stop on its first page. We have not reproduced that exact screen in a running interactive session. First identify which surface is visible and whether the session loaded the current extension with `/reload`.

- **Automatic translation preview.** The earlier widget rendered all translated paragraphs. In Pi's installed `dist/modes/interactive/interactive-mode.js:2061-2076`, the ten-line cap applies to string arrays, not component factories. An unbounded Markdown component can therefore push the conversation out of view. The [current preview](files/extensions/korean-translation/display.ts#L67) keeps a 4,096 UTF-16 code unit suffix and the last six rendered lines, not the first page. An isolated check fed 120 updates at each of 24, 80 and 120 columns. The latest marker was visible at every update and the component stayed within six rows. This did not exercise other widgets, terminal height or scrollback.
- **Original viewer.** `/translate original` opens a separate overlay with a snapshot of saved text, initially at line zero. It uses about 60% of terminal height plus a header. Up and Down scroll one line. It does not follow the live English stream or implement page navigation. A stationary first page here is different from a stalled translator.
- **Translation progress.** The [output queue](files/extensions/korean-translation/output.ts) waits for a completed blank line outside protected spans or turn completion. A long paragraph, open fence, slow request or queued batch can leave the preview unchanged while English advances. The 32-request limit and stop after two consecutive failed batch requests can also leave later paragraphs in English. Check call counts and completion state before diagnosing a rendering fault.

## Low-risk option

Keep the native stream visible. Size the preview after wrapping, reduce it on short terminals, and fall back to status only if space is scarce. Pi's other widgets and a growing editor consume rows too. A fixed percentage of terminal height alone cannot guarantee space for English. Use a separate reader for the full translation rather than growing the widget. Follow new paragraphs until the reader scrolls up, preserve that position and indicate new content, then resume following on End. Support Page Up, Page Down, Home, End and Escape. Reuse existing translations without provider calls. These reader and sizing changes are proposals, not installed commands.

## Fullscreen reproduction

I reproduced the first-page symptom in the installed layout engine, not in the user's live session. In Bun, pass fixed-height, one-line numbered components to Pi's createChatViewport and renderLayoutFrame at 80 columns by 24 rows. Use a 100-row document, no pending messages, one status row, three editor rows and one footer row. Vary only the above-editor widget height:

| Widget rows supplied | English rows visible | Korean rows visible | Other visible rows |
| ---: | --- | --- | --- |
| 100 | 100 only | 1 through 20 | Editor only |
| 6 | 88 through 100 | 1 through 6 | Status, editor and footer |

The fullscreen transcript follows its end, but the dock is a fixed stack, not a second scroll view. The transcript can shrink to one row. Clipping a tall widget keeps its start. Updates below that clipped region look frozen even while the source grows. This explains the earlier behavior without requiring a translation failure. The current six-row component is not equivalent to the 100-row fixture. A repeat after reload warrants recording terminal dimensions, TUI mode, which view is open, editor height and other widgets before changing the translator.

## Inline paragraph replacement

**Verdict:** feasible as a display transformation on a subsequent render, but not reliable as a complete live replacement using only the current extension hook. It also removes some English from view, so it does not satisfy simultaneous comparison by itself.

Pi passes the transformer one Markdown block synchronously. During streaming it supplies no saved message ID. In contrast, the extension [joins assistant text blocks](files/extensions/korean-translation/index.ts) with blank lines. Flattened offsets cannot safely address individual rendered blocks. Identical text, edits to the streamed prefix and branch changes make a cache keyed by text alone unsafe.

### Cache experiment

I instantiated Pi's AssistantMessageComponent with a synchronous transformer backed by a switchable translation. Each render used the same component. The counter below counts transformer calls, not provider requests.

| Action | Visible text | Cumulative calls |
| --- | --- | ---: |
| Stream the first paragraph and an incomplete second paragraph, width 50 | First. Next | 1 |
| Make Korean available and render again at width 50 | First. Next | 1 |
| Append English text through updateContent | 첫째. Next... | 2 |
| Disable replacement and resize to width 45 | First. Next... | 3 |
| Enable replacement, invalidate the component and render at width 45 | 첫째. Next... | 4 |

A translation can finish after the last English delta. Merely scheduling another frame is not enough: Markdown returns cached lines before calling its transformer. Component invalidation worked in isolation. Whole-TUI invalidation is broader than necessary and does not solve message identity. In regular mode, changing content above the previous viewport can cause a full redraw that clears terminal scrollback. Avoid rewriting older rows as a workaround.

### Safe implementation boundary

1. Give the active assistant render a stable turn and block identity that survives the transition to a persisted entry, plus a way to invalidate only that block. Pi would need to expose this to the extension or implement it in the renderer. Do not look up private chat children by index.
2. Keep original source spans and translations separately. Key each result by session, branch, turn, block and source range. Before publishing, compare the exact source slice and discard stale results. Never translate inside render or modify the underlying message.
3. Replace only complete, independent prose blocks. Leave the unfinished English suffix visible. Blank lines alone do not establish safe Markdown boundaries inside lists, quotes, tables, fences or reference links. Keep ambiguous structures in English until a safe boundary or final display. Preserve failures in place.
4. Coalesce updates per frame. Anchor a scrolled reader to a source paragraph and intra-paragraph offset, not an absolute screen row. When a turn finishes, show either the inline result or the existing saved display entry, never both. On abort, mismatch or missing identity, leave English visible and use the current fallback.

## Persistent split screen

**Verdict:** the strongest option when both languages must stay visible. Pi's fullscreen toolkit supports the layout. The extension API does not offer a slot beside the transcript. A native split therefore needs a Pi integration change, not just a wider widget.

### Layout experiment

I rendered a vertical stack with a growing horizontal stack above a three-row editor. The horizontal stack held two independent ScrollView components with equal growth, zero basis, one column of gap, hidden scrollbars and end following. English was primary. At 121 columns by 24 rows, each view had 21 rows. Both displayed line 100 at the bottom. Scrolling only Korean up ten rows changed the bottom pair to English 100 and Korean 90. Returning Korean to the end restored 100 and 100. This proves independent scrolling in the layout engine, not keyboard routing, selection or production integration.

An overlay does not reserve columns. In a separate 16-column compositor check, overlaying the right eight columns of `LEFT____RIGHT___` with `KOREAN__` produced `LEFT____KOREAN__`. The English suffix was obscured, not rewrapped. A non-focusing overlay has the same geometric problem.

### Integration choices

| Approach | Benefit | Limitation |
| --- | --- | --- |
| Native fullscreen side pane | Both documents wrap at their own widths. The editor and footer span the screen. | Requires changing Pi's chat viewport composition and lifecycle. |
| Bounded horizontal strip above the editor | Available through the current widget API without covering columns. | Competes for height. It is not a true independently allocated pane. |
| Separate terminal pane | The terminal reserves real space and resizes Pi. Can work in regular mode. | Requires a companion reader, pane lifecycle and a local stream of translations. Saved entries alone cannot provide live previews. |
| Two-column reader opened on demand | Can compare English and Korean in an extension-owned view. | Temporarily covers the conversation and must explicitly follow live updates. Not a persistent split. |

For the native version, retain the existing transcript and its primary scroll behavior. In Pi's createChatViewport, replace only the growing transcript row with a horizontal stack containing that transcript and an optional translation scroll view. Leave pending messages, status, widgets, editor and footer in the original dock. The fullscreen TUI exposes setLayoutRoot, but Pi owns that root and remounts it when switching renderers. Replacing it from an extension would risk losing the editor, focus, search and cleanup behavior. A host-owned optional pane registration would let extensions provide content without taking ownership of the screen. The repository's [Pi package](../../packages/apps/pi/package.nix) already has a patch mechanism. A host change would require separate approval, version-specific tests and installation, not just a reload.

Suggested initial policy, not a measured optimum:

- Use a split only in fullscreen when both panes can retain about 50 usable columns after padding, gutter and scrollbars, and the dock leaves enough rows. Otherwise use the compact preview. Offer a manual collapse and remember the user's preference separately from the effective layout.
- Keep English and the prompt primary. Route page keys to Korean only in explicit reading mode. Escape returns focus to the editor. Route wheel events by pane, and leave Pi dialogs, transcript search and selection intact. Default scroll and search behavior targets the primary view, so verify the second view explicitly.
- Follow each pane independently. When Korean is scrolled back, preserve its paragraph anchor, count new paragraphs and resume on End. Do not synchronize raw row numbers across languages. Retain the last completed translation until the next response starts. Avoid showing the same full Korean text in both panes while keeping the saved entry available for replay and fallback.
- Use one translation queue for all views. Cancel stale updates on branch changes, reload and shutdown. For an external pane, use an opt-in session-scoped local channel, restrict access, disconnect on shutdown and avoid a second persistent transcript. Never stream thinking, tool payloads or authentication data.

## Decision and verification plan

If the requirement is to see the live English original continuously, prioritize a fullscreen split prototype over inline replacement. If changing Pi itself is out of scope, use the compact preview and an on-demand reader. Do not build a persistent overlay. Inline replacement is better suited to a separate Korean-first reading preference.

Before rollout, exercise both regular and fullscreen modes with actual terminal input. Test narrow and wide windows, resizing during translation, a multiline editor, other widgets, repeated paragraphs, mixed code and prose, Korean wide characters, tool turns and a translation arriving after the final delta. Verify independently that English stays visible, Korean advances past page one, scrolling back does not snap to the end, End resumes following, and switching modes does not issue requests or change saved model messages. Test cancellation, retry, compaction, branch switching and reload with an outstanding request. No live provider benchmarks or end-to-end terminal tests were performed for this report.

## Version-specific source references

These locations are relative to the installed Pi 1.12.0 packages. They are source references, not repository paths.

- pi-coding-agent: dist/core/extensions/types.d.ts:53-57,118-151,1224-1229 (widget placement, overlays and transformer context); dist/modes/interactive/components/assistant-message.js:41-45,82-116 (invalidation and text rendering).
- pi-coding-agent: dist/modes/interactive/interactive-mode.js:699-702,782-796,2061-2076,3035-3038,3083 (mounting, widget creation and live rendering); dist/modes/interactive/chat-viewport.js:3-27 (transcript and dock).
- pi-tui: dist/components/markdown.js:335-353 (cache); dist/tui.js:395,870-875,967-975,1350 (composition, invalidation, redraw and clipping); dist/tui-main-screen.js:318-325,486-488 (regular-mode redraw).
- pi-tui: dist/tui-alt-screen.js:150-164,411,574-591 (layout root, primary search and paging); dist/layout.js:99-134 (stack allocation); dist/components/scroll-view.d.ts:49-69 (scroll and follow controls).
