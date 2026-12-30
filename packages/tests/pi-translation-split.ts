// Run via pi-translation-split.sh in the isolated, version-matched Pi tree.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = import.meta.dir;
const transpiler = new Bun.Transpiler({ loader: "ts", target: "node" });
const interactive = "modes/interactive";
for (const [pkg, path] of [
  ["coding-agent", `${interactive}/chat-viewport`],
  ["coding-agent", `${interactive}/interactive-mode`],
]) {
  const ts = readFileSync(join(root, `packages/${pkg}/src/${path}.ts`), "utf8");
  const js = transpiler.transformSync(ts).replace(/(["']\.{1,2}\/[^"']+)\.ts(["'])/g, "$1.js$2");
  writeFileSync(join(root, `node_modules/@earendil-works/pi-${pkg}/dist/${path}.js`), js);
}
const { Container, TuiAltScreen, Text, getCapabilities, setCapabilities, stripTerminalSequences, visibleWidth } = await import("@earendil-works/pi-tui");
const { initTheme, SessionManager } = await import("@earendil-works/pi-coding-agent");
const dir = join(root, "node_modules/@earendil-works/pi-coding-agent/dist", interactive);
const { createChatViewport } = await import(join(dir, "chat-viewport.js"));
const { InteractiveMode, createInteractiveTuiReference } = await import(join(dir, "interactive-mode.js"));
const { default: translation } = await import(join(root, "korean-translation/index.ts"));
initTheme("dark", false);

