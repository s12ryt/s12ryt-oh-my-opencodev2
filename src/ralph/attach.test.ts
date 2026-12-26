// ralph-loop 接線測試（idle hook 與事件轉發）
// 索引：L6 Event / L8-L10 waitFor / L12-L51 harness / L53-L72 idle hook 與事件轉發 / L74-L82 dispose 後不再轉發
import { describe, expect, test } from "bun:test";
import { attachRalphLoop } from "./attach";

type Event = { type: string; data: Record<string, unknown> };

async function waitFor(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
}

function harness() {
  const idleHooks: ((input: { sessionID: string; background?: { sessionID: string }[] }) => unknown)[] = [];
  const disposed: string[] = [];
  let signal: AbortSignal | undefined;
  const session = {
    hook: async (name: string, fn: never) => {
      if (name === "experimental.idle") idleHooks.push(fn as never);
      return { dispose: async () => void disposed.push(name) };
    },
  };
  const events: Event[] = [];
  const event = {
    subscribe: (opts?: { signal?: AbortSignal }) => {
      signal = opts?.signal;
      return (async function* () {
        while (!signal?.aborted) {
          const next = events.shift();
          if (next) yield next;
          else await new Promise((resolve) => setTimeout(resolve, 1));
        }
      })();
    },
  };
  const calls: string[] = [];
  const loop = {
    onIdle: (sessionID: string, background?: boolean) => void calls.push(`idle:${sessionID}:${background ?? false}`),
    onTextDelta: (sessionID: string, delta: string) => void calls.push(`delta:${sessionID}:${delta}`),
    onInterrupted: (sessionID: string) => void calls.push(`interrupted:${sessionID}`),
    onFailed: (sessionID: string) => void calls.push(`failed:${sessionID}`),
    onDeleted: (sessionID: string) => void calls.push(`deleted:${sessionID}`),
  };
  return {
    attach: () => attachRalphLoop({ session: session as never, event: event as never, loop: loop as never }),
    idleHooks,
    disposed,
    calls,
    push: (type: string, data: Record<string, unknown>) => void events.push({ type, data }),
  };
}

describe("attachRalphLoop", () => {
  test("forwards the idle hook and the loop events to the ralph loop", async () => {
    const h = harness();
    await h.attach();
    expect(h.idleHooks).toHaveLength(1);
    await h.idleHooks[0]({ sessionID: "ses_1", background: [{ sessionID: "ses_child" }] });
    await h.idleHooks[0]({ sessionID: "ses_1", background: [{ sessionID: "ses_1" }, { sessionID: "ses_child" }] });
    h.push("session.text.delta", { sessionID: "ses_1", delta: "partial" });
    h.push("session.execution.interrupted", { sessionID: "ses_1" });
    h.push("session.execution.failed", { sessionID: "ses_1" });
    h.push("session.deleted", { sessionID: "ses_1" });
    await waitFor(() => h.calls.length >= 6);
    expect(h.calls).toEqual([
      "idle:ses_1:false",
      "idle:ses_1:true",
      "delta:ses_1:partial",
      "interrupted:ses_1",
      "failed:ses_1",
      "deleted:ses_1",
    ]);
  });

  test("stops forwarding events once disposed", async () => {
    const h = harness();
    const handle = await h.attach();
    await handle.dispose();
    expect(h.disposed).toEqual(["experimental.idle"]);
    h.push("session.deleted", { sessionID: "ses_1" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(h.calls).toEqual([]);
  });
});
