import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../files/mods/tui-sidebar/main.js", import.meta.url), "utf8");

test("each sidebar slot starts and renders only its own list", async () => {
  const started = [];
  let part;
  const api = {
    "gpui-kit": { View: class {}, div() {}, image() {}, svg() {} },
    "gpui-base": { h_flex() {}, v_flex() {}, ScrollHandle: { new() {} } },
    herdr: { agents() {}, checking: () => false, keys() {}, layout() {}, openOverlay() {},
      props: () => ({ part }), run() {}, spaces() {}, theme() {}, window() {} },
    "./spaces.js": { SpaceList: class { constructor() { started.push("spaces"); } } },
    "./agents.js": { AgentList: class { constructor() { started.push("agents"); } }, groupedBySpace() {} },
    "./sidebar.js": { findNode() {}, toggleSidebar() {} },
  };
  const context = vm.createContext({});
  const mod = new vm.SourceTextModule(source, { context });
  await mod.link(name => new vm.SyntheticModule(Object.keys(api[name]), function () {
    for (const [key, value] of Object.entries(api[name])) this.setExport(key, value);
  }, { context }));
  await mod.evaluate();
  const views = ["spaces", "agents"].map(slot => {
    part = slot;
    const view = new mod.namespace.default();
    view.init({}, {});
    view.spaceList = () => "spaces";
    view.agentList = () => "agents";
    return view;
  });
  assert.deepEqual(started, ["spaces", "agents"]);
  assert.deepEqual(views.map(view => view.render()), ["spaces", "agents"]);
});
