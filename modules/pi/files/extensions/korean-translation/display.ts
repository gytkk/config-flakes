import { createHash } from "node:crypto";
import { getMarkdownTheme, type ExtensionContext, type SessionEntry, type Theme } from "@earendil-works/pi-coding-agent";
import { type Component, Container, Markdown, matchesKey, ScrollView, type TUI, type TuiMouseEvent, stripTerminalSequences, Text, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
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

export type Layout = "auto" | "split" | "compact";
export function isLayout(value: unknown): value is Layout {
  return value === "auto" || value === "split" || value === "compact";
}

class TranslationView extends ScrollView {
  // Consume only wheel events. Selection auto-scroll relies on scrollBy returning unused movement.
  override handleMouse(event: TuiMouseEvent) {
    if (event.type !== "wheel") return super.handleMouse(event);
    this.scrollBy(event.wheelDelta ?? 0);
    return {
      handled: true as const, render: false,
      target: { component: this, originX: event.screenX - event.x, originY: event.screenY - event.y, width: event.width, height: event.height },
    };
  }
}

// The host opts in by mounting this view and reporting visibility before measuring
// the dock. A stock or regular-mode TUI just renders the bounded widget.
export function preview(tui: TUI, theme: Theme, layout: Layout, inlineImages: boolean) {
  const tail = new Markdown("", 1, 0, getMarkdownTheme());
  const full = new Markdown("", 1, 0, getMarkdownTheme());
  const body = new Container();
  body.addChild(full);
  let visible = false;
  let hidden = false;
  // Arrows show which way the right-hand pane moves.
  const button = () => hidden ? " ◂ 번역 보기 " : " ▸ 번역 숨기기 ";
  const buttonStart = (width: number) => Math.max(0, width - visibleWidth(button()) - 1);
  let completed: DisplayEntry | undefined;
  let editor: Component | undefined;
  const host = tui as TUI & { getFocusedComponent?(): Component | null };
  function blur() {
    if (editor && host.getFocusedComponent?.() === reader) tui.setFocus(editor);
  }
  const koreanPane = Object.assign(new TranslationView(body, { follow: "end", overscroll: "contain" }), {
    koreanLayout: layout,
    setKoreanVisible(value: boolean) {
      visible = value;
      if (!value) blur();
    },
  });
  const reader = {
    get koreanPane() { return inlineImages || hidden ? undefined : koreanPane; },
    toggle() {
      if (!visible && !hidden) return false;
      hidden = !hidden;
      if (hidden) koreanPane.setKoreanVisible(false);
      tui.requestRender();
      return true;
    },
    handleMouse(event: TuiMouseEvent) {
      if ((!visible && !hidden) || event.button !== "left" || event.y !== 0) return;
      const x = event.x - buttonStart(event.width);
      if (x < 0 || x >= visibleWidth(button())) return;
      if (event.type === "click") reader.toggle();
      return { handled: true };
    },
    useCompactForImages() {
      inlineImages = true;
      koreanPane.setKoreanVisible(false);
      tui.requestRender();
    },
    capturesViewportInput: true,
    // An overlay may restore its previous focus after this widget was removed.
    set focused(value: boolean) { if (value && !visible) blur(); },
    focus() {
      const current = host.getFocusedComponent?.();
      if (!visible || !current || tui.hasOverlay() || (current !== reader && current.capturesViewportInput)) return false;
      if (current !== reader) editor = current;
      tui.setFocus(reader);
      tui.requestRender();
      return true;
    },
    handleInput(key: string) {
      const page = Math.max(1, koreanPane.viewportHeight - 1);
      if (matchesKey(key, "escape")) blur();
      else if (matchesKey(key, "home")) koreanPane.scrollTo(0, { disableFollow: true });
      else if (matchesKey(key, "end")) koreanPane.scrollToEnd();
      else if (matchesKey(key, "up")) koreanPane.scrollBy(-1);
      else if (matchesKey(key, "down")) koreanPane.scrollBy(1);
      else if (matchesKey(key, "pageUp")) koreanPane.scrollBy(-page);
      else if (matchesKey(key, "pageDown")) koreanPane.scrollBy(page);
      tui.requestRender();
    },
    setLayout(next: Layout) {
      blur();
      hidden = false;
      koreanPane.koreanLayout = next;
      tui.requestRender();
    },
    update(text: string, final?: DisplayEntry) {
      completed = final;
      full.setText(text);
      if (!final) tail.setText(text.trimEnd().slice(-4096));
      tui.requestRender();
    },
    suppressesEntry(data: DisplayEntry) {
      return (visible || hidden) && completed !== undefined && data.direction === "output" && data.sourceId === completed.sourceId &&
        data.sourceHash === completed.sourceHash && data.replaces === completed.replaces && data.text === completed.text;
    },
    keepsEnglish(id: string) { return (visible || hidden) && completed?.sourceId === id; },
    render(width: number): string[] {
      if (visible || hidden) {
        const hint = host.getFocusedComponent?.() === reader ? "↑↓ / PgUp / PgDn · End 최신 · Esc 입력창" : "/translate toggle";
        const start = buttonStart(width);
        const label = truncateToWidth(hint, Math.max(0, start - 2));
        // Filled at rest: multiplexers may not forward the pointer movement a hover style needs.
        const chip = theme.inverse(theme.fg("accent", theme.bold(button())));
        return [truncateToWidth(" ".repeat(Math.max(0, start - 2 - visibleWidth(label))) + theme.fg("muted", label) + " ".repeat(Math.min(2, start)) + chip, width)];
      }
      return completed ? [] : tail.render(width).slice(-6);
    },
    invalidate() { tail.invalidate(); full.invalidate(); },
    dispose() { koreanPane.setKoreanVisible(false); },
  };
  return reader;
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
