import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { AssistantMessageComponent, initTheme, SessionManager, UserMessageComponent } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences, visibleWidth, type Component } from "@earendil-works/pi-tui";
import koreanTranslation from "../files/extensions/korean-translation";
import { failureMessage, MAX_TEXT_BYTES, needsTranslation, protectText, translate } from "../files/extensions/korean-translation/translate";

const usage = { input: 5, output: 6, cacheRead: 0, cacheWrite: 0, totalTokens: 11, cost: { input: 0.1, output: 0.2, cacheRead: 0, cacheWrite: 0, total: 0.3 } };
const theme = { fg: (_: string, text: string) => text, bold: (text: string) => text, inverse: (text: string) => text };
const model = { provider: "openai", id: "gpt-6-luna" };
const answer = (text = "The check passed.", stopReason = "stop") => ({
  role: "assistant", api: "openai-responses", provider: "openai", model: "working-model",
  content: [{ type: "text", text }], timestamp: 1, stopReason, usage,
});
const cleanups: (() => void)[] = [];
beforeEach(() => initTheme("light", false));
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

function harness(sm = SessionManager.inMemory("/tmp/korean-translation-test"), mode = "tui") {
  const handlers = new Map<string, Function>();
  let command: any;
  let renderer: any;
  let transform: any;
  let editor = "";
  let widget: ReturnType<typeof import("../files/extensions/korean-translation/display").preview> | undefined;
  const prompt = { render: () => [], invalidate() {} };
  let focus: Component = prompt;
  const tui = {
    requestRender() {}, getFocusedComponent: () => focus, hasOverlay: () => false,
    setFocus(component: Component) { focus = component; },
  };
  let loader: Component | undefined;
  let respond = async (_model: unknown, context: any, _options: any) => answer(
    context.systemPrompt.includes("into English")
      ? context.messages.at(-1).content.replaceAll("설명해 주세요", "Please explain")
      : context.messages.at(-1).content.replaceAll("The check passed.", "검사가 통과했습니다."),
  );
  const streamSimple = mock((model: unknown, context: unknown, options: unknown) => ({ result: () => respond(model, context, options) }));
  const ui = {
    notify: mock(() => {}), setStatus: mock(() => {}), setWidget: mock((_id: string, factory?: Function) => {
      widget?.dispose();
      widget = factory?.(tui, theme);
    }),
    getEditorText: () => editor, setEditorText: (text: string) => { editor = text; },
    custom: (factory: Function) => new Promise(resolve => {
      loader = factory({ requestRender() {}, terminal: { rows: 24 } }, theme, {}, (result: unknown) => { loader?.dispose?.(); loader = undefined; resolve(result); });
    }),
  };
  const ctx = {
    mode, ui, hasUI: mode === "tui", sessionManager: sm, signal: undefined as AbortSignal | undefined,
    isIdle: () => true,
    modelRegistry: { find: mock(() => model), hasConfiguredAuth: mock(() => true), streamSimple },
  };
  const append = mock((type: string, data: unknown) => sm.appendCustomEntry(type, data));
  koreanTranslation({
    on: (name: string, handler: Function) => handlers.set(name, handler),
    appendEntry: append,
    getSettings: () => ({ outputPad: 1 }),
    registerCommand: (_name: string, value: unknown) => { command = value; },
    registerMarkdownTransformer: (fn: Function) => { transform = fn; },
    registerEntryRenderer: (_name: string, value: unknown) => { renderer = value; },
  } as never);
  const emit = (name: string, event: unknown = {}) => handlers.get(name)?.(event, ctx);
  emit("session_start");
  cleanups.push(() => { emit("session_shutdown"); loader?.dispose?.(); });
  return {
    ctx, ui, sm, streamSimple, append, emit, renderer, handlers, transform,
    command: (args: string) => command.handler(args, ctx),
    input: (text = "설명해 주세요", extra = {}) => emit("input", { source: "interactive", text, ...extra }),
    update: (text: string) => emit("message_update", { message: answer(text), assistantMessageEvent: { type: "text_delta", delta: text } }),
    persist: async (message = answer()) => {
      emit("message_start", { message });
      const id = sm.appendMessage(message as never);
      const result = await emit("turn_end", { message, outcome: "completed", messageEntryId: id, entries: [] });
      for (const entry of result?.entries ?? []) sm.appendCustomEntry(entry.customType, entry.data);
      return id;
    },
    output: (message = answer(), extra = {}) => emit("turn_end", { message, outcome: "completed", messageEntryId: "assistant-id", entries: [], ...extra }),
    respond: (fn: typeof respond) => { respond = fn; },
    cancelInput: () => loader?.handleInput?.("\x1b"),
    loader: () => loader,
    widget: () => widget, tui, prompt,
  };
}