let input!: (key: string) => void;
const terminal = {
  columns: 121, rows: 24,
  start(send: typeof input) { input = send; },
  stop() {}, write() {}, hideCursor() {}, showCursor() {},
};
const tui = new TuiAltScreen(terminal);
const editor = { focused: false, render: (width: number) => [`editor:${width}`, "", ""], invalidate() {} };
const host = Object.assign(Object.create(InteractiveMode.prototype), {
  ui: createInteractiveTuiReference(() => tui), editor, extensionWidgetsAbove: new Map(), extensionWidgetsBelow: new Map(),
  widgetContainerAbove: new Container(), widgetContainerBelow: new Container(),
});
const english = new Text("", 0, 0);
const document = new Container();
document.addChild(english);
const viewport = createChatViewport({
  document, editor, footer: new Text("footer", 0, 0), pendingMessages: new Container(), status: new Container(),
  widgetsAbove: host.widgetContainerAbove, widgetsBelow: host.widgetContainerBelow,
  koreanPane: () => host.getKoreanPane(),
});
tui.setLayoutRoot(viewport.root);
tui.setFocus(editor);
const handlers = new Map<string, Function>();
const sm = SessionManager.inMemory(root);
let command!: Function;
let renderer!: Function;
let requests = 0;
translation({
  on: (event: string, fn: Function) => handlers.set(event, fn),
  registerCommand: (_name: string, spec: { handler: Function }) => { command = spec.handler; },
  registerEntryRenderer: (_name: string, fn: Function) => { renderer = fn; },
  registerMarkdownTransformer() {}, getSettings: () => ({}),
  appendEntry: (type: string, data: unknown) => sm.appendCustomEntry(type, data),
});
const message = (text: string) => ({role: "assistant", content: [{ type: "text", text }], stopReason: "stop", timestamp: 1});
const ctx = {
  mode: "tui", isIdle: () => true, sessionManager: sm,
  ui: { setWidget: host.setExtensionWidget.bind(host), setStatus() {}, notify() {} },
  modelRegistry: {
    find: () => ({}), hasConfiguredAuth: () => true,
    streamSimple: (_: unknown, { messages }: { messages: { content: string }[] }) => {
      requests++;
      const text = messages.at(-1)!.content.replaceAll("English", "번역");
      return { result: async () => ({ ...message(text), usage: { cost: {} } }) };
    },
  },
};
const emit = (name: string, event = {}) => handlers.get(name)?.(event, ctx);
function assertSplit(screen: string, n: number) {
  const column = (label: string) => screen.split("\n").find(line => line.includes(label))?.indexOf(label) ?? -1;
  assert.ok(column(`English ${n}`) >= 0 && column(`English ${n}`) < 60, "English tail missing from left pane");
  assert.ok(column(`번역 ${n}`) >= 60, "Korean tail missing from right pane");
}
function frame() {
  tui.renderNow();
  const lines = tui.previousScreen.map(stripTerminalSequences);
  assert.ok(lines.every((line: string) => visibleWidth(line) <= terminal.columns));
  const screen = lines.join("\n");
  assert.ok(screen.includes(`editor:${terminal.columns}`), "editor lost its full width");
  return screen;
}
function clickButton(label: string, x?: number) {
  const lines = frame().split("\n");
  const row = lines.findIndex(line => line.includes(label));
  assert.ok(row >= 0, `missing ${label}`);
  x ??= visibleWidth(lines[row].slice(0, lines[row].indexOf(label))) + 1;
  input(`\x1b[<0;${x};${row + 1}M`);
  input(`\x1b[<0;${x};${row + 1}m`);
  return frame();
}
const stream = async (text: string) => {
  english.setText(text);
  await emit("message_update", { message: message(text), assistantMessageEvent: { type: "text_delta", delta: text } });
  await Bun.sleep(0);
  return frame();
};
tui.start();
try {
  await emit("session_start");
  await emit("turn_start");
  const first = Array.from({ length: 100 }, (_, i) => `English ${i + 1}`).join("\n") + "\n\n";
  assertSplit(await stream(first), 100);
  await command("focus", ctx);
  input("\x1b[5~");
  const scrolled = frame();
  assert.match(scrolled, /English 100/);
  assert.doesNotMatch(scrolled, /번역 100/);
  const more = first + "English 101\n\n";
  assert.match(clickButton("번역 숨기기", 40), /번역 숨기기/);
  assert.match(clickButton("번역 숨기기"), /번역 보기/);
  assert.equal(tui.getFocusedComponent(), editor);
  const hidden = await stream(more);
  assert.match(hidden, /English 101/);
  assert.doesNotMatch(hidden, /번역 [0-9]/);
  const updated = clickButton("번역 보기");
  await command("focus", ctx);
  assert.match(updated, /English 101/);
  assert.doesNotMatch(updated, /번역 101/);
  input("\x1b[H");
  assert.match(frame(), /번역 1\s/);
  assert.equal(host.getKoreanPane().scrollBy(-1), -1, "selection must detect the top boundary");
  input("\x1b[<64;100;5M");
  assert.match(frame(), /English 101/, "wheel at the top of Korean moved English");
  input("\x1b[F");
  assert.match(frame(), /번역 101/);
  input("\x1b");
  assert.equal(tui.getFocusedComponent(), editor);
  await command("focus", ctx);
  assert.match(frame(), /Esc 입력창/);
  terminal.columns = 80;
  assert.match(frame(), /English 101[\s\S]*번역 101/);
  assert.equal(tui.getFocusedComponent(), editor);
  terminal.columns = 121;
  assertSplit(frame(), 101);
  const last = more + "English 102";
  english.setText(last);
  const answer = message(last);
  const id = sm.appendMessage(answer);
  const { entries } = await emit("turn_end", { message: answer, messageEntryId: id, outcome: "completed", entries: [] });
  assert.equal(entries.length, 1);
  sm.appendCustomEntry(entries[0].customType, entries[0].data);
  document.addChild(renderer(sm.getLeafEntry(), {}, { fg: (_: string, text: string) => text }));
  const completed = frame();
  assertSplit(completed, 102);
  assert.equal(completed.match(/번역 102/g)?.length, 1);
  await command("toggle", ctx);
  const collapsed = frame();
  assert.match(collapsed, /English 102/);
  assert.doesNotMatch(collapsed, /번역 102/);
  assertSplit(clickButton("번역 보기"), 102);
  await command("focus", ctx);
  viewport.detachKoreanPane();
  assert.equal(tui.getFocusedComponent(), editor);
  assert.equal(viewport.root.children[1].children.length, 0);
  assertSplit(frame(), 102);
  await command("layout compact", ctx);
  assert.match(frame(), /번역 102/);
  terminal.columns = 108;
  await command("layout auto", ctx);
  assert.ok(!frame().includes("English 102"), "long saved translation should occupy compact view");
  await command("layout split", ctx);
  assert.match(frame(), /English 102/);
  assert.equal(requests, 3);
  await emit("turn_start");
  document.removeChild(english);
  document.addChild(english); // Next turn follows the previous saved translation.
  setCapabilities({ ...getCapabilities(), images: "kitty" });
  const image = { type: "image", mimeType: "image/png", data: "AA==" };
  await stream(first);
  assert.ok(host.getKoreanPane());
  await command("focus", ctx);
  await emit("tool_execution_end", { result: { content: [image] } });
  assert.match(frame(), /English 100[\s\S]*번역 100/);
  assert.equal(host.getKoreanPane(), undefined);
  assert.equal(tui.getFocusedComponent(), editor);
  await emit("turn_start");
  sm.appendMessage({ role: "user", content: [image], timestamp: 2 });
  const fallback = await stream(first);
  assert.equal(host.getKoreanPane(), undefined);
  assert.match(fallback, /English 100[\s\S]*번역 100/);
  console.log("PASS: independent scrolling, live updates, resize, final translation and full-width editor");
} finally {
  await emit("session_shutdown");
  tui.stop({ preserveScreen: true });
}
