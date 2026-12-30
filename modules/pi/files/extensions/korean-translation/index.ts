import {
  BorderedLoader, DynamicBorder, getMarkdownTheme,
  type ExtensionAPI, type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Container, getCapabilities, Markdown, Text } from "@earendil-works/pi-tui";
import { failureMessage, needsTranslation, translate, TRANSLATION_MODEL, type Translation } from "./translate";

import { outputTranslation, type Output } from "./output";
import { commandText, digest, type DisplayEntry, ENTRY_TYPE, FAILURE_TYPE, history, isLayout, type Layout, original, PAIR_TYPE, preview } from "./display";

const LAYOUT_TYPE = "korean-translation-layout";
const MODE_TYPE = "korean-translation-display";
const STATE_TYPE = "korean-translation-enabled";
const INPUT_TIMEOUT_MS = 60_000;
const OUTPUT_TIMEOUT_MS = 180_000;
type InputResult = { translation: Translation } | { error: unknown };

export default function koreanTranslation(pi: ExtensionAPI) {
  if (process.env.PI_SUBAGENT_CHILD === "1") return;
  let enabled = true;
  let bilingual = false;
  let skip = false;
  let retrying = false;
  let pendingInput: string | undefined;
  let compact: ReturnType<typeof history>["compact"] = new Map();
  let lifetime = new AbortController();

  let layout: Layout = "auto";
  let reader: ReturnType<typeof preview> | undefined;
  let output: ReturnType<typeof outputTranslation> | undefined;
  let toolImage = false;
  function checkToolImages(content: unknown) {
    if (toolImage || !output || !Array.isArray(content) || !getCapabilities().images) return;
    if (content.some(block => block?.type === "image")) {
      toolImage = true;
      reader?.useCompactForImages();
    }
  }
  pi.on("tool_execution_update", event => checkToolImages(event.partialResult?.content));
  pi.on("tool_execution_end", event => checkToolImages(event.result?.content));

  function show(ctx: ExtensionContext, text: string, final?: DisplayEntry) {
    if (!reader) ctx.ui.setWidget(ENTRY_TYPE, (tui, theme) => {
      // Pi's terminal image rows occupy the full width and would hide adjacent Korean text.
      const inlineImages = !!getCapabilities().images && ctx.sessionManager.buildContextEntries().some(entry =>
        entry.type === "message" && "content" in entry.message && Array.isArray(entry.message.content) && entry.message.content.some(block => block.type === "image"));
      reader = preview(tui, theme, layout, inlineImages || toolImage);
      return reader;
    });
    reader?.update(text, final);
  }
  function clearOutput(ctx: ExtensionContext) {
    toolImage = false;
    if (output) {
      output.cancel();
      output = undefined;
      ctx.ui.setStatus(ENTRY_TYPE, undefined);
    }
    if (reader) {
      ctx.ui.setWidget(ENTRY_TYPE, undefined);
      reader = undefined;
    }
  }
  function startOutput(ctx: ExtensionContext) {
    return outputTranslation(ctx, lifetime.signal, OUTPUT_TIMEOUT_MS, text => show(ctx, text));
  }

  function refresh(ctx: ExtensionContext) {
    compact = history(ctx.sessionManager.buildContextEntries()).compact;
  }
  function restore(ctx: ExtensionContext) {
    lifetime.abort();
    lifetime = new AbortController();
    clearOutput(ctx);
    pendingInput = undefined;
    skip = bilingual = false;
    enabled = true;
    layout = "auto";
    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type !== "custom") continue;
      if (entry.customType === LAYOUT_TYPE && isLayout(entry.data)) layout = entry.data;
      if (typeof entry.data !== "boolean") continue;
      if (entry.customType === STATE_TYPE) enabled = entry.data;
      if (entry.customType === MODE_TYPE) bilingual = entry.data;
    }
    refresh(ctx);
  }

  pi.on("session_start", (_event, ctx) => restore(ctx));
  pi.on("session_tree", (_event, ctx) => restore(ctx));
  pi.on("session_compact", (_event, ctx) => { clearOutput(ctx); refresh(ctx); });
  pi.on("session_shutdown", (_event, ctx) => { lifetime.abort(); clearOutput(ctx); });
  pi.on("turn_start", (_event, ctx) => clearOutput(ctx));

  pi.registerMarkdownTransformer((text, { messageType, messageId, isStreaming }) => {
    if (!enabled || bilingual || isStreaming || !messageId || reader?.keepsEnglish(messageId)) return text;
    const source = compact.get(messageId);
    if (!source || messageType !== source.role || text !== (messageType === "assistant" ? source.text.trim() : source.text)) return text;
    return `↳ 영어 · /translate original ${messageId}`;
  }, { messageTypes: ["assistant", "user"] });

  async function retry(ctx: ExtensionContext) {
    const { retry: target } = history(ctx.sessionManager.buildContextEntries());
    if (!target) return ctx.ui.notify("다시 번역할 응답이 없습니다.", "info");
    const session = lifetime.signal;
    const leaf = ctx.sessionManager.getLeafId();
    retrying = true;
    try {
      const translation = await ctx.ui.custom<Output | undefined>((tui, theme, _keys, done) => {
        const loader = new BorderedLoader(tui, theme, "응답 다시 번역 중…");
        const signal = AbortSignal.any([session, loader.signal]);
        const current = outputTranslation(ctx, signal, OUTPUT_TIMEOUT_MS, () => {}, target.record.data);
        current.finish(target.source.text).then(result => done(signal.aborted ? undefined : result), error => {
          if (!signal.aborted) ctx.ui.notify(`${failureMessage(error)} /translate retry`, "warning");
          done(undefined);
        });
        return loader;
      });
      if (!translation || session.aborted || !ctx.isIdle() || leaf !== ctx.sessionManager.getLeafId()) return;
      const data: DisplayEntry = {
        ...translation, direction: "output", sourceId: target.id, sourceHash: target.record.data.sourceHash, replaces: target.record.id,
      };
      pi.appendEntry(ENTRY_TYPE, data);
      clearOutput(ctx);
      show(ctx, data.text, data);
      refresh(ctx);
    } finally {
      retrying = false;
    }
  }

  const usage = "/translate on|off|status|korean|bilingual|original [id]|retry|skip|layout auto|split|compact|focus|toggle";
  pi.registerCommand("translate", {
    description: `Korean/English translation: ${usage}`,
    handler: async (args, ctx) => {
      if (ctx.mode !== "tui") return ctx.ui.notify("번역은 Pi 대화 화면에서만 사용할 수 있습니다.", "warning");
      const [action, id, extra] = (args.trim() || "status").split(/\s+/);
      if (action === "original" && !extra) return original(ctx, id);
      if (action === "toggle" && !id) {
        if (!reader?.toggle()) ctx.ui.notify("표시하거나 숨길 번역 창이 없습니다.", "info");
        return;
      }
      if (action === "focus" && !id) {
        if (!reader?.focus()) ctx.ui.notify("분할 화면에 표시된 번역이 없습니다.", "info");
        return;
      }
      if (action === "layout" && !extra && isLayout(id)) {
        pi.appendEntry(LAYOUT_TYPE, id);
        layout = id;
        reader?.setLayout(layout);
        return;
      }
      if (id || !["status", "on", "off", "korean", "bilingual", "retry", "skip"].includes(action)) {
        return ctx.ui.notify(`사용법: ${usage}`, "warning");
      }
      if (action !== "status" && (!ctx.isIdle() || retrying)) return ctx.ui.notify("현재 응답이 끝난 뒤 다시 시도해 주세요.", "warning");
      if (action === "on" || action === "off") {
        pi.appendEntry(STATE_TYPE, action === "on");
        enabled = action === "on";
        if (!enabled) clearOutput(ctx);
        skip = false;
      } else if (action === "korean" || action === "bilingual") {
        pi.appendEntry(MODE_TYPE, action === "bilingual");
        bilingual = action === "bilingual";
      } else if (enabled && action === "retry") return retry(ctx);
      else if (enabled && action === "skip") skip = true;
      const mode = bilingual ? "한영 병기" : "한국어 우선";
      ctx.ui.notify(`번역 ${enabled ? mode : "꺼짐"}${skip ? " · 다음 입력은 원문 전송" : ""}${action === "status" ? ` (${TRANSLATION_MODEL} · ${layout})` : ""}`, "info");
    },
  });

  pi.registerEntryRenderer<DisplayEntry>(ENTRY_TYPE, (entry, _options, theme) => {
    const outputPad = pi.getSettings().outputPad ?? 1;
    const box = new Container();
    const data = entry.data;
    if (!data || typeof data.text !== "string") return box;
    box.addChild(data.direction === "input"
      ? new Text(theme.fg("accent", "입력 원문"), outputPad, 0)
      : new DynamicBorder((text: string) => theme.fg("border", text)));
    box.addChild(new Markdown(data.text, outputPad, 0, getMarkdownTheme()));
    return {
      render: width => reader?.suppressesEntry(data) ? [] : box.render(width),
      invalidate: () => box.invalidate(),
    };
  });

  pi.on("before_agent_start", (event, ctx) => {
    if (!enabled || ctx.mode !== "tui") return;
    event.systemPromptOptions.sections = {
      ...event.systemPromptOptions.sections,
      korean_translation: "Write conversational responses in English. A separate display layer translates them into Korean. Preserve the language required for files, exact quotations, and requested artifacts.",
    };
  });

  pi.on("input", async (event, ctx) => {
    pendingInput = undefined;
    if (!enabled || ctx.mode !== "tui" || event.source !== "interactive" || event.text.startsWith("!")) return;
    if (skip && event.text.trim() && !commandText(event.text)) { skip = false; return; }
    if (!needsTranslation(event.text, "English")) return;
    const sessionSignal = lifetime.signal;
    const result = await ctx.ui.custom<InputResult>((tui, theme, _keys, done) => {
      const loader = new BorderedLoader(tui, theme, "영어로 번역 중...");
      const signal = AbortSignal.any([sessionSignal, loader.signal, AbortSignal.timeout(INPUT_TIMEOUT_MS)]);
      // Finish through the request's settlement path, including Escape cancellation.
      translate(event.text, "English", ctx, signal).then(
        translation => done({ translation }),
        error => done({ error: signal.aborted ? signal.reason : error }),
      );
      return loader;
    }).catch(error => ({ error }));
    if (sessionSignal.aborted) return { action: "handled" };
    if (!result || "error" in result) {
      const error = result?.error;
      if (!(error instanceof Error && error.name === "AbortError")) {
        ctx.ui.notify(`입력을 보내지 않았습니다. ${failureMessage(error)}`, "warning");
      }
      if (!ctx.ui.getEditorText()) ctx.ui.setEditorText(event.text);
      return { action: "handled" };
    }
    // Custom entries preserve the Korean original without adding it to model context.
    try {
      const sourceHash = !event.streamingBehavior && ctx.isIdle() && !commandText(event.text) ? digest(result.translation.text) : undefined;
      pi.appendEntry<DisplayEntry>(ENTRY_TYPE, { ...result.translation, direction: "input", text: event.text, sourceHash });
      if (sourceHash) pendingInput = ctx.sessionManager.getLeafId() ?? undefined;
    } catch {
      ctx.ui.notify("입력 원문을 세션에 저장하지 못해 요청을 보내지 않았습니다.", "error");
      if (!ctx.ui.getEditorText()) ctx.ui.setEditorText(event.text);
      return { action: "handled" };
    }
    return { action: "transform", text: result.translation.text, images: event.images };
  });

  // The user entry has no ID at input time. Seal the pair only after observing its persisted child.
  pi.on("message_start", (event, ctx) => {
    if (!pendingInput || event.message.role !== "assistant") return;
    const input = pendingInput;
    pendingInput = undefined;
    const leaf = ctx.sessionManager.getLeafEntry();
    if (leaf?.type === "message" && leaf.message.role === "user" && leaf.parentId === input) pi.appendEntry(PAIR_TYPE, input);
  });

  pi.on("message_update", (event, ctx) => {
    if (!enabled || ctx.mode !== "tui" || event.message.role !== "assistant") return;
    const update = event.assistantMessageEvent;
    if (update.type !== "text_delta" || !update.delta.includes("\n")) return;
    const text = event.message.content.filter(block => block.type === "text").map(block => block.text).join("\n\n");
    if (!/\n[ \t\r]*\n/.test(text)) return;
    (output ??= startOutput(ctx)).update(text);
  });

  pi.on("turn_end", async (event, ctx) => {
    if (!enabled || ctx.mode !== "tui" || event.outcome !== "completed" || event.message.role !== "assistant") { clearOutput(ctx); return; }
    const text = event.message.content.filter(block => block.type === "text").map(block => block.text).join("\n\n");
    if (!needsTranslation(text, "Korean")) { clearOutput(ctx); return; }
    if (output && !output.matches(text)) clearOutput(ctx);
    const sessionSignal = lifetime.signal;
    const current = output ??= startOutput(ctx);
    const status = setTimeout(() => {
      if (output === current) ctx.ui.setStatus(ENTRY_TYPE, "번역 중…");
    }, 800);
    const source = { direction: "output" as const, sourceId: event.messageEntryId, sourceHash: digest(text) };
    try {
      const translation = await current.finish(text);
      if (!translation || output !== current || sessionSignal.aborted || ctx.signal?.aborted) return;
      const data = { ...translation, ...source } satisfies DisplayEntry;
      show(ctx, data.text, data);
      output = undefined;
      ctx.ui.setStatus(ENTRY_TYPE, undefined);
      return {
        entries: [...event.entries, { type: "custom" as const, customType: ENTRY_TYPE, data }],
      };
    } catch (error) {
      if (!sessionSignal.aborted && !ctx.signal?.aborted && output === current) {
        ctx.ui.notify(`응답 번역 실패. ${failureMessage(error)} /translate retry`, "warning");
        return { entries: [...event.entries, { type: "custom" as const, customType: FAILURE_TYPE, data: { ...source, text: "" } }] };
      }
    } finally {
      clearTimeout(status);
      if (output === current) clearOutput(ctx);
    }
  });
}