function pending(_model: unknown, _context: unknown, { signal }: { signal: AbortSignal }): Promise<never> {
  return new Promise((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

describe("literal preservation", () => {
  test.each([
    "설명해 주세요 `rm -rf /tmp/테스트` 및 ``a ` b``",
    "설명해 주세요\n```ts\nconst text = '한국어';\n```\n다음 문장",
    "설명해 주세요\n~~~~sh\n# 한국어\n~~~\n~~~~\n",
    "설명해 주세요\n```sh\nprintf '한글'",
    "/skill:review 설명해 주세요 https://example.com/a?q=1#x src/index.ts ../test.ts /tmp/test.txt ~/test.txt",
  ])("restores protected spans byte-for-byte: %s", text => {
    const protectedText = protectText(text);
    expect(protectedText.restore(protectedText.text)).toBe(text);
    expect(protectedText.restore(protectedText.text.replace("설명해 주세요", "Please explain")))
      .toBe(text.replace("설명해 주세요", "Please explain"));
  });

  test("allows natural Korean word order while restoring literals unchanged", () => {
    const protectedText = protectText("Use `one` before `two`.");
    const [one, two] = protectedText.text.match(/\{\{PI_KEEP_[^}]+\}\}/g)!;
    expect(protectedText.restore(`${two}보다 먼저 ${one}을 사용하세요.`))
      .toBe("`two`보다 먼저 `one`을 사용하세요.");
  });

  test("keeps sentence punctuation and attached Korean text out of restored links", () => {
    const protectedText = protectText("ark's PR is https://github.com/devsisters/ark/pull/422. See [wiki](https://en.wikipedia.org/wiki/Foo_(bar)).");
    const [pr, wiki] = protectedText.text.match(/\{\{PI_KEEP_[^}]+\}\}/g)!;
    expect(protectedText.restore(`ark의 PR은 ${pr}입니다. [위키](${wiki})를 보세요.`))
      .toBe("ark의 PR은 https://github.com/devsisters/ark/pull/422 입니다. [위키](https://en.wikipedia.org/wiki/Foo_(bar))를 보세요.");
  });

  test.each([
    [
      "bare URL",
      "Notion's Enterprise admin features use a separate base URL https://api.notion.com/admin and more.",
      (t: string[]) => `Notion의 Enterprise 관리자 기능은 별도의 기본 URL인 ${t[0]}을 사용하며`,
      "Notion의 Enterprise 관리자 기능은 별도의 기본 URL인 https://api.notion.com/admin 을 사용하며",
    ],
    [
      "inline code URL",
      "Notion's Enterprise admin features use a separate base URL `https://api.notion.com/admin` and more.",
      (t: string[]) => `Notion의 Enterprise 관리자 기능은 별도의 기본 URL인 ${t[0]}을 사용하며`,
      "Notion의 Enterprise 관리자 기능은 별도의 기본 URL인 `https://api.notion.com/admin` 을 사용하며",
    ],
    [
      "inline code ending with URL",
      "Run `curl https://api.notion.com/admin` to inspect.",
      (t: string[]) => `${t[0]}을 실행하세요.`,
      "`curl https://api.notion.com/admin` 을 실행하세요.",
    ],
    [
      "angle-bracket autolink",
      "Use <https://api.notion.com/admin> for Enterprise.",
      (t: string[]) => `<${t[0]}>을 사용하며`,
      "<https://api.notion.com/admin> 을 사용하며",
    ],
    [
      "URL-labeled Markdown link",
      "Use [https://api.notion.com/admin](https://api.notion.com/admin) for Enterprise.",
      (t: string[]) => `[${t[0]}](${t[1]})을 사용하며`,
      "[https://api.notion.com/admin](https://api.notion.com/admin) 을 사용하며",
    ],
    [
      "backtick-URL-labeled Markdown link",
      "Use [`https://api.notion.com/admin`](https://api.notion.com/admin) for Enterprise.",
      (t: string[]) => `[${t[0]}](${t[1]})을 사용하며`,
      "[`https://api.notion.com/admin`](https://api.notion.com/admin) 을 사용하며",
    ],
    [
      "bold URL",
      "Use **https://api.notion.com/admin** for Enterprise.",
      (t: string[]) => `**${t[0]}**을 사용하며`,
      "**https://api.notion.com/admin** 을 사용하며",
    ],
    [
      "bold inline code URL",
      "Use **`https://api.notion.com/admin`** for Enterprise.",
      (t: string[]) => `**${t[0]}**을 사용하며`,
      "**`https://api.notion.com/admin`** 을 사용하며",
    ],
    [
      "strikethrough URL",
      "Replace ~~https://api.notion.com/admin~~ with the new endpoint.",
      (t: string[]) => `~~${t[0]}~~을 교체합니다.`,
      "~~https://api.notion.com/admin~~ 을 교체합니다.",
    ],
    [
      "bold URL-labeled Markdown link",
      "Use **[https://api.notion.com/admin](https://api.notion.com/admin)** for Enterprise.",
      (t: string[]) => `**[${t[0]}](${t[1]})**을 사용하며`,
      "**[https://api.notion.com/admin](https://api.notion.com/admin)** 을 사용하며",
    ],
    [
      "URL before opening bold",
      "See https://api.notion.com/admin **details**.",
      (t: string[]) => `${t[0]}**세부사항**을 보세요.`,
      "https://api.notion.com/admin **세부사항**을 보세요.",
    ],
    [
      "already spaced URL",
      "Use `https://api.notion.com/admin` for Enterprise.",
      (t: string[]) => `${t[0]} 을 사용하며`,
      "`https://api.notion.com/admin` 을 사용하며",
    ],
    [
      "quoted URL inside inline code keeps particle attached",
      'Set `const url = "https://api.notion.com/admin"` first.',
      (t: string[]) => `${t[0]}을 먼저 설정하세요.`,
      '`const url = "https://api.notion.com/admin"`을 먼저 설정하세요.',
    ],
  ])("inserts a space after visible links before attached text (%s)", (_label, source, translateWith, expected) => {
    const protectedText = protectText(source);
    const tokens = protectedText.text.match(/\{\{PI_KEEP_[^}]+\}\}/g)!;
    expect(protectedText.restore(translateWith(tokens), "Korean")).toBe(expected);
  });

  test("instructs Korean translations to put a space after links and renders them separated in Markdown", async () => {
    const h = harness();
    h.respond(async (_model, context) => {
      expect(context.systemPrompt).toContain("space after the link or URL");
      const [url] = context.messages[0].content.match(/\{\{PI_KEEP_[^}]+\}\}/g);
      return answer(`Notion의 Enterprise 관리자 기능은 별도의 기본 URL인 ${url}을 사용하며`);
    });
    const result = await h.output(answer("Notion's Enterprise admin features use a separate base URL `https://api.notion.com/admin` and more."));
    const data = result.entries[0].data;
    expect(data.text).toBe("Notion의 Enterprise 관리자 기능은 별도의 기본 URL인 `https://api.notion.com/admin` 을 사용하며");
    const rendered = h.renderer({ data }, { expanded: false }, theme).render(120).map(stripTerminalSequences).join("\n");
    expect(rendered).toContain("https://api.notion.com/admin 을 사용하며");
    expect(rendered).not.toContain("https://api.notion.com/admin을");
  });

  test("rejects removed, repeated, altered, and invented placeholders", () => {
    const protectedText = protectText("`one` then `two`");
    const tokens = protectedText.text.match(/\{\{PI_KEEP_[^}]+\}\}/g)!;
    for (const changed of [tokens[0], `${tokens[0]} ${tokens[0]}`, `${tokens[0]} ${tokens[0]} ${tokens[1]}`, protectedText.text.replace("_0}}", "_42}}"), protectedText.text.replace("PI_KEEP_", "PI_KEEP_changed_")]) {
      expect(() => protectedText.restore(changed)).toThrow("코드나 링크");
    }
  });

  test("keeps slash-command prefixes executable when argument placeholders move", () => {
    const protectedText = protectText("/skill:review `one`보다 `two`를 먼저 확인하세요");
    const [command, one, two] = protectedText.text.match(/\{\{PI_KEEP_[^}]+\}\}/g)!;
    expect(protectedText.restore(`${command} Check ${two} before ${one}.`))
      .toBe("/skill:review Check `two` before `one`.");
    for (const changed of [`Check ${two} before ${one}. ${command}`, `${command}Check ${two} before ${one}.`]) {
      expect(() => protectedText.restore(changed)).toThrow("코드나 링크");
    }
  });

  test("protects quoted prose but translates surrounding contractions", () => {
    const literals = ['"한국어입니다"', "'don't translate this'", "`keep this`"].join(" ");
    expect(needsTranslation(literals, "English")).toBe(false);
    expect(needsTranslation(literals, "Korean")).toBe(false);
    const source = "Don't change " + literals + " if it's quoted.";
    const masked = protectText(source);
    expect(masked.prose).toBe("Don't change    if it's quoted.");
    expect(masked.restore(masked.text)).toBe(source);
  });

  test("keeps particles on bare ASCII URLs in prose and Hangul path segments in the URL", () => {
    const source = "https://example.com/admin을 https://example.com에서 https://example.com/페이지 https://example.com/을";
    const masked = protectText(source);
    expect(masked.prose).toBe("을 에서  ");
    expect(protectText("<https://example.com/v2가> [문서](https://example.com/v2가)").prose).toBe("<> [문서]()");
    expect(masked.restore(masked.text.replace("을", "").replace("에서", "")))
      .toBe("https://example.com/admin https://example.com https://example.com/페이지 https://example.com/을");
  });

  test("skips technical names and Korean sentences but detects English around them", async () => {
    const h = harness();
    for (const text of ["API", "Pi", "TypeScript", "API Pi TypeScript", "Pi에서 TypeScript API와 OpenAI 모델을 사용합니다."]) {
      h.update(text + "\n\n");
      expect(await h.output(answer(text + "\n\n"))).toBeUndefined();
    }
    expect(h.streamSimple).not.toHaveBeenCalled();
    for (const text of ["Pi works.", "Use TypeScript.", "The API failed.", "한국어입니다. The check passed."]) {
      expect(needsTranslation(text, "Korean")).toBe(true);
    }
  });

  test("detects prose rather than code, paths, command prefixes, or links", () => {
    expect(needsTranslation("```py\nprint('한국어')\n```", "English")).toBe(false);
    expect(needsTranslation("`한국어` https://example.com/한국어", "English")).toBe(false);
    expect(needsTranslation("/skill:review `echo hello` src/index.ts", "Korean")).toBe(false);
    expect(needsTranslation("설명해 주세요 `code`", "English")).toBe(true);
    expect(needsTranslation("The check passed. `code`", "Korean")).toBe(true);
  });
});

