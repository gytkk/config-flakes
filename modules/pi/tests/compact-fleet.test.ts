import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("the real Pi loader decorates the Fleet instance constructed by the pinned package", () => {
  const installed = process.env.PI_SUBAGENTS_PACKAGE_DIR ?? join(homedir(), ".pi/agent/packages/pi-subagents");
  const root = mkdtempSync(join(tmpdir(), "pi-compact-fleet-"));
  try {
    const agent = join(root, "agent");
    const pkg = join(agent, "packages/pi-subagents");
    mkdirSync(join(agent, "extensions"), { recursive: true });
    symlinkSync(fileURLToPath(new URL("../files/extensions/compact-fleet", import.meta.url)), join(agent, "extensions/compact-fleet"));
    for (const name of ["package.json", "index.js", "src", "agents"]) cpSync(join(installed, name), join(pkg, name), { recursive: true });
    execFileSync("chmod", ["-R", "u+w", pkg]); // Copies inherit read-only Nix store modes.
    symlinkSync(join(installed, "node_modules"), join(pkg, "node_modules"));
    // Observe construction in a disposable copy, without substituting a mock renderer.
    const chunk = join(pkg, "src/tui/fleet-status.js");
    writeFileSync(chunk, readFileSync(chunk, "utf8").replace("this.state = state;", "this.state = state; globalThis.fleet = this;"));
    const script = `
      import assert from 'node:assert/strict';
      const { discoverAndLoadExtensions } = await import(process.argv[1]);
      const { visibleWidth } = await import(process.argv[2]);
      const theme = { fg: (_, s) => s, bold: s => s };
      const agent = process.env.PI_CODING_AGENT_DIR;
      for (const placement of ['aboveEditor', 'belowEditor']) {
        const loaded = await discoverAndLoadExtensions([], process.cwd(), agent);
        assert.deepEqual(loaded.errors, []);
        assert.equal(loaded.extensions.filter(e => e.tools.has('subagent')).length, 1);
        const fleet = globalThis.fleet;
        assert.ok(fleet);
        fleet.placement = placement;
        let now = 100000;
        Date.now = () => now;
        const state = fleet.state;
        const children = new Map();
        for (let i = 0; i < 5; i++) children.set(i, { index: i, agent: 'proposer', startedAt: now - 5000,
          sessionName: 'proposer: 한글 task ' + i, currentTool: 'read', currentPath: '/private/foo.ts', currentToolArgs: 'SECRET' });
        state.foregroundControls.set('run', { runId: 'run', activeChildren: children });
        const focusedComponent = { render(){}, invalidate(){}, handleInput(){}, getText(){}, setText(){} };
        let widget, key, inspected;
        fleet.openInspector = id => { inspected = id; };
        fleet.setContext({ hasUI: true, ui: {
          setWidget(name, factory, options) {
            assert.equal(name, 'subagent-fleet-status');
            if (factory) assert.equal(options.placement, placement);
            widget = factory?.({ focusedComponent, requestRender(){} }, theme);
          },
          getEditorText: () => '', onTerminalInput(fn) { key = fn; return () => {}; }
        }});
        function draw(width = 80) {
          fleet.refresh();
          const lines = widget?.render(width) ?? [];
          assert.ok(lines.every(line => visibleWidth(line) <= width), JSON.stringify(lines));
          return lines.join('\\n');
        }
        const first = draw();
        assert.match(first, /5 running/);
        assert.match(first, /proposer #1.*한글 task 0.*read foo.ts.*5s/);
        assert.match(first, /\\+ 1 more/);
        assert.doesNotMatch(first, /SECRET|private|#5/);
        for (const width of [1, 12, 38, 55, 120]) draw(width);
        children.get(4).currentActivityState = 'needs_attention';
        assert.match(draw(), /#5.*needs attention/);
        assert.equal(key('\\x1b[B').consume, true);
        assert.match(draw(), /enter inspect/);
        key('j'); key('\\r');
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(inspected, 'foreground-active:run:0');
        key('\\x1b');
        state.widgetsSuspended = true;
        assert.equal(draw(), '');
        state.widgetsSuspended = false;
        children.delete(0);
        state.foregroundRuns = new Map([['run', { children: [{ index: 0, status: 'completed' }] }]]);
        assert.match(draw(), /1 done/);
        children.clear();
        assert.match(draw(), /1 agent completed/);
        now += 3100;
        assert.equal(draw(), '');
        const step = { index: 0, agent: 'worker', status: 'pending', sessionName: 'task\\x1b[31m\\nnext' };
        state.asyncJobs.set('job', { asyncId: 'job', status: 'queued', steps: [step], startedAt: now });
        assert.match(draw(), /1 queued/);
        assert.doesNotMatch(draw(), /\\x1b/);
        // Completion delivery can precede the terminal step update.
        state.asyncJobs.get('job').status = 'failed';
        assert.match(draw(), /1 failed/);
        now += 10000;
        assert.match(draw(), /dismiss failures/);
        key('\\x1b[D');
        assert.equal(draw(), '');
        const steps = [0, 1].map(index => ({ index, agent: 'proposer', status: 'running', workflowKey: 'task-' + index, runId: 'child-' + index }));
        state.asyncJobs.set('group', { asyncId: 'group', mode: 'workflow', status: 'running', steps, startedAt: now });
        assert.match(draw(), /2 running/);
        state.asyncJobs.set('child-0', { asyncId: 'child-0', parentWorkflowRunId: 'group', status: 'running', startedAt: now,
          steps: [{ agent: 'proposer', status: 'running', currentTool: 'contact_supervisor' }] });
        assert.match(draw(), /1 needs attention · 1 running/);
        steps[0].status = 'completed';
        state.asyncJobs.get('child-0').status = 'complete';
        assert.match(draw(), /1 running · 1 done/);
        state.asyncJobs.clear();
        now += 3100;
        assert.equal(draw(), ''); // disappearance is not success
        for (let i = 0; i < 4; i++) state.asyncJobs.set('f'+i, { asyncId: 'f'+i, status: 'running', agents: ['worker'], startedAt: now });
        assert.match(draw(), /4 running/);
        Array.from(state.asyncJobs.values()).forEach((job, i) => job.status = i % 2 ? 'partial' : 'rejected');
        assert.match(draw(), /4 failed/);
        children.set(6, { index: 6, agent: 'reviewer', startedAt: now, currentTool: 'contact_supervisor' });
        assert.match(draw(), /reviewer.*needs attention/);
        fleet.dispose();
        delete globalThis.fleet;
      }
      process.exit(0);
    `;
    const result = spawnSync("node", ["--input-type=module", "-e", script, import.meta.resolve("@earendil-works/pi-coding-agent"), import.meta.resolve("@earendil-works/pi-tui")], {
      cwd: root, encoding: "utf8", timeout: 30000,
      env: { ...process.env, HOME: root, PI_CODING_AGENT_DIR: agent, PI_SUBAGENT_CHILD: "0", PI_SUBAGENTS_HERDR_BRIDGE: "0", JITI_FS_CACHE: "0" },
    });
    if (result.error) throw result.error;
    expect(result.stderr + result.stdout).toBe("");
    expect(result.status).toBe(0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 35000);

test("a placed child answers an unsaved trust prompt with no and defers to saved decisions", () => {
  const installed = process.env.PI_SUBAGENTS_PACKAGE_DIR ?? join(homedir(), ".pi/agent/packages/pi-subagents");
  const root = mkdtempSync(join(tmpdir(), "pi-placed-trust-"));
  try {
    const agent = join(root, "agent");
    mkdirSync(join(agent, "extensions"), { recursive: true });
    mkdirSync(join(agent, "packages"));
    symlinkSync(fileURLToPath(new URL("../files/extensions/compact-fleet", import.meta.url)), join(agent, "extensions/compact-fleet"));
    symlinkSync(installed, join(agent, "packages/pi-subagents"));
    for (const name of ["new", "trusted/child", "declined"]) mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(agent, "trust.json"), JSON.stringify({ [join(root, "trusted")]: true, [join(root, "declined")]: false }));
    const script = `
      const { discoverAndLoadExtensions } = await import(process.argv[1]);
      const { extensions, errors } = await discoverAndLoadExtensions([], process.cwd(), process.env.PI_CODING_AGENT_DIR);
      const handlers = extensions.flatMap(e => e.handlers.get("project_trust") ?? []);
      const answers = [];
      for (const name of ["new", "trusted/child", "declined"])
        for (const handler of handlers) answers.push(await handler({ type: "project_trust", cwd: process.cwd() + "/" + name }, {}));
      console.log(JSON.stringify({ errors, answers }));
      process.exit(0);
    `;
    const load = (bridge: string) => {
      const result = spawnSync("node", ["--input-type=module", "-e", script, import.meta.resolve("@earendil-works/pi-coding-agent")], {
        cwd: root, encoding: "utf8", timeout: 30000,
        env: {
          ...process.env, HOME: root, PI_CODING_AGENT_DIR: agent, PI_SUBAGENT_CHILD: "0", JITI_FS_CACHE: "0",
          PI_SUBAGENTS_HERDR_BRIDGE: bridge, PI_SUBAGENTS_HERDR_RUN_ID: "trust-test", PI_SUBAGENTS_HERDR_RUNTIME_DIR: root,
        },
      });
      if (result.error) throw result.error;
      expect(result.stderr).toBe("");
      return JSON.parse(result.stdout);
    };
    expect(load("1")).toEqual({ errors: [], answers: [{ trusted: "no" }, { trusted: "undecided" }, { trusted: "undecided" }] });
    expect(load("0")).toEqual({ errors: [], answers: [] });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 35000);
