import type { RunEvent } from "./types.js";

type Listener = (ev: RunEvent) => void;

const byRun = new Map<string, Set<Listener>>();

export function subscribeRun(runId: string, listener: Listener): () => void {
  let set = byRun.get(runId);
  if (!set) {
    set = new Set();
    byRun.set(runId, set);
  }
  set.add(listener);
  return () => {
    set!.delete(listener);
    if (set!.size === 0) byRun.delete(runId);
  };
}

export function emitRunEvent(ev: RunEvent) {
  const set = byRun.get(ev.runId);
  if (!set) return;
  for (const l of set) {
    try {
      l(ev);
    } catch {
      /* ignore subscriber errors */
    }
  }
}
