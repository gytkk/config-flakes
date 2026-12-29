import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { failureMessage, hasEnglishProse, MAX_TEXT_BYTES, preceding, protectText, replaceLiterals, SIZE_ERROR, translateDocuments, TranslationError, type Translation } from "./translate";

// Only cut at a finished blank line outside literal spans. An unfinished line may still become a fence.
function* paragraphs(text: string, streaming: boolean) {
  const masked = replaceLiterals(text, span => "x".repeat(span.length - Number(span.endsWith("\n"))) + (span.endsWith("\n") ? "\n" : ""), streaming);
  let start = 0;
  for (const match of masked.matchAll(/^(?:[\t \r]*\n)+/gm)) {
    const end = match.index + match[0].length;
    yield text.slice(start, end);
    start = end;
  }
  if (!streaming && start < text.length) yield text.slice(start);
}

// Only partial results need a recovery index. Reuse exact slices, never split model-generated Markdown.
type SavedPart = [sourceOffset: number, length: number, displayStart: number, displayEnd: number];
export type Output = Translation & { recovered?: SavedPart[] };

export function outputTranslation(ctx: ExtensionContext, lifetime: AbortSignal, timeout: number, preview: (text: string) => void, prior?: Pick<Output, "text" | "recovered">) {
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, lifetime, ...(ctx.signal ? [ctx.signal] : [])]);
  const saved = new Map(prior?.recovered?.map(part => [part[0], part]));
  const recovered: SavedPart[] = [];
  const result: Output = { text: "", requestCount: 0, elapsedMs: 0 };
  let remaining = timeout;
  let translated = false;
  let warning: string | undefined;
  let failures = 0;
  let previous = "";
  let prefix = "";
  let work = Promise.resolve();
  type Paragraph = { offset: number; cached?: string; body: string; separator: string; streaming: boolean; translate: boolean; doc: ReturnType<typeof protectText> };
  const pending: Paragraph[] = [];

  // Charge only active batches (including recovery), not time waiting for more assistant text.
  async function processBatch(batch: Paragraph[]) {
    const docs = batch.map(part => part.doc);
    let parts: (string | Error)[] = [];
    if (batch[0].translate && failures < 2) {
      const started = performance.now();
      try {
        if (remaining <= 0) throw new DOMException("Deadline reached", "TimeoutError");
        const deadline = AbortSignal.timeout(Math.ceil(remaining));
        parts = await translateDocuments(docs, "Korean", ctx, AbortSignal.any([signal, deadline]), result, previous);
      } catch (error) {
        signal.throwIfAborted();
        warning ??= failureMessage(error);
      } finally {
        remaining -= performance.now() - started;
      }
      // A completed request with invalid translations is not a provider outage.
      failures = parts.length ? 0 : failures + 1;
    }
    signal.throwIfAborted();
    for (const [i, part] of batch.entries()) {
      const text = part.cached ?? parts[i];
      if (typeof text === "string") {
        if (!part.cached) translated = true;
        recovered.push([part.offset, part.body.length, result.text.length, result.text.length + text.length]);
      }
      else if (text instanceof Error) warning ??= failureMessage(text);
      result.text += (typeof text === "string" ? text : part.body) + part.separator;
      previous = preceding(previous, docs[i]);
    }
    if (batch[0].streaming && translated && batch[0].body.trim()) preview(result.text);
  }

  async function drain() {
    while (pending.length) {
      signal.throwIfAborted();
      const first = pending.shift()!;
      const batch = [first];
      // Send the first preview immediately. Then coalesce only already queued, adjacent short prose.
      if (first.translate && (!first.streaming || result.requestCount > 0)) {
        let bytes = Buffer.byteLength(first.body);
        while (batch.length < 4 && pending[0]?.translate && (bytes += Buffer.byteLength(pending[0].body)) <= 2048) {
          batch.push(pending.shift()!);
        }
      }
      await processBatch(batch);
    }
  }
  function enqueue(tail: string, streaming: boolean) {
    for (const chunk of paragraphs(tail, streaming)) {
      const offset = prefix.length;
      prefix += chunk;
      const separator = chunk.match(/(?:\r?\n[\t ]*)*\r?\n$/)?.[0] ?? "";
      const body = chunk.slice(0, chunk.length - separator.length);
      const doc = protectText(body);
      const slice = saved.get(offset);
      const cached = slice && prior?.text.slice(slice[2], slice[3]);
      if (slice && (slice[1] !== body.length || !cached)) throw new TranslationError("이전 번역의 문단을 확인할 수 없습니다.");
      saved.delete(offset);
      pending.push({ offset, cached, body, separator, streaming, doc, translate: !cached && hasEnglishProse(doc.prose) });
    }
    if (!streaming && saved.size) throw new TranslationError("이전 번역의 문단을 확인할 수 없습니다.");
    if (!pending.length) return;
    work = work.then(drain);
    // Observe speculative cancellation immediately; finish still propagates it.
    void work.catch(() => {});
  }
  return {
    cancel: () => controller.abort(),
    matches: (text: string) => text.startsWith(prefix),
    update(text: string) {
      if (!text.startsWith(prefix) || Buffer.byteLength(text) > MAX_TEXT_BYTES) return;
      enqueue(text.slice(prefix.length), true);
    },
    async finish(text: string) {
      if (Buffer.byteLength(text) > MAX_TEXT_BYTES) throw new TranslationError(SIZE_ERROR);
      enqueue(text.slice(prefix.length), false);
      await work;
      signal.throwIfAborted();
      if (!translated) {
        if (warning) throw new TranslationError(warning);
        return;
      }
      if (warning) {
        result.recovered = recovered;
        ctx.ui.notify(`일부 문단은 원문입니다. ${warning} /translate retry`, "warning");
      }
      return result;
    },
  };
}
