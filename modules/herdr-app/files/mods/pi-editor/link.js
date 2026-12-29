import { exec, run, terminals } from "herdr";

export async function handleLink({ link, source }) {
  if (link.kind !== "file" || !source.pane || !source.cwd) return "pass";
  const terminal = terminals().find(t => t.address === source.terminal);
  if (!["pi", "claude-code"].includes(terminal?.report?.app) && !["pi", "claude"].includes(terminal?.program?.key)) return "pass";
  const result = await exec("pi-session-editor", [link.raw], { cwd: source.cwd, on: source.machine });
  if (result.code === 2) return "pass";
  if (result.code !== 0) throw new Error(result.stderr.trim() || "Could not resolve the file on the terminal host");
  const { path, line } = JSON.parse(result.stdout);
  if (typeof path !== "string" || !path.startsWith("/") || !Number.isSafeInteger(line) || line < 1) {
    throw new Error("Invalid file location from the terminal host");
  }
  // The Markdown renderer cannot scroll to a line, so line and heading links stay in Neovim.
  const view = line === 1 && /\.(md|markdown)$/i.test(path)
    ? { mod: "markdown-view", props: { file: path, machine: source.machine || null } }
    : { argv: ["nvim", `+${line}`, "--", path] };
  run("pane.split", { pane: source.pane, direction: "right", ...view });
  return "handled";
}
