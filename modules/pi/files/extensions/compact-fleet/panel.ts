import type { Theme } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

// Only the display fields used from pi-subagents 0.84.0. Never read prompts,
// tool arguments, output, or assistant messages to infer activity.
type Activity = {
  index?: number; status?: string; sessionName?: string; label?: string;
  agent?: string; startedAt?: number; runId?: string; workflowKey?: string; parentWorkflowRunId?: string;
  currentTool?: string; currentPath?: string; activityState?: string; currentActivityState?: string;
};
type Entry = { key: string; agent: string; state: string; startedAt: number; workflowWrapper?: boolean; external?: boolean; surface?: string };
type Fleet = {
  entries: Entry[];
  state: {
    currentSessionId?: string; widgetsSuspended?: boolean; fleetInspectorOpen?: boolean;
    foregroundControls: Map<string, Activity & { activeChildren?: Map<number, Activity> }>;
    foregroundRuns?: Map<string, { children: Activity[] }>;
    asyncJobs: Map<string, Activity & { steps?: Activity[] }>;
  };
  active: boolean; inspectorOpen: boolean;
  ctx?: { ui: { getEditorText(): string } };
  editorHasFocus(): boolean;
  handleKey(data: string): { consume: boolean } | undefined;
  hasInlineSurface(): boolean;
  lastRenderKey: string;
  render(width: number, theme: Theme): string[];
};
const markers = {
  running: ["accent", "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"], queued: ["muted", "○"], attention: ["warning", "!"],
  done: ["success", "✓"], failed: ["error", "✗"], cancelled: ["dim", "–"], paused: ["warning", "Ⅱ"],
} as const;
type Status = keyof typeof markers;
type Row = { entry: Entry; number: number; status: Status; title: string; tool: string; ended?: number; missing?: number };
const retention = 3000;
const clean = (s = "") => s.slice(0, 256).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim();

// A workflow can expose a step before (or instead of) a separate child job.
// Use the child job when available so the wrapper never counts it twice.
function* visibleEntries(fleet: Fleet): Generator<Entry> {
  for (const entry of fleet.entries) {
    if (entry.external || entry.surface) continue;
    if (!entry.workflowWrapper) {
      yield entry;
      continue;
    }
    const id = entry.key.slice("async:".length);
    const children = new Set<string>();
    for (const [runId, candidate] of [...fleet.state.asyncJobs, ...fleet.state.foregroundControls]) {
      if (candidate.parentWorkflowRunId !== id) continue;
      children.add(runId);
      if (candidate.workflowKey) children.add(candidate.workflowKey);
    }
    for (const [i, step] of (fleet.state.asyncJobs.get(id)?.steps ?? []).entries()) {
      if (!step.agent || !step.status || !["running", "pending", "queued"].includes(step.status)) continue;
      if (children.has(step.runId ?? "") || children.has(step.workflowKey ?? "")) continue;
      yield { key: `${entry.key}:${step.index ?? i}`, agent: step.agent, state: step.status, startedAt: step.startedAt ?? entry.startedAt };
    }
  }
}

// Keep the original slot when a workflow step acquires its own native job.
function slot(fleet: Fleet, entry: Entry) {
  const [source, id, index] = entry.key.split(":");
  const job = source === "foreground-active" ? fleet.state.foregroundControls.get(id) : fleet.state.asyncJobs.get(id);
  if (!job?.parentWorkflowRunId || (index !== undefined && index !== "0")) return entry.key;
  const steps = fleet.state.asyncJobs.get(job.parentWorkflowRunId)?.steps;
  const i = steps?.findIndex(step => step.runId === id || (job.workflowKey && job.workflowKey === step.workflowKey));
  if (!steps || i === undefined || i < 0) return entry.key;
  return `async:${job.parentWorkflowRunId}:${steps[i].index ?? i}`;
}

