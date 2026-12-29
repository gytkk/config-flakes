import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../files/mods/markdown-view/main.js", import.meta.url), "utf8");

async function open(read) {
  const calls = [];
  const exports = {
    "gpui-kit": { View: class {}, div() {} },
    "gpui-base": { v_flex() {}, h_flex() {}, TextView: {} },
    herdr: {
      props: () => ({ file: "/docs/guide/a.md", machine: "sepia" }),
      readTextFile: async (...args) => { calls.push(args); return read(); },
      run: (...args) => calls.push(args),
      theme: () => ({}),
    },
  };
  const mod = new vm.SourceTextModule(source);
  await mod.link(name => new vm.SyntheticModule(Object.keys(exports[name]), function () {
    for (const [key, value] of Object.entries(exports[name])) this.setExport(key, value);
  }));
  await mod.evaluate();
  const view = new mod.namespace.default();
  let task;
  const cx = { spawn(fn) { task = fn(cx); }, notify() {}, open_url: url => calls.push(["open_url", url]) };
  view.init({}, cx);
  await task;
  return { view, calls, cx };
}

test("read on the source machine and fence front matter", async () => {
  const { view, calls } = await open(() => "---\nname: x\n---\n# Title\n\n---\n");
  assert.deepEqual(calls, [["/docs/guide/a.md", { on: "sepia" }]]);
  assert.equal(view.text, "```yaml\nname: x\n```\n\n# Title\n\n---\n");
  assert.equal((await open(() => "")).view.text, "");
  assert.match((await open(() => null)).view.message, /no longer available/);
  assert.match((await open(() => { throw new Error("too large"); })).view.message, /too large/);
});

test("route web, Markdown and other document links", async () => {
  const { view, calls, cx } = await open(() => "x");
  const split = rest => ["pane.split", { direction: "right", ...rest }];
  for (const [url, expected] of [
    ["https://example.org/a.md", [["open_url", "https://example.org/a.md"]]],
    ["../b%20c.md#part", [split({ mod: "markdown-view", props: { file: "/docs/guide/../b c.md", machine: "sepia" } })]],
    ["/etc/hosts", [split({ argv: ["nvim", "--", "/etc/hosts"] })]],
    ["#part", []],
    ["javascript:alert(1)", []],
  ]) {
    calls.length = 0;
    view.openLink(url, cx);
    assert.deepEqual(calls, expected);
  }
});
