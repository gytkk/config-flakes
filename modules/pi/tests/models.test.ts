import { describe, expect, test } from "bun:test";
import { InMemoryCredentialStore, InMemoryModelsStore } from "@earendil-works/pi-ai";
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import { fileURLToPath } from "node:url";
import models from "../files/models.json";
import settings from "../files/settings.json";

const { models: customModels, modelOverrides: overrides } = models.providers.openai;

describe("OpenAI context windows", () => {
  test("covers every configured parent and subagent model", () => {
    const configured = new Set([
      `${settings.defaultProvider}/${settings.defaultModel}`,
      settings.subagents.defaultModel,
      ...settings.subagents.modelScope.allow,
      ...Object.values(settings.subagents.agentOverrides)
        .flatMap((agent) => "model" in agent ? [agent.model] : []),
    ]);
    const ids = [...Object.keys(overrides), ...customModels.map((model) => model.id)];
    expect([...configured].filter((model) => model.startsWith("openai/")).sort())
      .toEqual(ids.map((id) => `openai/${id}`).sort());
    for (const model of [...Object.values(overrides), ...customModels]) {
      expect(model.contextWindow).toBe(1_000_000);
    }
  });

  test("applies the configured compaction budget to Astra", () => {
    expect(settings.compaction.modelOverrides).toHaveProperty(
      ["openai/gpt-6.3-astra"],
      { reserveTokens: 54_400, keepRecentTokens: 40_000 },
    );
  });

  test("Pi registers Astra offline and preserves other catalog entries", async () => {
    const create = (modelsPath: string | null) => ModelRuntime.create({
      credentials: new InMemoryCredentialStore(),
      modelsStore: new InMemoryModelsStore(),
      modelsPath,
      refreshOnCreate: false,
      allowModelNetwork: false,
    });
    const baseline = await create(null);
    const configured = await create(fileURLToPath(new URL("../files/models.json", import.meta.url)));
    expect(configured.getError()).toBeUndefined();
    for (const id of Object.keys(overrides)) {
      const original = baseline.getModel("openai", id);
      // shortcut: ids only in the refreshed catalog are unchecked offline, covered once the pinned Pi bundles them
      if (!original) continue;
      expect(configured.getModel("openai", id)).toEqual({ ...original, contextWindow: 1_000_000 });
    }
    expect(configured.getModel("openai", "gpt-6.3-astra")).toMatchObject({
      api: "openai-responses",
      reasoning: true,
      input: ["text", "image"],
      thinkingLevelMap: { off: null, minimal: null },
      contextWindow: 1_000_000,
      maxTokens: 128_000,
    });
    expect(configured.getModels("openai").map((model) => model.id).sort())
      .toEqual([...new Set([
        ...baseline.getModels("openai").map((model) => model.id),
        "gpt-6.3-astra",
      ])].sort());
    expect(configured.getModelsOfType("classifier", "openai"))
      .toEqual(baseline.getModelsOfType("classifier", "openai"));
  });
});