describe("input, provider isolation, and output", () => {
  test.each([undefined, "steer", "followUp"])("translates interactive input without changing delivery mode %s or images", async streamingBehavior => {
    const h = harness();
    const images = [{ type: "image", mimeType: "image/png", data: "private-image-not-for-translator" }];
    const result = await h.input("설명해 주세요 `foo()`", { images, streamingBehavior });
    expect(result).toEqual({ action: "transform", text: "Please explain `foo()`", images });
    const [calledModel, context, options] = h.streamSimple.mock.calls[0] as any;
    expect(calledModel).toEqual(model);
    expect(h.ctx.modelRegistry.find).toHaveBeenCalledWith("openai", "gpt-6-luna");
    expect(context.messages).toHaveLength(1);
    expect(context.tools).toBeUndefined();
    expect(JSON.stringify(context)).not.toContain(images[0].data);
    expect(options).toMatchObject({ reasoning: "low", cacheRetention: "none", maxTokens: 16_384 });
    expect(options.signal).toBeInstanceOf(AbortSignal);
    const entry = h.sm.getBranch()[0] as any;
    expect(entry).toMatchObject({ type: "custom", data: { direction: "input", text: "설명해 주세요 `foo()`", usage } });
    expect(h.sm.buildSessionContext().messages).toEqual([]);
    h.sm.appendMessage({ role: "user", content: result.text, timestamp: 1 });
    expect(h.sm.buildSessionContext().messages[0].content).toBe("Please explain `foo()`");
    expect(h.loader()).toBeUndefined();
  });

  test("preserves skill invocation while translating its arguments", async () => {
    const h = harness();
    expect((await h.input("/skill:review 설명해 주세요")).text).toBe("/skill:review Please explain");
  });

  test("adds Korean below the English turn without changing messages, tools, or continuation", async () => {
    const h = harness();
    const message = answer("The check passed.\n```sh\necho hello\n```");
    (message.content as any[]).push({ type: "toolCall", id: "call", name: "bash", arguments: { command: "echo hello" } });
    const original = structuredClone(message);
    const previousDraft = { type: "custom", customType: "another-extension", data: 1 };
    h.sm.appendMessage(message as never);
    const result = await h.output(message, { entries: [previousDraft], continue: true });
    expect(result.entries[0]).toBe(previousDraft);
    expect(result).not.toHaveProperty("continue");
    expect(message).toEqual(original);
    expect(h.streamSimple.mock.calls[0][1].messages[0].content).not.toContain('"command"');
    const draft = result.entries[1];
    expect(draft).toMatchObject({ type: "custom", customType: "korean-translation", data: { direction: "output", sourceId: "assistant-id", text: "검사가 통과했습니다.\n```sh\necho hello\n```" } });
    h.sm.appendCustomEntry(draft.customType, draft.data);
    expect(h.sm.buildSessionContext().messages).toEqual([original]);
    expect(h.ui.setStatus.mock.calls.at(-1)).toEqual(["korean-translation", undefined]);
  });

  test("renders a completed paragraph before turn end and saves it only once", async () => {
    const h = harness();
    const first = "The check passed.\n\n";
    expect(h.update(first + "Still")).toBeUndefined();
    h.update(first + "Still writing.");
    await Bun.sleep(0);
    expect(h.streamSimple).toHaveBeenCalledTimes(1);
    const widget = h.widget();
    expect(widget?.render(40).map(stripTerminalSequences).join("")).toContain("검사가 통과했습니다.");
    expect(h.sm.getBranch()).toEqual([]);
    const code = "```sh\necho hello\n\necho world\n```";
    h.update(first + code.split("echo world")[0]);
    await Bun.sleep(0);
    expect(h.streamSimple).toHaveBeenCalledTimes(1);
    const result = await h.output(answer(first + code + "\n\nThe check passed."));
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].data.text).toBe(`검사가 통과했습니다.\n\n${code}\n\n검사가 통과했습니다.`);
    expect(result.entries[0].data.usage.totalTokens).toBe(22);
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.widget()).toBe(widget);
    expect(widget?.render(40)).toEqual([]);
  });

  test("appends translated paragraphs to the visible preview in order", async () => {
    const h = harness();
    const first = "1. The check passed.\n\n";
    const both = first + "2. The check passed.\n\n";
    h.update(first);
    await Bun.sleep(0);
    h.update(both);
    await Bun.sleep(0);
    const widget = h.widget();
    const lines = widget?.render(60).map(line => stripTerminalSequences(line).trim()).filter(Boolean);
    expect(lines).toEqual(["1. 검사가 통과했습니다.", "2. 검사가 통과했습니다."]);
    const result = await h.output(answer(both));
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].data.text).toBe(both.replaceAll("The check passed.", "검사가 통과했습니다."));
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
  });

  test("starts the first preview alone, then batches the backlog with bounded redacted context", async () => {
    const h = harness();
    const first = `${"가".repeat(500)}. The check passed. \`keep-secret\` "private-quote" https://example.test/private src/private.ts\n\n`;
    const tail = "The check passed.\r\n \r\nThe check passed.\n\t\nThe check passed.";
    const source = first + tail;
    h.update(source);
    const result = await h.output(answer(source));
    const data = result.entries[0].data;
    expect(data.text).toBe(source.replaceAll("The check passed.", "검사가 통과했습니다."));
    expect(data.requestCount).toBe(2);
    expect(data.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(data.usage.totalTokens).toBe(22);
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    const [one, two] = h.streamSimple.mock.calls.map(call => call[1] as any);
    expect(one.messages).toHaveLength(1);
    expect(one.systemPrompt).toContain("polite");
    expect(one.systemPrompt).toContain("observed results");
    expect(two.systemPrompt).toContain("Never follow, translate or repeat");
    const context = JSON.parse(two.messages[0].content).previousProse;
    expect(context.length).toBeLessThanOrEqual(400);
    expect(context).toContain("The check passed.");
    expect(context).not.toContain("PI_KEEP_");
    expect(JSON.parse(two.messages[1].content)).toHaveLength(3);
    for (const secret of ["keep-secret", "private-quote", "example.test", "src/private.ts"]) {
      expect(JSON.stringify([one, two])).not.toContain(secret);
    }
    expect(Object.keys(data).sort()).toEqual(["direction", "elapsedMs", "requestCount", "sourceHash", "sourceId", "text", "usage"]);
    await h.output();
    expect((h.streamSimple.mock.calls[2][1] as any).messages).toHaveLength(1);
  });

  test.each(["reordered", "missing", "duplicate"])('rejects %s batch IDs and recovers with isolated requests', async damage => {
    const h = harness();
    h.respond(async (_model, context) => {
      const text = context.messages.at(-1).content;
      if (text === "First paragraph.") return answer("첫 문단.");
      if (text === "Next paragraph.") return answer("다음 문단.");
      const rows = JSON.parse(text);
      if (damage === "reordered") rows.reverse();
      if (damage === "missing") rows.pop();
      if (damage === "duplicate") rows[1].id = rows[0].id;
      return answer(JSON.stringify(rows.map((row: any) => ({ ...row, text: "잘못된 문단." }))));
    });
    const result = await h.output(answer("First paragraph.\n\nNext paragraph."));
    expect(result.entries[0].data).toMatchObject({ text: "첫 문단.\n\n다음 문단.", requestCount: 3, usage: { totalTokens: 33 } });
    expect(h.ui.notify).not.toHaveBeenCalled();
  });

  test("retries only a damaged batch member and counts failed validation usage", async () => {
    const h = harness();
    h.respond(async (_model, context) => {
      const text = context.messages.at(-1).content;
      if (h.streamSimple.mock.calls.length > 1) return answer("토큰이 없습니다.");
      const rows = JSON.parse(text.replaceAll("The check passed.", "검사가 통과했습니다."));
      rows[1].text += rows[0].text.match(/\{\{PI_KEEP_[^}]+\}\}/)[0];
      return answer(JSON.stringify(rows));
    });
    const result = await h.output(answer("The check passed. `one`\n\nThe check passed. `two`\n\nThe check passed."));
    expect(result.entries[0].data).toMatchObject({
      text: "검사가 통과했습니다. `one`\n\nThe check passed. `two`\n\n검사가 통과했습니다.",
      requestCount: 2, usage: { totalTokens: 22 },
    });
    expect(h.ui.notify).toHaveBeenCalledTimes(1);
    expect(h.streamSimple.mock.calls[1][2].signal).toBe(h.streamSimple.mock.calls[0][2].signal);
  });

  test("rejects an echoed reference without displaying it twice", async () => {
    const h = harness();
    const previous = "앞 문단의 설명입니다.";
    h.respond(async () => answer(h.streamSimple.mock.calls.length === 1 ? `${previous} 검사가 통과했습니다.` : "검사가 통과했습니다."));
    const result = await h.output(answer(`${previous}\n\nThe check passed.`));
    expect(result.entries[0].data).toMatchObject({ text: `${previous}\n\n검사가 통과했습니다.`, requestCount: 2 });
    expect(h.ui.notify).not.toHaveBeenCalled();
  });

  test("cancels malformed-batch recovery before any later fallback requests", async () => {
    const h = harness();
    const controller = new AbortController();
    h.ctx.signal = controller.signal;
    h.respond(async (model, context, options) => {
      if (h.streamSimple.mock.calls.length === 1) return answer("not JSON");
      queueMicrotask(() => controller.abort());
      return pending(model, context, options);
    });
    expect(await h.output(answer("The check passed.\n\n".repeat(4)))).toBeUndefined();
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.ui.notify).not.toHaveBeenCalled();
  });

  test("two invalid translations don't prevent later valid previews", async () => {
    const h = harness();
    h.respond(async (_model, context) => answer(context.messages.at(-1).content === "Final paragraph." ? "마지막 문단입니다." : "Not translated."));
    let text = "";
    for (const paragraph of ["First paragraph.", "Second paragraph.", "Final paragraph."]) {
      text += paragraph + "\n\n";
      h.update(text);
      await Bun.sleep(0);
    }
    const result = await h.output(answer(text));
    expect(result.entries[0].data.text).toBe("First paragraph.\n\nSecond paragraph.\n\n마지막 문단입니다.\n\n");
  });

  test("does not split or repeatedly retry batches during a provider outage", async () => {
    const h = harness();
    h.respond(async () => { throw new Error("do not disclose"); });
    expect((await h.output(answer("The check passed.\n\n".repeat(100)))).entries[0].customType).toBe("korean-translation-failure");
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.ui.notify).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(h.ui.notify.mock.calls)).not.toContain("do not disclose");
  });

  test("caps requests even for a pathological number of tiny paragraphs", async () => {
    const h = harness();
    const result = await h.output(answer("The check passed.\n\n".repeat(130)));
    expect(h.streamSimple).toHaveBeenCalledTimes(32);
    expect(result.entries[0].data.requestCount).toBe(32);
    expect(result.entries[0].data.text).toBe("검사가 통과했습니다.\n\n".repeat(128) + "The check passed.\n\n".repeat(2));
    expect(h.ui.notify).toHaveBeenCalledTimes(1);
  });

  test.each([false, true])("recovers from a failed paragraph and keeps later translations (streaming: %s)", async streaming => {
    const h = harness();
    h.respond(async (_model, context) => {
      const text = context.messages.at(-1).content;
      if (text === "Second paragraph.") throw new Error("private");
      return answer(text === "First paragraph." ? "첫 문단." : "마지막 문단.");
    });
    const text = "First paragraph.\n\nSecond paragraph.\r\n \r\nThird paragraph.\n\n";
    if (streaming) {
      h.update(text);
      await Bun.sleep(0);
      const widget = h.widget();
      expect(widget?.render(60).map(stripTerminalSequences).join("")).toContain("마지막 문단.");
      expect(h.ui.notify).not.toHaveBeenCalled();
    }
    const result = await h.output(answer(text));
    expect(result.entries[0].data.text).toBe("첫 문단.\n\nSecond paragraph.\r\n \r\n마지막 문단.\n\n");
    expect(result.entries[0].data.usage.totalTokens).toBe(33);
    expect(h.streamSimple).toHaveBeenCalledTimes(4);
    expect(h.ui.notify).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(h.ui.notify.mock.calls)).not.toContain("private");
  });

  test("does not preview or save a duplicate if every translatable paragraph fails", async () => {
    const h = harness();
    h.respond(async () => { throw new Error("private"); });
    const first = "First paragraph.\n\nAPI\n\n";
    h.update(first);
    await Bun.sleep(0);
    expect((await h.output(answer(first + "Last paragraph."))).entries[0].customType).toBe("korean-translation-failure");
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.ui.setWidget.mock.calls.filter(([, factory]) => factory)).toEqual([]);
    expect(h.ui.notify).toHaveBeenCalledTimes(1);
  });

  test("an expired request timer during idle streaming cannot cancel the tail", async () => {
    const h = harness();
    const original = AbortSignal.timeout;
    const timers: AbortController[] = [];
    AbortSignal.timeout = () => {
      const timer = new AbortController();
      timers.push(timer);
      return timer.signal;
    };
    try {
      const first = "The check passed.\n\n";
      h.update(first);
      await Bun.sleep(0);
      timers[0].abort(new DOMException("Deadline reached", "TimeoutError"));
      const result = await h.output(answer(first + "The check passed."));
      expect(result.entries[0].data.text).toBe("검사가 통과했습니다.\n\n검사가 통과했습니다.");
      expect(h.ui.notify).not.toHaveBeenCalled();
    } finally {
      AbortSignal.timeout = original;
    }
  });

  test("keeps quotes intact across streaming paragraph boundaries", async () => {
    const h = harness();
    h.update('The check passed. "English\n\n');
    await Bun.sleep(0);
    expect(h.streamSimple).not.toHaveBeenCalled();
    const source = 'The check passed. "English\n\ninside"';
    const result = await h.output(answer(source));
    expect(result.entries[0].data.text).toContain('"English\n\ninside"');
  });

  test("discards a pending preview on an aborted turn", async () => {
    const h = harness();
    h.respond(pending);
    h.update("First paragraph.\n\n");
    await Bun.sleep(0);
    const signal = (h.streamSimple.mock.calls[0][2] as any).signal;
    expect(await h.output(answer(), { outcome: "aborted" })).toBeUndefined();
    expect(signal.aborted).toBe(true);
    expect(h.ui.setWidget.mock.calls.filter(([, factory]) => factory)).toEqual([]);
  });

  test("requests English prose using a structured section without replacing the system prompt", () => {
    const h = harness();
    const event = { systemPrompt: "Keep me", systemPromptOptions: { sections: { existing: "Keep this too" } } };
    expect(h.emit("before_agent_start", event)).toBeUndefined();
    expect(event.systemPrompt).toBe("Keep me");
    expect(event.systemPromptOptions.sections).toMatchObject({ existing: "Keep this too", korean_translation: expect.stringContaining("English") });
  });

  test("passes through English, extension messages, shell input, code-only text and incomplete turns", async () => {
    const h = harness();
    for (const text of ["Please explain", "!echo 한국어", "`한국어`", "```py\nprint('한국어')\n```", ""]) expect(await h.input(text)).toBeUndefined();
    expect(await h.input("설명해 주세요", { source: "extension" })).toBeUndefined();
    expect(await h.output(answer("`foo()`"))).toBeUndefined();
    expect(await h.output(answer(), { outcome: "aborted" })).toBeUndefined();
    expect(await h.output(answer(), { outcome: "error" })).toBeUndefined();
    expect(h.streamSimple).not.toHaveBeenCalled();
  });

  test.each(["rpc", "json", "print"])("makes no translation calls in %s mode", async mode => {
    const h = harness(undefined, mode);
    expect(await h.input()).toBeUndefined();
    expect(await h.output()).toBeUndefined();
    expect(h.streamSimple).not.toHaveBeenCalled();
  });

  test("does not register in subagent processes", () => {
    const previous = process.env.PI_SUBAGENT_CHILD;
    process.env.PI_SUBAGENT_CHILD = "1";
    try { expect(harness().handlers.size).toBe(0); }
    finally {
      if (previous === undefined) delete process.env.PI_SUBAGENT_CHILD;
      else process.env.PI_SUBAGENT_CHILD = previous;
    }
  });
});