function activity(fleet: Fleet, key: string): Activity | undefined {
  const [source, id, index] = key.split(":");
  if (source === "foreground-active") {
    const control = fleet.state.foregroundControls.get(id);
    const child = control?.activeChildren?.get(Number(index));
    if (child) return child;
    if (control && !control.activeChildren) return control;
    return fleet.state.foregroundRuns?.get(id)?.children.find(c => c.index === Number(index));
  }
  const job = fleet.state.asyncJobs.get(id);
  if (!job?.steps?.length || index === undefined) return job;
  const step = job.steps.find((s, i) => (s.index ?? i) === Number(index));
  // handleComplete updates the job before the step's final status reaches Fleet.
  if (job.steps.length === 1 && job.status && !["running", "queued", "pending"].includes(job.status) &&
      (!step?.status || ["running", "queued", "pending"].includes(step.status))) return job;
  return step;
}

function preview(data?: Activity) {
  const name = data?.currentTool;
  if (!name || !/^[\w.-]{1,40}$/.test(name)) return "";
  const file = data?.currentPath?.split(/[\\/]/).pop();
  return /^(read|edit|write)$/.test(name) && file && /^[\p{L}\p{N}_.-]+$/u.test(file)
    ? `${name} ${file}` : name;
}

class Panel {
  rows = new Map<string, Row>();
  session?: string;
  entries?: Entry[];
  visible: Row[] = [];

  update(fleet: Fleet, now: number) {
    // Fleet replaces its roster on refresh, then consults hasInlineSurface again during paint.
    if (this.entries === fleet.entries && this.session === fleet.state.currentSessionId) return;
    this.entries = fleet.entries;
    if (this.session !== fleet.state.currentSessionId) {
      this.rows.clear();
      this.session = fleet.state.currentSessionId;
    }
    const live = new Set<string>();
    for (const entry of visibleEntries(fleet)) {
      const key = slot(fleet, entry);
      live.add(key);
      const previous = this.rows.get(key);
      const data = activity(fleet, entry.key);
      const attention = data?.currentTool === "contact_supervisor" || (data?.currentActivityState ?? data?.activityState) === "needs_attention";
      const title = clean(data?.sessionName || data?.label).replace(`${entry.agent}: `, "");
      const peers = [...this.rows.values()].filter(r => r.entry.agent === entry.agent);
      this.rows.set(key, {
        entry, number: previous?.number ?? 1 + Math.max(0, ...peers.map(r => r.number)),
        status: attention ? "attention" : entry.state === "running" ? "running" : "queued",
        title: title || previous?.title || "", tool: preview(data) || previous?.tool || "",
      });
    }
    for (const [key, row] of this.rows) {
      if (live.has(key)) continue;
      if (row.ended === undefined) {
        const status = (activity(fleet, row.entry.key) ?? activity(fleet, key))?.status;
        if (status === "completed" || status === "complete") row.status = "done";
        else if (status === "failed" || status === "rejected" || status === "partial") row.status = "failed";
        else if (status === "paused") row.status = "paused";
        else if (status === "stopped" || status === "cancelled") row.status = "cancelled";
        else {
          // The active control may disappear just before the result arrives.
          row.missing ??= now;
          if (now - row.missing >= retention) this.rows.delete(key);
          continue;
        }
        row.ended = now;
        row.missing = undefined;
      }
      if (row.status !== "failed" && now - row.ended >= retention) this.rows.delete(key);
    }
    const visible = [...this.rows.values()].filter(r => r.missing === undefined);
    if (visible.length !== this.visible.length || visible.some((r, i) => r.status !== this.visible[i].status)) fleet.lastRenderKey = "";
    this.visible = visible;
  }
}

