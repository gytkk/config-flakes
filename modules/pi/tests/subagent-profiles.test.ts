import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { moduleConfig, settings } from "./module-config";

const moduleRoot = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, moduleRoot), "utf8");
const rollout = JSON.parse(read("files/extensions/subagent/config.json"));

// These profiles intentionally use only scalar frontmatter and comma-separated lists.
function profile(name: string) {
  const text = read(`agents/${name}.md`);
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`Missing frontmatter in ${name}`);
  const fields = Object.fromEntries(match[1].split("\n").map((line) => {
    const separator = line.indexOf(":");
    if (separator < 0) throw new Error(`Invalid profile line: ${line}`);
    return [line.slice(0, separator), line.slice(separator + 1).trim()];
  }));
  return { fields, body: match[2], tools: fields.tools.split(", ") };
}

describe("specialist profiles", () => {
  test.each(["researcher", "reviewer", "proposer", "panel-reviewer"])("installs %s without conflicting role overrides", (name: string) => {
    const { fields, tools } = profile(name);
    expect(read("default.nix")).toContain(`".pi/agent/agents/${name}.md".source = mkSymlink "agents/${name}.md";`);
    expect(fields.name).toBe(name);
    expect(fields.systemPromptMode).toBe("replace");
    expect(fields.defaultContext).toBe("fresh");
    expect(fields.acceptanceRole).toBe("read-only");
    expect(fields.inheritGlobalContext).toBe("false");
    expect(fields.inheritSkills).toBe("false");
    expect(fields.output).toBeUndefined();
    expect(fields.defaultProgress).toBeUndefined();
    expect(tools).toContain("contact_supervisor");
    expect(tools).not.toContain("intercom");
    expect(tools).not.toContain("edit");
    expect(tools).not.toContain("write");
    expect(tools).not.toContain("subagent");
    expect(settings.subagents.agentOverrides[name].tools).toBeUndefined();
    expect(settings.subagents.agentOverrides[name].systemPrompt).toBeUndefined();
  });

  test.each(["proposer", "panel-reviewer"])("%s pins Neon and exposes only inspection and escalation", name => {
    expect(settings.subagents.agentOverrides[name].model).toBe("antigravity-acp/gemini-4-neon");
    expect(profile(name).tools).toEqual(["read", "grep", "find", "ls", "contact_supervisor"]);
  });

  test.each([
    ["enabled", "proposer", "antigravity-acp/gemini-4-neon"],
    ["enabled", "panel-reviewer", "antigravity-acp/gemini-4-neon"],
    ["devsisters", "proposer", "anthropic/claude-opus-5-5"],
    ["devsisters", "panel-reviewer", "anthropic/claude-opus-5-5"],
  ])("%s gives hc a %s template with the role's model and inspection tools only", (environment, name, model) => {
    const template = moduleConfig[environment].hcTemplates[`herdr-core/templates/${name}.md`];
    const { fields, body } = profile(name);
    expect(template.split("\n").slice(0, 5)).toEqual([
      "---",
      `name: ${name}`,
      `description: ${fields.description}`,
      `command: PI_SUBAGENT_CHILD=1 pi --model ${model} --thinking high --tools read,grep,find,ls --no-skills`,
      "---",
    ]);
    expect(template).toContain(body.trim());
    expect(template).toContain("cannot run `hc send`");
  });

  test("research tools have an explicitly loaded provider and activation tool", () => {
    const { fields, tools } = profile("researcher");
    expect(fields.inheritProjectContext).toBe("false");
    expect(fields.subagentOnlyExtensions).toBe("~/.pi/agent/npm/node_modules/pi-web-access/dist/index.js");
    expect(settings.packages).toContain("npm:pi-web-access@0.46.0");
    expect(tools).toEqual(["read", "web_enable", "web_search", "fetch_content", "get_search_content", "source_check", "contact_supervisor"]);
  });

  test("reviewer can inspect and validate without implementation tools", () => {
    const { fields, tools, body } = profile("reviewer");
    expect(fields.inheritProjectContext).toBe("true");
    expect(tools).toEqual(["read", "grep", "find", "ls", "bash", "contact_supervisor"]);
    expect(fields.subagentOnlyExtensions).toBeUndefined();
    expect(body).toContain("read-only Git commands");
    expect(body).toContain("authorized by the task or repository instructions");
    expect(body).toContain("Do not edit files");
    expect(body).not.toContain("Do not use shell commands");
  });

  test("worker owns writer tools and bounded completion, not model or artifact defaults", () => {
    const { fields, tools, body } = profile("worker");
    expect(read("default.nix")).toContain('".pi/agent/agents/worker.md".source = mkSymlink "agents/worker.md";');
    expect(fields.name).toBe("worker");
    expect(fields.acceptanceRole).toBe("writer");
    expect(fields.systemPromptMode).toBe("replace");
    expect(fields.defaultContext).toBe("fresh");
    expect(fields.inheritProjectContext).toBe("true");
    expect(fields.inheritGlobalContext).toBe("false");
    expect(fields.inheritSkills).toBe("false");
    expect(tools).toEqual(["read", "grep", "find", "ls", "bash", "edit", "write", "contact_supervisor"]);
    for (const key of ["output", "defaultReads", "defaultProgress", "model", "thinking", "acceptance", "extensions", "subagentOnlyExtensions"]) expect(fields[key]).toBeUndefined();
    for (const key of ["tools", "systemPrompt", "acceptanceRole", "outputSchema"]) expect(settings.subagents.agentOverrides.worker[key]).toBeUndefined();
    expect(JSON.parse(fields.outputSchema).properties.status.enum).toEqual(["completed", "blocked", "failed"]);
    expect(body).toContain('reason: "need_decision"');
    expect(body).toContain("wait for the reply");
    expect(body).toContain("acceptanceReport");
  });

  test("role model routing preserves foreground defaults", () => {
    expect(settings.defaultProvider).toBe("antigravity-acp");
    expect(settings.defaultModel).toBe("gemini-4-neon");
    const worker = settings.subagents.agentOverrides.worker;
    expect(worker.model).toBe("antigravity-acp/gemini-4-neon");
    expect(settings.subagents.modelScope.allow).toContain(worker.model);
    expect(settings.subagents.defaultSubagentOnlyExtensions).toEqual(["~/.pi/agent/npm/node_modules/pi-agy-acp/index.ts"]);
    expect(settings.defaultThinkingLevel).toBe("medium");
    expect(settings.subagents.defaultModel).toBe("antigravity-acp/gemini-4-neon");
    expect(settings.subagents.agentOverrides.worker.thinking).toBe("high");
    const reviewer = settings.subagents.agentOverrides.reviewer;
    expect(reviewer.model).toBe("antigravity-acp/gemini-4-neon");
    expect(settings.subagents.modelScope.allow).toContain(reviewer.model);
    expect(reviewer.thinking).toBe("high");
    expect(settings.subagents.agentOverrides.researcher.subagentOnlyExtensions).toEqual([
      "~/.pi/agent/npm/node_modules/pi-web-access/dist/index.js", ...settings.subagents.defaultSubagentOnlyExtensions,
    ]);
    expect(settings.subagents.agentOverrides.researcher.thinking).toBe("low");
    expect(rollout.asyncByDefault).toBe(false);
    expect(rollout.forceTopLevelAsync).toBe(false);
    expect(rollout.maxSubagentDepth).toBe(1);
  });

  test("parallel capacity expands without enabling unattended or nested delegation", () => {
    expect(rollout.globalConcurrencyLimit).toBe(8);
    expect(rollout.parallel).toEqual({ maxTasks: 16, concurrency: 8 });
    expect(rollout.maxSubagentSpawnsPerSession).toBe(0);
    expect(rollout.autoResume).toBe(false);
    expect(rollout.disabledFeatures).toEqual(["workflow-scripts"]);
    expect(rollout.scheduledRuns.enabled).toBe(false);
    expect(rollout.missions.enabled).toBe(false);
    expect(rollout.proactiveSkillSubagents).toBe(false);
    expect(rollout.authorityPolicy.scheduleCreate).toBe("forbid");
    expect(settings.subagents.agentOverrides.delegate.disabled).toBe(true);
  });
});
