# Prose quality

Apply these rules to documentation, comments, reports, prompts, commit messages, and other maintained prose.

## Accuracy and voice

- Lead with the main point. Preserve the author's voice, meaning, uncertainty, identifiers, official names, and quotations. Add specifics only when supported by evidence.
- Give enough context to identify who does what, under which conditions, and with what result. Use consistent terms and define unfamiliar abbreviations.
- Keep each point concise. When a report or handoff is the reader's complete record, include every material finding, decision, qualification, and open issue even if the summary is short.
- Cut filler, promotional language, repeated conclusions, and rhetorical contrasts. Use lists for parallel items.

## Technical writing

- Describe current system behavior. Reserve change narration for changelogs, release notes, and migration guides.
- Write a one- or two-line comment or docstring only when it is necessary to explain a reason, constraint, unit, invariant, or behavior the code cannot reveal.
- Keep documentation close to the maintained source of truth. Do not copy details that readers can obtain cheaply from current configuration or command output.

## Punctuation and formatting

- Use ASCII punctuation in prose. Use straight quotes and rewrite em dashes, en dashes, and double hyphens as sentence punctuation.
- Preserve established spelling and required hyphens in official names, identifiers, URLs, commands, and quotations.
- Keep each Markdown paragraph on one source line. Add line breaks only for Markdown structure or meaning.
- In chat, use short labeled Markdown links such as `[devsisters/ark#422](https://github.com/devsisters/ark/pull/422)`. If a bare URL is required, follow it with whitespace so punctuation or Korean particles stay outside the link.
- Use sentence case for English headings and avoid decorative formatting or emojis.

## Korean prose

### Word choice

- Write in Hangul without Hanja. Prefer explicit predicates to coined nouns: `내장되어 있지 않은` over `미내장`, `값이 달라지지 않는다` over `무영향`. Keep familiar terms like `미확인` and `비정상`.
- Keep official names and established English technical terms like `dot notation`. Prefer familiar Korean (`모범 사례`) or Korean with the original (`비정상(anomaly)`) to unfamiliar transliterations.
- Name the action precisely: `명시하다`, `고정하다`, or `저장하다` instead of `박다`. Describe behavior literally: `링크가 끊어진다`, `원본이 바뀌어도 사본은 갱신되지 않는다`. Avoid dramatization such as `조용히`.
- Name the actual concept: `분류 기준`, `기존 네이밍 관행`, `기준 문서`, `메트릭 기록`. Reserve `관측` for contrasting actual data with defined or expected behavior.

### Sentences

- Explain mechanisms with clear subjects, particles, and predicates instead of noun chains or metaphors. Connect related clauses with endings like `~므로`, `~지만`, and `~는데`.
- Give contrasted subjects separate sentences or bullets, and each conditional branch its own bullet. Preserve noun endings like `건너뜀` in lists and tables.
- Include counts when they inform a decision, constraint, or sense of scale. Use `A가 아니라 B다` only to correct a real misunderstanding or distinguish easily confused concepts.
- When creating a PR with a Korean title, end the title with a concise action noun such as `분리`, `추가`, `수정`, or `제거`, rather than a sentence ending such as `분리한다`. Attach Korean particles directly to the preceding word, including English identifiers. Example: `feat(core)!: schema와 composite의 summary를 doc에서 분리`.

## Final review

- Review substantive prose once for accuracy, clarity, and consistency, then stop polishing unless a material issue remains.