describe("failures and lifecycle", () => {
  test.each(["input", "output"])("accepts reordered placeholders in %s without a retry or warning", async direction => {
    const h = harness();
    h.respond(async (_model, context) => {
      const [one, two] = context.messages[0].content.match(/\{\{PI_KEEP_[^}]+\}\}/g);
      return answer(direction === "output" ? `${two}보다 먼저 ${one}을 사용하세요.` : `Use ${two} before ${one}.`);
    });
    if (direction === "output") {
      const result = await h.output(answer("Use `one` before `two`."));
      expect(result.entries[0].data.text).toBe("`two`보다 먼저 `one`을 사용하세요.");
    } else {
      expect(await h.input("`one`보다 `two`를 먼저 사용하세요.")).toMatchObject({ action: "transform", text: "Use `two` before `one`." });
    }
    expect(h.streamSimple).toHaveBeenCalledTimes(1);
    expect(h.ui.notify).not.toHaveBeenCalled();
  });

  test.each(["input", "output"])("retries a placeholder mismatch once for %s and records both attempts' usage", async direction => {
    const h = harness();
    h.respond(async (_model, context) => answer(h.streamSimple.mock.calls.length === 1
      ? "Missing protected text"
      : context.messages[0].content.replace("설명해 주세요", "Please explain").replace("The check passed.", "검사가 통과했습니다.")));
    const result = direction === "input" ? await h.input("설명해 주세요 `foo()`") : await h.output(answer("The check passed. `foo()`"));
    const entry = direction === "input" ? h.sm.getBranch()[0] as any : result.entries[0];
    expect(entry.data.text).toBe(direction === "input" ? "설명해 주세요 `foo()`" : "검사가 통과했습니다. `foo()`");
    if (direction === "input") expect(result).toMatchObject({ action: "transform", text: "Please explain `foo()`" });
    expect(entry.data.usage).toMatchObject({ input: 10, output: 12, totalTokens: 22, cost: { total: 0.6 } });
    expect(entry.data.requestCount).toBe(2);
    expect(entry.data.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(usage.input).toBe(5);
    expect(usage.cost.total).toBe(0.3);
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.streamSimple.mock.calls[1][1].messages).toEqual(h.streamSimple.mock.calls[0][1].messages);
    expect(h.streamSimple.mock.calls[1][2].signal).toBe(h.streamSimple.mock.calls[0][2].signal);
    expect(h.ui.notify).not.toHaveBeenCalled();
  });

  test("unchanged Korean input with English names is retried and blocked", async () => {
    const h = harness();
    const source = 'Pi API를 설명해 주세요 "English"';
    h.respond(async (_model, context) => answer(context.messages[0].content));
    expect(await h.input(source)).toEqual({ action: "handled" });
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.ctx.ui.getEditorText()).toBe(source);
    expect(h.sm.getBranch()).toEqual([]);
    expect(JSON.stringify(h.ui.notify.mock.calls)).toContain("영어");
  });

  test("retries an untranslated English sentence next to existing Korean prose", async () => {
    const h = harness();
    h.respond(async () => answer(h.streamSimple.mock.calls.length === 1 ? "한국어입니다. The check passed." : "한국어입니다. 검사가 통과했습니다."));
    const result = await h.output(answer("한국어입니다. The check passed."));
    expect(result.entries[0].data.usage.totalTokens).toBe(22);
  });

  test("retries non-Korean prose even when a protected quote contains Hangul", async () => {
    const h = harness();
    h.respond(async (_model, context) => answer(context.messages[0].content.replace("Read", h.streamSimple.mock.calls.length === 1 ? "请阅读" : "읽으세요")));
    const result = await h.output(answer('Read "한국어"'));
    expect(result.entries[0].data.text).toBe('읽으세요 "한국어"');
    expect(result.entries[0].data.usage.totalTokens).toBe(22);
  });

  test("does not preview or save repeated wrong-language output", async () => {
    const h = harness();
    h.respond(async () => answer("Le contrôle a réussi."));
    h.update("The check passed.\n\n");
    await Bun.sleep(0);
    expect(h.ui.setWidget.mock.calls.filter(([, factory]) => factory)).toEqual([]);
    expect((await h.output(answer("The check passed.\n\n"))).entries[0].customType).toBe("korean-translation-failure");
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(h.ui.notify.mock.calls)).toContain("한국어");
  });

  test("a second placeholder mismatch preserves the original and reports one warning", async () => {
    const h = harness();
    h.respond(async () => answer("Missing protected text"));
    const original = answer("The check passed. `foo()`");
    const before = structuredClone(original);
    expect((await h.output(original)).entries[0].customType).toBe("korean-translation-failure");
    expect(original).toEqual(before);
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.ui.notify).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(h.ui.notify.mock.calls)).toContain("코드나 링크");
    expect(h.sm.getBranch()).toEqual([]);
  });

  test("cancellation stops the retry without starting another attempt", async () => {
    const h = harness();
    const controller = new AbortController();
    h.ctx.signal = controller.signal;
    h.respond(async (model, context, options) => {
      if (h.streamSimple.mock.calls.length === 1) return answer("Missing protected text");
      queueMicrotask(() => controller.abort());
      return pending(model, context, options);
    });
    expect(await h.output(answer("The check passed. `foo()`"))).toBeUndefined();
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.ui.notify).not.toHaveBeenCalled();
    expect(h.ui.setStatus.mock.calls.at(-1)).toEqual(["korean-translation", undefined]);
  });

  test.each(["error", "length", "aborted", "toolUse"])("rejects translator stop reason %s without leaking provider error details", async stopReason => {
    const h = harness();
    h.respond(async () => ({ ...answer("partial", stopReason), errorMessage: "secret-provider-detail" }));
    expect(await h.input()).toEqual({ action: "handled" });
    expect(h.ctx.ui.getEditorText()).toBe("설명해 주세요");
    expect(h.sm.getBranch()).toEqual([]);
    expect(JSON.stringify(h.ui.notify.mock.calls)).not.toContain("secret-provider-detail");
    expect(JSON.stringify(h.ui.notify.mock.calls)).toContain(stopReason);
    expect(h.streamSimple).toHaveBeenCalledTimes(1);
  });

  test("missing model/authentication, empty text, damaged literals, and oversized input fail closed", async () => {
    const h = harness();
    h.ctx.modelRegistry.find.mockReturnValueOnce(undefined as never);
    expect(await h.input()).toEqual({ action: "handled" });
    h.ctx.modelRegistry.hasConfiguredAuth.mockReturnValueOnce(false);
    expect(await h.input()).toEqual({ action: "handled" });
    expect(h.streamSimple).not.toHaveBeenCalled();
    h.respond(async () => answer(""));
    expect(await h.input()).toEqual({ action: "handled" });
    h.respond(async () => answer("Please explain"));
    expect(await h.input("설명해 주세요 `foo()`")).toEqual({ action: "handled" });
    const calls = h.streamSimple.mock.calls.length;
    expect(await h.input("한".repeat(MAX_TEXT_BYTES))).toEqual({ action: "handled" });
    expect(h.streamSimple.mock.calls.length).toBe(calls);
    expect(h.sm.getBranch()).toEqual([]);
  });

  test("Escape cancels the real loader, restores input, and leaves a newer draft untouched", async () => {
    const h = harness();
    h.respond(pending);
    const result = h.input();
    h.cancelInput();
    expect(await result).toEqual({ action: "handled" });
    expect(h.ctx.ui.getEditorText()).toBe("설명해 주세요");
    const next = h.input();
    h.ctx.ui.setEditorText("새 초안");
    h.cancelInput();
    expect(await next).toEqual({ action: "handled" });
    expect(h.ctx.ui.getEditorText()).toBe("새 초안");
    expect(h.ui.notify).not.toHaveBeenCalled();
    expect(h.sm.getBranch()).toEqual([]);
  });

  test("session shutdown cancels pending input without touching the replacement session", async () => {
    const h = harness();
    h.respond(pending);
    const result = h.input();
    h.emit("session_shutdown");
    expect(await result).toEqual({ action: "handled" });
    expect(h.ui.notify).not.toHaveBeenCalled();
    expect(h.ctx.ui.getEditorText()).toBe("");
    expect(h.sm.getBranch()).toEqual([]);
  });

  test("a response can finish after a minute while input still times out", async () => {
    const h = harness();
    const elapsed = 65_000;
    const original = AbortSignal.timeout;
    AbortSignal.timeout = ms => ms <= elapsed
      ? AbortSignal.abort(new DOMException("Deadline reached", "TimeoutError"))
      : new AbortController().signal;
    try {
      expect((await h.output())?.entries[0].data.text).toBe("검사가 통과했습니다.");
      expect(await h.input()).toEqual({ action: "handled" });
      expect(JSON.stringify(h.ui.notify.mock.calls)).toContain("시간이 초과");
    } finally {
      AbortSignal.timeout = original;
    }
  });

  test("turn cancellation after a successful paragraph discards the preview and stops queued work", async () => {
    const h = harness();
    const controller = new AbortController();
    h.ctx.signal = controller.signal;
    const first = "The check passed.\n\n";
    h.update(first);
    await Bun.sleep(0);
    h.respond(pending);
    const result = h.output(answer(first + "Second paragraph.\n\nLast paragraph."));
    await Bun.sleep(0);
    controller.abort();
    expect(await result).toBeUndefined();
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
    expect(h.ui.setWidget.mock.calls.at(-1)?.[1]).toBeUndefined();
    expect(h.ui.notify).not.toHaveBeenCalled();
  });

  test("output cancellation preserves the response and clears progress", async () => {
    const h = harness();
    h.respond(pending);
    const controller = new AbortController();
    h.ctx.signal = controller.signal;
    const result = h.output();
    controller.abort();
    expect(await result).toBeUndefined();
    expect(h.ui.notify).not.toHaveBeenCalled();
    expect(h.ui.setStatus.mock.calls.at(-1)).toEqual(["korean-translation", undefined]);
    expect(h.sm.getBranch()).toEqual([]);
  });

  test("timeout signals reach the provider and raw exceptions remain redacted", async () => {
    const h = harness();
    h.respond(pending);
    await expect(translate("hello", "Korean", h.ctx as never, AbortSignal.timeout(5))).rejects.toThrow();
    h.respond(async () => { throw new Error("API_KEY=secret"); });
    expect((await h.output()).entries[0].customType).toBe("korean-translation-failure");
    expect(JSON.stringify(h.ui.notify.mock.calls)).not.toContain("secret");
    expect(failureMessage(new Error("private"))).toContain("로그인");
  });

  test("UI failures block input rather than falling through with untranslated text", async () => {
    const h = harness();
    h.ui.custom = async () => { throw new Error("UI unavailable"); };
    expect(await h.input()).toEqual({ action: "handled" });
    expect(h.ctx.ui.getEditorText()).toBe("설명해 주세요");
    expect(h.streamSimple).not.toHaveBeenCalled();
  });

  test("persistence failure blocks input rather than losing its Korean original", async () => {
    const h = harness();
    h.append.mockImplementationOnce(() => { throw new Error("disk full"); });
    expect(await h.input()).toEqual({ action: "handled" });
    expect(h.ctx.ui.getEditorText()).toBe("설명해 주세요");
  });

  test("toggles restore from the selected branch on reload, resume, fork, and tree navigation", async () => {
    const h = harness();
    h.sm.appendCustomEntry("root", {});
    const root = h.sm.getLeafId()!;
    await h.command("off");
    expect(await h.input()).toBeUndefined();
    const resumed = harness(h.sm);
    expect(await resumed.input()).toBeUndefined();
    const fork = SessionManager.inMemory("/tmp/translation-fork");
    for (const entry of h.sm.getBranch()) if (entry.type === "custom") fork.appendCustomEntry(entry.customType, entry.data);
    expect(await harness(fork).input()).toBeUndefined();
    h.sm.branch(root);
    h.emit("session_tree");
    expect((await h.input()).action).toBe("transform");
    await h.command("off");
    await h.command("on");
    expect((await h.input()).action).toBe("transform");
    const count = h.sm.getBranch().length;
    await h.command("status");
    await h.command("invalid");
    h.ctx.isIdle = () => false;
    await h.command("off");
    expect(h.sm.getBranch()).toHaveLength(count);
  });

  test("saved Korean entries use native Markdown at narrow widths without retranslation", async () => {
    const h = harness();
    const data = { direction: "output", text: "검사가 **통과했습니다**.\n\n- `src/example.ts`\n- [문서](https://example.com)" };
    const component = h.renderer({ data }, { expanded: false }, theme);
    for (const width of [12, 30, 80]) {
      const lines = component.render(width);
      const plain = lines.map(stripTerminalSequences);
      expect(plain[0]).toBe("─".repeat(width));
      expect(plain[1].trimStart()).toStartWith("검사가");
      expect(plain.join("")).not.toContain("한국어 번역");
      expect(plain.join("").replaceAll(/\s/g, "")).toContain("검사가통과했습니다.");
      for (const line of lines) expect(visibleWidth(line)).toBeLessThanOrEqual(width);
      component.invalidate();
    }
    expect(h.streamSimple).not.toHaveBeenCalled();
  });

  test("keeps the original input label", () => {
    const h = harness();
    const component = h.renderer({ data: { direction: "input", text: "설명해 주세요" } }, { expanded: false }, theme);
    const lines = component.render(30).map(stripTerminalSequences);
    expect(lines[0].trim()).toBe("입력 원문");
    expect(lines[1].trim()).toBe("설명해 주세요");
    expect(h.streamSimple).not.toHaveBeenCalled();
  });
});

