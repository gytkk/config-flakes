import { createHash } from "node:crypto";
import { getMarkdownTheme, type ExtensionContext, type SessionEntry } from "@earendil-works/pi-coding-agent";
import { Markdown, matchesKey, stripTerminalSequences, Text, truncateToWidth } from "@earendil-works/pi-tui";
import type { Output } from "./output";

export const ENTRY_TYPE = "korean-translation";
export const PAIR_TYPE = "korean-translation-input-pair";
export const FAILURE_TYPE = "korean-translation-failure";
export type DisplayEntry = Partial<Output> & {
  direction: "input" | "output"; text: string; sourceId?: string; sourceHash?: string; replaces?: string;
};
export const digest = (text: string) => createHash("sha256").update(text).digest("hex");
export const commandText = (text: string) => /^\s*[!/]/.test(text);

type Source = { role: "assistant" | "user"; text: string; single: boolean };
type DisplayRecord = { id: string; data: DisplayEntry; failed: boolean };

// Use the same compaction-aware projection as the transcript, not all saved branch entries.
export function history(entries: SessionEntry[]) {
  const sources = new Map<string, Source>();
  const records = new Map<string, DisplayRecord>();
  const ambiguous = new Set<string>();
  for (const [i, entry] of entries.entries()) {
    if (entry.type === "message") {
      const { role } = entry.message;
      if (role !== "assistant" && role !== "user") continue;
      if (role === "assistant" && !["stop", "toolUse"].includes(entry.message.stopReason)) continue;
      const { content } = entry.message;
      const blocks = typeof content === "string" ? [content] : content.flatMap(b => b.type === "text" ? [b.text] : []);
      const text = blocks.join("\n\n");
      if (!text.trim()) continue;
      sources.set(entry.id, { role, text, single: blocks.length === 1 });
      // A saved input alone is insufficient: auth may have failed, or a fork may reuse the same English text.
      const parent = entries[i - 1];
      if (role !== "user" || parent?.type !== "custom" || parent.customType !== ENTRY_TYPE || parent.id !== entry.parentId) continue;
      const pair = entries[i + 1];
      if (pair?.type !== "custom" || pair.customType !== PAIR_TYPE || pair.parentId !== entry.id || pair.data !== parent.id) continue;
      const data = parent.data as DisplayEntry | undefined;
      if (data?.direction === "input" && typeof data.text === "string" && /\p{Script=Hangul}/u.test(data.text) && !commandText(data.text) && data.sourceHash === digest(text)) {
        records.set(entry.id, { id: parent.id, data, failed: false });
      }
    } else if (entry.type === "custom" && (entry.customType === ENTRY_TYPE || entry.customType === FAILURE_TYPE)) {
      const data = entry.data as DisplayEntry | undefined;
      if (data?.direction !== "output" || !data.sourceId) continue;
      const source = sources.get(data.sourceId);
      const failure = entry.customType === FAILURE_TYPE;
      if (source?.role !== "assistant" || data.sourceHash !== digest(source.text) ||
          (!failure && (typeof data.text !== "string" || !/\p{Script=Hangul}/u.test(data.text))) ||
          records.get(data.sourceId)?.id !== data.replaces) {
        ambiguous.add(data.sourceId);
        continue;
      }
      records.set(data.sourceId, { id: entry.id, data, failed: failure || data.recovered !== undefined });
    }
  }
  const compact = new Map<string, Source>();
  let retry;
  for (const [id, source] of sources) {
    const record = records.get(id);
    if (!record || ambiguous.has(id)) continue;
    if (record.failed) retry = { id, source, record };
    else if (source.single && !commandText(source.text)) compact.set(id, source);
  }
  return { sources, compact, retry };
}

export function preview(ctx: ExtensionContext) {
  let update: ((text: string) => void) | undefined;
  return (text: string) => {
    const tail = text.trimEnd().slice(-4096);
    if (update) return update(tail);
    ctx.ui.setWidget(ENTRY_TYPE, tui => {
      const md = new Markdown(tail, 1, 0, getMarkdownTheme());
      update = next => { md.setText(next); tui.requestRender(); };
      return { render: width => md.render(width).slice(-6), invalidate: () => md.invalidate() };
    });
  };
}

export async function original(ctx: ExtensionContext, id?: string) {
  const { sources } = history(ctx.sessionManager.buildContextEntries());
  const source = id ? sources.get(id) : [...sources.values()].reverse().find(s => s.role === "assistant");
  if (!source) return ctx.ui.notify("현재 대화에 표시할 원문이 없습니다.", "info");
  await ctx.ui.custom<void>((tui, theme, _keys, done) => {
    const body = new Text(stripTerminalSequences(source.text), 0, 0);
    let offset = 0;
    return {
      render(width) {
        const lines = body.render(width);
        const rows = Math.max(1, Math.floor(tui.terminal.rows * 0.6));
        offset = Math.min(offset, Math.max(0, lines.length - rows));
        return [theme.fg("accent", truncateToWidth("영어 원문 · ↑↓ · Esc", width)), ...lines.slice(offset, offset + rows)];
      },
      invalidate: () => body.invalidate(),
      handleInput(key) {
        if (matchesKey(key, "escape") || key === "q") return done();
        if (matchesKey(key, "down")) offset++;
        if (matchesKey(key, "up")) offset = Math.max(0, offset - 1);
        tui.requestRender();
      },
    };
  }, { overlay: true });
}