function renderRows(rows: Row[], width: number, theme: Theme, now: number) {
  const count = (s: Status) => rows.filter(row => row.status === s).length;
  const elapsed = (ms: number) => `${Math.max(0, Math.floor(ms / 1000))}s`;
  const clip = (s: string) => truncateToWidth(s, Math.max(1, width));
  if (rows.every(row => row.status === "done")) {
    const duration = Math.max(...rows.map(r => r.ended!)) - Math.min(...rows.map(r => r.entry.startedAt));
    return [clip(theme.fg("success", `  ✓ ${rows.length} agent${rows.length === 1 ? "" : "s"} completed · ${elapsed(duration)}`))];
  }
  const order: Status[] = ["attention", "failed", "running", "queued", "done", "cancelled", "paused"];
  const summary = order.filter(s => count(s)).map(s => `${count(s)} ${s === "attention" ? (count(s) === 1 ? "needs attention" : "need attention") : s}`).join(" · ");
  const hint = count("failed") ? "← dismiss failures" : rows.some(r => r.ended === undefined) ? "↓ inspect" : "";
  const gap = "─".repeat(Math.max(1, width - visibleWidth(summary + hint) - 15));
  const lines = [clip(`  ${theme.fg("accent", "Agents")}  ${summary} ${theme.fg("dim", `${gap} ${hint}`)}`)];
  const priority = (r: Row) => r.status === "attention" ? 0 : r.status === "failed" ? 1 : r.ended === undefined ? 2 : 3;
  const shown = new Set([...rows].sort((a, b) => priority(a) - priority(b)).slice(0, 4));
  for (const row of rows) {
    if (!shown.has(row)) continue;
    const [color, frames] = markers[row.status];
    const icon = theme.fg(color, frames[Math.floor(now / 500) % frames.length]);
    const duplicate = row.number > 1 || rows.some(other => other !== row && other.entry.agent === row.entry.agent);
    const name = clean(row.entry.agent) + (duplicate ? ` #${row.number}` : "");
    const time = elapsed((row.ended ?? now) - row.entry.startedAt);
    const action = row.status === "running" ? row.tool || "running" : row.status === "attention" ? "needs attention" : row.status;
    const title = row.title && row.title !== name && width >= 55 ? `${truncateToWidth(row.title, Math.floor(width / 3))}  ` : "";
    const left = `  ${icon} ${theme.fg("accent", name)}  `;
    const room = Math.max(1, width - visibleWidth(left + time) - 1);
    const body = left + truncateToWidth(visibleWidth(title + action) <= room ? title + action : action, room);
    lines.push(clip(body + " ".repeat(Math.max(1, width - visibleWidth(body + time))) + theme.fg("dim", time)));
  }
  if (rows.length > shown.size) lines.push(clip(theme.fg("muted", `  + ${rows.length - shown.size} more`)));
  return lines;
}

const installed = new WeakSet<Fleet>();
export function installCompactFleet(proto: Fleet) {
  if (installed.has(proto)) return;
  const { hasInlineSurface, render, handleKey } = proto;
  if (![hasInlineSurface, render, handleKey, proto.editorHasFocus].every(fn => typeof fn === "function")) throw new Error("unknown Fleet renderer");
  const panels = new WeakMap<Fleet, Panel>();
  proto.hasInlineSurface = function () {
    let panel = panels.get(this);
    if (!panel) panels.set(this, panel = new Panel());
    panel.update(this, Date.now());
    const native = hasInlineSurface.call(this);
    if (!native) this.active = false;
    return native || panel.visible.length > 0;
  };
  proto.render = function (width, theme) {
    const native = render.call(this, width, theme);
    if (this.active || !native.length || this.entries.some(e => e.surface || e.external)) return native;
    const rows = panels.get(this)?.visible;
    return rows?.length ? renderRows(rows, width, theme, Date.now()) : native;
  };
  proto.handleKey = function (data) {
    const panel = panels.get(this);
    if (panel && !this.active && !this.inspectorOpen && !this.state.fleetInspectorOpen && !this.state.widgetsSuspended &&
        matchesKey(data, "left") && this.editorHasFocus() && this.ctx?.ui.getEditorText() === "") {
      let dismissed = false;
      for (const [key, row] of panel.rows) if (row.status === "failed") dismissed = panel.rows.delete(key) || dismissed;
      if (dismissed) {
        panel.entries = undefined;
        return { consume: true };
      }
    }
    return handleKey.call(this, data);
  };
  installed.add(proto);
}
