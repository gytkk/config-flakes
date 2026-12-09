import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import herdrShellBusy from "../files/extensions/herdr-shell-busy";

const SESSION_MANAGER_KEY = "__piInteractiveShellSessionManagerV1";

function fakePi() {
  const handlers = new Map<string, Function[]>();
  const listeners = new Map<string, Function[]>();
  const add = (map: Map<string, Function[]>, name: string, fn: Function) => map.set(name, [...(map.get(name) ?? []), fn]);
  return {
    on: (name: string, fn: Function) => add(handlers, name, fn),
    events: {
      on: (name: string, fn: Function) => add(listeners, name, fn),
      emit: (name: string, data: unknown) => listeners.get(name)?.forEach((fn) => fn(data)),
    },
    fire: async (name: string, event: unknown, ctx: unknown) => {
      for (const fn of handlers.get(name) ?? []) await fn(event, ctx);
    },
  };
}

function withShellSessions(sessions: Array<{ session: { exited: boolean } }>) {
  let change: (() => void) | undefined;
  (globalThis as any)[SESSION_MANAGER_KEY] = {
    list: () => sessions,
    onChange: (listener: () => void) => {
      change = listener;
      return () => { change = undefined; };
    },
  };
  return { change: () => change?.(), subscribed: () => change !== undefined };
}

test("interactive-shell sessions raise and release one paired herdr:busy", async () => {
  process.env.HERDR_ENV = "1";
  const running = { session: { exited: false } };
  const shell = withShellSessions([running]);
  const pi = fakePi();
  const busy: unknown[] = [];
  pi.events.on("herdr:busy", (data: unknown) => busy.push(data));
  try {
    herdrShellBusy(pi);
    await pi.fire("session_start", {}, { mode: "rpc" });
    expect(busy).toEqual([]);
    await pi.fire("session_start", {}, { mode: "tui" });
    shell.change();
    expect(busy).toEqual([{ active: true, label: "background shell" }]);
    running.session.exited = true;
    shell.change();
    expect(busy).toEqual([{ active: true, label: "background shell" }, { active: false }]);
    running.session.exited = false;
    shell.change();
    await pi.fire("session_shutdown", {}, { mode: "tui" });
    expect(busy.at(-1)).toEqual({ active: false });
    expect(shell.subscribed()).toBe(false);
  } finally {
    delete (globalThis as any)[SESSION_MANAGER_KEY];
    delete process.env.HERDR_ENV;
  }
});

// Applies the module's patch to the pinned upstream extension: run with HERDR_SOURCE=$(nix eval --raw .#homeConfigurations.<env>.pkgs.herdr.src).
const herdrSource = process.env.HERDR_SOURCE;
test.skipIf(!herdrSource)("patched Herdr state stays working while herdr:busy is active", async () => {
  const root = mkdtempSync(join(tmpdir(), "pi-herdr-busy-"));
  const reports: string[] = [];
  const server = createServer((socket) => socket.on("data", (data) => {
    for (const line of data.toString().split("\n").filter(Boolean)) {
      const request = JSON.parse(line);
      if (request.method === "pane.report_agent") reports.push(request.params.state);
    }
    socket.end("{}\n");
  }));
  const socketPath = join(root, "herdr.sock");
  await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  const settle = async (count: number) => {
    for (let i = 0; i < 100 && reports.length < count; i++) await Bun.sleep(10);
    await Bun.sleep(30);
  };
  try {
    const patched = join(root, "herdr-agent-state.ts");
    const patch = spawnSync("patch", ["--fuzz=0", "-o", patched,
      join(herdrSource!, "src/integration/assets/pi/herdr-agent-state.ts"),
      fileURLToPath(new URL("../files/herdr-agent-state-busy.patch", import.meta.url))], { encoding: "utf8" });
    expect(patch.stderr).toBe("");
    expect(patch.status).toBe(0);
    Object.assign(process.env, { HERDR_ENV: "1", HERDR_SOCKET_PATH: socketPath, HERDR_PANE_ID: "pane-1" });
    const { default: herdrAgentState } = await import(patched);
    const pi = fakePi();
    let idle = true;
    const ctx = { mode: "tui", isIdle: () => idle };
    herdrAgentState(pi);

    pi.events.emit("herdr:busy", { active: true, label: "restored run" });
    await pi.fire("session_start", { reason: "reload" }, ctx);
    await settle(1);
    expect(reports).toEqual(["working"]);
    pi.events.emit("herdr:busy", { active: false });
    await settle(2);
    expect(reports).toEqual(["working", "idle"]);

    idle = false;
    await pi.fire("agent_start", {}, ctx);
    pi.events.emit("herdr:busy", { active: true, label: "background shell" });
    idle = true;
    await pi.fire("agent_settled", {}, ctx);
    await settle(3);
    expect(reports).toEqual(["working", "idle", "working"]);
    pi.events.emit("herdr:busy", { active: false });
    await settle(4);
    expect(reports).toEqual(["working", "idle", "working", "idle"]);
  } finally {
    for (const name of ["HERDR_ENV", "HERDR_SOCKET_PATH", "HERDR_PANE_ID"]) delete process.env[name];
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
});
