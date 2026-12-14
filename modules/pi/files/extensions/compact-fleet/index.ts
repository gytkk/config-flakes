import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { installCompactFleet } from "./panel";

// Pi isolates Jiti module caches per entry point. Load both imports here so the
// constructor we decorate is the one the package actually instantiates.
export default async function compactFleet(pi: ExtensionAPI) {
  // The checkout link updates before Home Manager installs the pinned build.
  const managed = join(getAgentDir(), "packages/pi-subagents");
  const root = existsSync(managed) ? managed : join(getAgentDir(), "npm/node_modules/pi-subagents");
  const { default: register } = await import(join(root, "index.js"));
  if (process.env.PI_SUBAGENT_CHILD !== "1" && process.env.PI_SUBAGENTS_HERDR_BRIDGE !== "1") {
    try {
      const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
      if (version !== "0.90.0") throw new Error(`unsupported pi-subagents ${version}`);
      const { SubagentFleetStatus } = await import(join(root, "src/tui/fleet-status.js"));
      installCompactFleet(SubagentFleetStatus.prototype);
    } catch (error) {
      console.warn(`Compact Fleet unavailable; using native display: ${error}`);
    }
  }
  register(pi);
}
