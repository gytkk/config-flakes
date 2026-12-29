import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../files/mods/pi-editor/link.js", import.meta.url), "utf8");
const manifest = JSON.parse(await readFile(new URL("../files/mods/pi-editor/mod.json", import.meta.url)));
test("resolve on the clicked Pi host, then split that pane with literal Neovim arguments", async () => {
  const calls = [];
  const path = "/project/it's a file; $name.nix";
  let resolved = { path, line: 7 };
  let terminal = { address: "sepia/t4", report: { app: "pi" } };
  const api = {
    terminals: () => [terminal],
    exec: async (...args) => {
      calls.push(args);
      return args[1][0] === "missing" ? { code: 2 } : { code: 0, stdout: JSON.stringify(resolved) };
    },
    run: (...args) => calls.push(args),
  };
  const mod = new vm.SourceTextModule(source);
  await mod.link(() => new vm.SyntheticModule(Object.keys(api), function () {
    for (const [k, v] of Object.entries(api)) this.setExport(k, v);
  }));
  await mod.evaluate();
  const click = { link: { kind: "file", raw: "src/flake.nix#L7" },
    source: { cwd: "/project", machine: "sepia", terminal: "sepia/t4", pane: "sepia/p1" } };
  for (const name of ["src/flake.nix", "./Makefile", "./.gitignore"]) {
    assert.ok(manifest.link_handlers.some(r => r.kind === "file" && new RegExp(r.pattern).test(name)));
  }
  assert.equal(await mod.namespace.handleLink(click), "handled");
  assert.deepEqual(calls, [["pi-session-editor", [click.link.raw], { cwd: "/project", on: "sepia" }],
    ["pane.split", { pane: "sepia/p1", direction: "right", argv: ["nvim", "+7", "--", path] }]]);
  click.link.raw = "missing";
  assert.equal(await mod.namespace.handleLink(click), "pass");
  click.link.kind = "url";
  assert.equal(await mod.namespace.handleLink(click), "pass");
  click.link.kind = "file";
  click.source.terminal = "sepia/t5";
  assert.equal(await mod.namespace.handleLink(click), "pass");
  assert.equal(calls.length, 3);

  for (const [machine, identity] of [["wsl", { report: { app: "claude-code" } }],
    ["sepia", { program: { key: "claude" } }], ["", { program: { key: "pi" } }]]) {
    calls.length = 0;
    terminal = { address: machine ? machine + "/t4" : "t4", ...identity };
    const pane = machine ? machine + "/p1" : "p1";
    const source = { cwd: "/project", machine, terminal: terminal.address, pane };
    assert.equal(await mod.namespace.handleLink({ source, link: { kind: "file", raw: "./doc.md:7", path: null } }), "handled");
    assert.deepEqual(calls, [["pi-session-editor", ["./doc.md:7"], { cwd: "/project", on: machine }],
      ["pane.split", { pane, direction: "right", argv: ["nvim", "+7", "--", path] }]]);
    assert.equal(await mod.namespace.handleLink({ source, link: { kind: "url", raw: "https://example.org" } }), "pass");
    terminal = { address: terminal.address, program: { key: "shell" } };
    assert.equal(await mod.namespace.handleLink({ source, link: { kind: "file", raw: "./doc.md" } }), "pass");
    assert.equal(calls.length, 2);
  }

  terminal = { address: "sepia/t4", report: { app: "pi" } };
  for (const [target, machine, view] of [
    [{ path: "/project/a b.MD", line: 1 }, "sepia", { mod: "markdown-view", props: { file: "/project/a b.MD", machine: "sepia" } }],
    [{ path: "/project/a.md", line: 1 }, "", { mod: "markdown-view", props: { file: "/project/a.md", machine: null } }],
    [{ path: "/project/a.md", line: 7 }, "sepia", { argv: ["nvim", "+7", "--", "/project/a.md"] }],
    [{ path: "/project/a.nix", line: 1 }, "sepia", { argv: ["nvim", "+1", "--", "/project/a.nix"] }],
  ]) {
    calls.length = 0;
    resolved = target;
    const source = { cwd: "/project", machine, terminal: "sepia/t4", pane: "p1" };
    assert.equal(await mod.namespace.handleLink({ source, link: { kind: "file", raw: "./x" } }), "handled");
    assert.deepEqual(calls[1], ["pane.split", { pane: "p1", direction: "right", ...view }]);
  }
});
