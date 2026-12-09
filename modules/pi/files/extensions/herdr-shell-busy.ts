// Emits herdr:busy while pi-interactive-shell has running background dispatch or monitor sessions, so the patched
// herdr-agent-state.ts keeps the Herdr pane working after the parent turn settles.
// shortcut: reads pi-interactive-shell 0.18.0's process-global session manager; recheck the key and list() on upgrade.
const SESSION_MANAGER_KEY = "__piInteractiveShellSessionManagerV1";
// Sessions launched with noAutoCleanup emit no change event when their process exits.
const POLL_MS = 2_000;

type SessionManager = {
  list(): Array<{ session: { exited: boolean } }>;
  onChange(listener: () => void): () => void;
};

export default function herdrShellBusy(pi: any) {
  if (process.env.HERDR_ENV !== "1") return;

  let busy = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let unsubscribe: (() => void) | undefined;

  const manager = () => (globalThis as Record<string, unknown>)[SESSION_MANAGER_KEY] as SessionManager | undefined;

  const setBusy = (next: boolean) => {
    if (next === busy) return;
    busy = next;
    pi.events.emit("herdr:busy", next ? { active: true, label: "background shell" } : { active: false });
  };

  const sync = () => {
    const running = manager()?.list().some((entry) => !entry.session.exited) ?? false;
    if (running && !timer) {
      timer = setInterval(sync, POLL_MS);
      timer.unref?.();
    } else if (!running && timer) {
      clearInterval(timer);
      timer = undefined;
    }
    setBusy(running);
  };

  pi.on("session_start", (_event: unknown, ctx: any) => {
    if (ctx?.mode !== "tui") return;
    unsubscribe ??= manager()?.onChange(sync);
    sync();
  });

  // The session manager survives /reload, so release this instance's listener and pairing.
  pi.on("session_shutdown", () => {
    unsubscribe?.();
    unsubscribe = undefined;
    if (timer) clearInterval(timer);
    timer = undefined;
    setBusy(false);
  });
}