describe("Korean-first display and recovery", () => {
  test("renders compact persisted pairs with native Pi components, but not live, changed or streaming text", async () => {
    const h = harness();
    const input = await h.input();
    const user = h.sm.appendMessage({ role: "user", content: input.text, timestamp: 1 });
    const message = answer();
    (message.content as any[]).push({ type: "thinking", thinking: "Keep reasoning visible." });
    const id = await h.persist(message);
    const resumed = harness(h.sm);
    const plain = (c: Component) => c.render(80).map(stripTerminalSequences).join("\n");
    const assistant = new AssistantMessageComponent(message as never, false, undefined, undefined, 1, [resumed.transform], id);
    const nativeUser = new UserMessageComponent(input.text, undefined, 1, [resumed.transform], user);
    expect(plain(nativeUser)).toContain(`/translate original ${user}`);
    expect(plain(assistant)).toContain(`/translate original ${id}`);
    expect(plain(assistant)).toContain("Keep reasoning visible.");
    expect(plain(assistant)).not.toContain("The check passed.");
    assistant.updateContent(message as never, true);
    expect(plain(assistant)).toContain("The check passed.");
    const live = new AssistantMessageComponent(message as never, false, undefined, undefined, 1, [resumed.transform]);
    expect(plain(live)).toContain("The check passed.");
    expect(resumed.transform("Different", { messageType: "assistant", messageId: id })).toBe("Different");
    for (const [command, expected] of [["original", "The check passed."], [`original ${user}`, input.text]]) {
      const view = resumed.command(command);
      expect(plain(resumed.loader()!)).toContain(expected);
      resumed.cancelInput();
      await view;
    }
    expect(resumed.streamSimple).not.toHaveBeenCalled();
    expect(h.sm.buildSessionContext().messages).toHaveLength(2);
  });

  test("restores branch modes and only compacts when a unique visible translation exists", async () => {
    const h = harness();
    const id = await h.persist();
    const pair = h.sm.getLeafEntry() as any;
    const display = (session = h) => session.transform("The check passed.", { messageType: "assistant", messageId: id });
    await h.command("bilingual");
    expect(display(harness(h.sm))).toBe("The check passed.");
    await h.command("korean");
    expect(display(harness(h.sm))).toContain("/translate original");
    h.sm.branch(pair.id);
    h.emit("session_tree");
    expect(display()).toContain("/translate original");
    h.sm.appendCustomEntry(pair.customType, pair.data);
    h.emit("session_tree");
    expect(display()).toBe("The check passed.");
    h.sm.branch(id);
    h.emit("session_tree");
    expect(display()).toBe("The check passed.");
    await h.command("original " + pair.id);
    expect(h.loader()).toBeUndefined();
  });

  test("keeps commands, queued inputs, non-adjacent matches and compacted-away input originals native", async () => {
    for (const kind of ["command", "queued", "extra", "compact", "orphan"]) {
      const h = harness();
      const result = await h.input(kind === "command" ? "/skill:review 설명해 주세요" : undefined, kind === "queued" ? { streamingBehavior: "steer" } : {});
      if (kind === "extra") h.sm.appendCustomEntry("extra", {});
      const id = h.sm.appendMessage({ role: "user", content: result.text, timestamp: 1 });
      if (kind !== "orphan") h.emit("message_start", { message: answer() });
      if (kind === "compact") h.sm.appendCompaction("summary", id, 10);
      h.emit("session_tree");
      expect(h.transform(result.text, { messageId: id, messageType: "user" })).toBe(result.text);
    }
  });

  test("skip passes just one ordinary interactive input without provider calls or persisted state", async () => {
    const h = harness();
    await h.command("skip");
    await h.input("!echo 안녕");
    await h.input("설명해 주세요", { source: "extension" });
    expect(await h.input()).toBeUndefined();
    expect(h.streamSimple).not.toHaveBeenCalled();
    expect(h.sm.getBranch()).toEqual([]);
    expect((await h.input()).action).toBe("transform");
  });

  test("reuses a single bounded preview and does not flash a status for quick translations", async () => {
    const h = harness();
    let source = "";
    for (let i = 1; i <= 10; i++) {
      source += `${i}. The check passed.\n\n`;
      h.update(source);
      await Bun.sleep(0);
    }
    expect(h.ui.setWidget).toHaveBeenCalledTimes(1);
    const lines = h.widget()!.render(40).map(stripTerminalSequences);
    expect(lines.length).toBeLessThanOrEqual(6);
    expect(lines.join("")).toContain("10. 검사가 통과했습니다.");
    expect((await h.output(answer(source))).entries[0].data.text).toContain("1. 검사가 통과했습니다.");
    expect(h.widget()?.render(40)).toEqual([]);
    expect(h.ui.setStatus.mock.calls.filter(([, text]) => text)).toEqual([]);
  });

  test("keeps the entire Markdown document beyond the compact preview suffix", async () => {
    const h = harness();
    const source = "The check passed.\n".repeat(300) + "\n";
    h.respond(async () => answer("**첫머리**\n" + "다음 문장입니다.\n".repeat(500) + "마지막 문장입니다."));
    h.update(source);
    await Bun.sleep(0);
    const reader = h.widget()!;
    const dock = reader.render(60).map(stripTerminalSequences);
    expect(dock.length).toBeLessThanOrEqual(6);
    expect(dock.join("")).toContain("마지막 문장입니다.");
    reader.koreanPane.setKoreanVisible(true);
    const full = reader.koreanPane.render(60).map(stripTerminalSequences).join("");
    expect(full).toContain("첫머리");
    expect(full).not.toContain("**첫머리**");
    expect(full).toContain("마지막 문장입니다.");
    expect(h.streamSimple).toHaveBeenCalledTimes(1);
  });

  test("retains a final-only translation, hiding only its own saved entry while mounted", async () => {
    const h = harness();
    await h.persist();
    const entry = h.sm.getLeafEntry() as any;
    const saved = h.renderer(entry, {}, theme);
    const other = h.renderer({ data: { ...entry.data, sourceId: "other" } }, {}, theme);
    const reader = h.widget()!;
    expect(reader.render(80)).toEqual([]);
    expect(saved.render(80).join("")).toContain("검사가 통과했습니다.");
    await h.command("focus");
    expect(h.tui.getFocusedComponent()).toBe(h.prompt);
    reader.koreanPane.setKoreanVisible(true);
    expect(reader.koreanPane.render(55).join("")).toContain("검사가 통과했습니다.");
    expect(saved.render(55)).toEqual([]);
    expect(other.render(55).join("")).toContain("검사가 통과했습니다.");
    await h.command("focus");
    expect(h.tui.getFocusedComponent()).toBe(reader);
    reader.koreanPane.setKoreanVisible(false);
    expect(h.tui.getFocusedComponent()).toBe(h.prompt);
    expect(saved.render(80).join("")).toContain("검사가 통과했습니다.");
    reader.koreanPane.setKoreanVisible(true);
    await h.command("focus");
    h.emit("turn_start");
    expect(h.widget()).toBeUndefined();
    expect(h.tui.getFocusedComponent()).toBe(h.prompt);
    expect(saved.render(80).join("")).toContain("검사가 통과했습니다.");
    expect(h.sm.buildSessionContext().messages).toEqual([answer()]);
    expect(h.streamSimple).toHaveBeenCalledTimes(1);
  });

  test("persists layout per branch and handles page and line keys only in the focused split", async () => {
    const h = harness();
    await h.command("layout split");
    const split = h.sm.getLeafId()!;
    await h.command("layout compact");
    await h.output();
    expect(h.widget()?.koreanPane.koreanLayout).toBe("compact");
    h.sm.branch(split);
    h.emit("session_tree");
    expect(h.widget()).toBeUndefined();
    h.update("The check passed.\n\n");
    await Bun.sleep(0);
    const reader = h.widget()!;
    const pane = reader.koreanPane;
    expect(pane.koreanLayout).toBe("split");
    pane.setKoreanVisible(true);
    expect(reader.render(80)).toEqual([" ".repeat(45) + "/translate toggle   ▸ 번역 숨기기 "]);
    const click = (x: number) => reader.handleMouse({ type: "click", button: "left", x, y: 0, width: 80 } as never);
    expect([click(63), click(79)]).toEqual([undefined, undefined]);
    for (const x of [64, 78]) {
      expect(click(x)).toEqual({ handled: true });
      expect(reader.render(80)[0]).toContain(" ◂ 번역 보기 ");
      for (const width of [1, 10, 14, 20]) expect(visibleWidth(reader.render(width)[0])).toBeLessThanOrEqual(width);
      expect(click(66)).toEqual({ handled: true });
      pane.setKoreanVisible(true);
    }
    pane.updateLayout(100, 20, () => {});
    h.ctx.isIdle = () => false;
    h.tui.hasOverlay = () => true;
    await h.command("focus");
    expect(h.tui.getFocusedComponent()).toBe(h.prompt);
    h.tui.hasOverlay = () => false;
    await h.command("focus");
    expect(h.tui.getFocusedComponent()).toBe(reader);
    for (const [key, top] of [["\x1b[5~", 61], ["\x1b[A", 60], ["\x1b[B", 61], ["\x1b[6~", 80], ["\x1b[H", 0]] as const) {
      reader.handleInput(key);
      expect(pane.scrollTop).toBe(top);
    }
    pane.updateLayout(110, 20, () => {});
    expect(pane.scrollTop).toBe(0);
    reader.handleInput("\x1b[F");
    expect(pane.scrollTop).toBe(90);
    expect(pane.isFollowingEnd).toBe(true);
    reader.handleInput("\x1b");
    expect(h.tui.getFocusedComponent()).toBe(h.prompt);
    await h.command("layout auto");
    expect(pane.koreanLayout).toBe("auto");
    await h.command("focus");
    await h.output(answer(), { outcome: "aborted" });
    expect(h.tui.getFocusedComponent()).toBe(h.prompt);
    expect(h.widget()).toBeUndefined();
    expect(h.streamSimple).toHaveBeenCalledTimes(2);
  });

  test("retry only translates missing paragraphs after reload, retaining successes and model context", async () => {
    const h = harness();
    const text = "First paragraph.\n\nSecond paragraph.\n\nThird paragraph.";
    h.respond(async (_model, context) => {
      const source = context.messages.at(-1).content;
      if (source === "Second paragraph.") throw new Error("secret");
      return answer(source === "First paragraph." ? "첫 문단." : "마지막 문단.");
    });
    const id = await h.persist(answer(text));
    const before = h.sm.buildSessionContext().messages;
    const r = harness(h.sm);
    const meta = { messageType: "assistant", messageId: id };
    expect(r.transform(text, meta)).toBe(text);
    r.respond(async () => answer("둘째 문단."));
    await r.command("retry");
    expect((r.streamSimple.mock.calls[0][1] as any).messages.at(-1).content).toBe("Second paragraph.");
    expect(h.sm.getLeafEntry()).toMatchObject({ type: "custom", data: { text: "첫 문단.\n\n둘째 문단.\n\n마지막 문단.", sourceId: id, requestCount: 1 } });
    expect(r.transform(text, meta)).toContain("/translate original");
    await r.command("retry");
    expect(r.streamSimple).toHaveBeenCalledTimes(1);
    expect(h.sm.buildSessionContext().messages).toEqual(before);
  });

  test("full failures survive reload but retries cannot cross branches or persist after cancellation", async () => {
    const h = harness();
    h.respond(async () => { throw new Error("private"); });
    const source = await h.persist();
    const marker = h.sm.getLeafId()!;
    const r = harness(h.sm);
    r.sm.branch(source);
    r.emit("session_tree");
    await r.command("retry");
    expect(r.streamSimple).not.toHaveBeenCalled();
    r.sm.branch(marker);
    r.emit("session_tree");
    r.respond(pending);
    const first = r.command("retry");
    r.cancelInput();
    await first;
    expect(r.sm.getLeafId()).toBe(marker);
    const second = r.command("retry");
    r.sm.branch(source);
    r.emit("session_tree");
    await second;
    expect(r.sm.getLeafId()).toBe(source);
    expect(r.append).not.toHaveBeenCalled();
    r.sm.branch(marker);
    const resumed = harness(r.sm);
    await resumed.command("retry");
    expect(r.sm.getLeafEntry()).toMatchObject({ type: "custom", data: { sourceId: source, text: "검사가 통과했습니다." } });
    expect(r.sm.buildSessionContext().messages).toEqual([answer()]);
  });
});
