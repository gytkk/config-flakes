import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../files/mods/workspace-workers/agents.js", import.meta.url), "utf8");

test("only a Pi question animates, in the list, rail and helper row", async () => {
  const report = { app: "pi", kind: "question" };
  const agent = { address: "t1", space_name: "Work", status: "blocked" };
  const terminal = { ...agent, report, state: "live" };
  let loops = [];
  function element() {
    let color;
    const el = new Proxy({}, { get: (_, key) => (...args) => {
      if (key === "when" && args[0]) args[1](el);
      if (key === "loop") loops.push([color, ...args]);
      if (key === "bg") color = args[0];
      return el;
    } });
    return el;
  }
  const api = {
    "gpui-kit": { div: element, image: element, svg: element }, "gpui-base": { h_flex: element },
    "./sidebar.js": { findNode() {} },
    herdr: { agents: () => [agent], terminals: () => [terminal], panes: () => [], spaces: () => [],
      focused() {}, layout() {}, hc() {}, run() {}, shared() {}, setAgentOrder() {}, window() {}, layoutOptions: () => ({}) },
  };
  const context = vm.createContext({ localStorage: { getItem: () => null } });
  const mod = new vm.SourceTextModule(source, { context });
  await mod.link(name => new vm.SyntheticModule(Object.keys(api[name]), function () {
    for (const [key, value] of Object.entries(api[name])) this.setExport(key, value);
  }, { context }));
  await mod.evaluate();
  const view = new mod.namespace.AgentList({}, false);
  for (const draw of [() => view.rows({}, false), () => view.rows({}, true),
    () => view.subRow({}, "parent", { terminal, status: agent.status, lines: [] }, null, new Map(), false)]) {
    for (const [app, kind, status, blink] of [["pi", "question", "blocked", true], ["pi", "auth", "blocked", false],
      ["claude-code", "question", "blocked", false], ["pi", "question", "working", false]]) {
      Object.assign(report, { app, kind });
      agent.status = status;
      loops = [];
      draw();
      assert.equal(loops.length, Number(blink));
      if (blink) assert.deepEqual(loops[0].slice(0, 2), ["#f28c28", "opacity"]);
    }
  }
});
