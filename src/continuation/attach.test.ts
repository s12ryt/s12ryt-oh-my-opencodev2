// todo 自動續作：countdown 與 attach 接線（idle hook / session 事件 / 工具 hook）的單元測試
// 索引：L9-L11 Hook 型別 / L12-L37 fakeEvent / L39-L41 tick / L43-L87 harness / L89-L112 countdown / L113-L247 todo continuation attach（注入不含文字標記、自己的注入不暫停、背景工作、取消、toast 撤回、question 追蹤、session 事件、todowrite 同步、dispose）
import { describe, expect, test } from "bun:test";
import { createCountdown, defaultSleep, runCountdown } from "./countdown";
import { attachTodoContinuation, type ContinuationEvent } from "./attach";
import { createContinuationStates } from "./state";
import type { Todo } from "./todo";

type Hook = (input: any) => unknown;

/** 可推送事件的假 event domain。 */
function fakeEvent() {
  const queue: ContinuationEvent[] = [];
  let wake: (() => void) | undefined;
  return {
    push(event: ContinuationEvent) {
      queue.push(event);
      wake?.();
      wake = undefined;
    },
    event: {
      subscribe: () => ({
        async *[Symbol.asyncIterator]() {
          while (true) {
            if (queue.length) {
              yield queue.shift()!;
              continue;
            }
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
          }
        },
      }),
    },
  };
}

const tick = async () => {
  for (let i = 0; i < 4; i++) await Bun.sleep(0);
};

async function harness(todos: Todo[] = [{ content: "a", status: "in_progress" }]) {
  const { event, push } = fakeEvent();
  const sessionHooks = new Map<string, Hook>();
  const toolHooks = new Map<string, Hook>();
  const track = (map: Map<string, Hook>) => async (name: string, fn: Hook) => {
    map.set(name, fn);
    return { dispose: async () => void map.delete(name) };
  };
  const states = createContinuationStates(() => 1000);
  const injected: { sessionID: string; text: string }[] = [];
  const toasts: { sessionID: string; startedAt: number; incompleteCount: number }[] = [];
  const releases: (() => void)[] = [];
  const cancelled: string[] = [];
  const attached = await attachTodoContinuation({
    session: { hook: track(sessionHooks) },
    tool: { hook: track(toolHooks) },
    event,
    states,
    loadTodos: async () => todos,
    inject: async (sessionID, text) => {
      injected.push({ sessionID, text });
    },
    toasts: {
      countdown: (sessionID, startedAt, incompleteCount) => {
        toasts.push({ sessionID, startedAt, incompleteCount });
      },
      cancel: (sessionID) => {
        cancelled.push(sessionID);
      },
    },
    now: () => 1000,
    sleep: (_ms, signal) =>
      new Promise<void>((resolve) => {
        if (signal.aborted) resolve();
        else {
          releases.push(resolve);
          signal.addEventListener("abort", () => resolve(), { once: true });
        }
      }),
  });
  /** 呼叫 idle hook；倒數期間的 sleep 由 releases 放行。 */
  const idle = (background: Record<string, unknown>[] = []) => () =>
    sessionHooks.get("experimental.idle")!({ sessionID: "s1", background });
  return { push, sessionHooks, toolHooks, states, injected, toasts, cancelled, releases, attached, idle };
}

describe("countdown", () => {
  test("resolves after the delay unless cancelled", async () => {
    const countdown = createCountdown();
    expect(
      await runCountdown("s1", countdown, async () => {
        countdown.cancel("s1");
      }),
    ).toBe(false);
    expect(await runCountdown("s2", countdown, async () => {})).toBe(true);
    countdown.start("s3");
    expect(countdown.active("s3")).toBe(true);
    countdown.cancelAll();
    expect(countdown.active("s3")).toBe(false);
  });

  test("the default sleep ends early on abort", async () => {
    const countdown = createCountdown();
    const signal = countdown.start("s1");
    const pending = defaultSleep(60_000, signal);
    countdown.cancel("s1");
    await pending;
  });
});

describe("todo continuation attach", () => {
  test("injects the continuation after the countdown when nothing cancels it", async () => {
    const h = await harness();
    const running = h.idle()();
    await tick();
    expect(h.toasts).toEqual([{ sessionID: "s1", startedAt: 1000, incompleteCount: 1 }]);
    expect(h.states.get("s1").inFlight).toBe(true);
    for (const release of h.releases) release();
    await running;
    expect(h.injected).toHaveLength(1);
    expect(h.injected[0].text.startsWith("[SYSTEM DIRECTIVE: OH-MY-OPENCODE - TODO CONTINUATION]")).toBe(true);
    expect(h.injected[0].text.endsWith("- [in_progress] a")).toBe(true);
    expect(h.injected[0].text.includes("<!--")).toBe(false);
    expect(h.states.get("s1").awaitingPostInjectionProgressCheck).toBe(true);
  });

  test("does not continue while the session owns running background work", async () => {
    const h = await harness();
    await h.idle([{ kind: "shell", sessionID: "s1", shellID: "sh", command: "x" }])();
    expect(h.injected).toHaveLength(0);
    const running = h.idle([{ kind: "shell", sessionID: "child", shellID: "sh", command: "x" }])();
    await tick();
    for (const release of h.releases) release();
    await running;
    expect(h.injected).toHaveLength(1);
  });

  test("cancels the countdown on user activity so no continuation is injected", async () => {
    const h = await harness();
    const running = h.idle()();
    await tick();
    h.toolHooks.get("execute.before")!({ tool: "bash", sessionID: "s1" });
    await running;
    expect(h.injected).toHaveLength(0);
    expect(h.states.get("s1").inFlight).toBe(false);
  });

  test("ignores its own injected prompt while a genuine user message still pauses", async () => {
    const h = await harness();
    const running = h.idle()();
    await tick();
    for (const release of h.releases) release();
    await running;
    h.push({ type: "session.inbox.enqueued", data: { sessionID: "s1", item: { type: "user", payload: { text: h.injected[0].text, metadata: { omo_internal_initiator: true } } } } });
    await tick();
    expect(h.states.get("s1").continuationBlockReason).toBeUndefined();
    expect(h.states.get("s1").awaitingPostInjectionProgressCheck).toBe(true);
    h.push({ type: "session.inbox.enqueued", data: { sessionID: "s1", item: { type: "user", payload: { text: "actually change X first" } } } });
    await tick();
    expect(h.states.get("s1").continuationBlockReason).toBe("user-interruption");
  });

  test("cancels the countdown when its own injection arrives while counting down", async () => {
    const h = await harness();
    const running = h.idle()();
    await tick();
    h.push({ type: "session.inbox.enqueued", data: { sessionID: "s1", item: { type: "user", payload: { text: "[SYSTEM DIRECTIVE: OH-MY-OPENCODE - RALPH LOOP 2/5]", metadata: { omo_internal_initiator: true } } } } });
    await tick();
    expect(h.cancelled).toEqual(["s1"]);
    await running;
    expect(h.injected).toHaveLength(0);
    expect(h.states.get("s1").continuationBlockReason).toBeUndefined();
  });

  test("retracts the queued countdown toasts whenever the countdown is cancelled", async () => {
    const h = await harness();
    const running = h.idle()();
    await tick();
    expect(h.cancelled).toEqual([]);
    h.push({ type: "session.execution.interrupted", data: { sessionID: "s1" } });
    await tick();
    expect(h.cancelled).toEqual(["s1"]);
    await running;
  });

  test("tracks unanswered questions from the question tool hooks", async () => {
    const h = await harness();
    await h.toolHooks.get("execute.before")!({ tool: "question", sessionID: "s1", input: { question: "?" } });
    await h.idle()();
    await h.toolHooks.get("execute.after")!({ tool: "question", sessionID: "s1", status: "error", error: new Error("x") });
    await h.idle()();
    expect(h.injected).toHaveLength(0);
    await h.toolHooks.get("execute.after")!({ tool: "question", sessionID: "s1", status: "completed", result: {} });
    const running = h.idle()();
    await tick();
    for (const release of h.releases) release();
    await running;
    expect(h.injected).toHaveLength(1);
  });

  test("reacts to session events", async () => {
    const h = await harness();
    h.states.stop("s1");
    h.push({ type: "session.deleted", data: { sessionID: "s1" } });
    await tick();
    expect(h.states.isStopped("s1")).toBe(false);

    h.push({ type: "session.execution.interrupted", data: { sessionID: "s1" } });
    await tick();
    expect(h.states.get("s1").wasCancelled).toBe(true);

    h.push({ type: "session.compaction.ended", data: { sessionID: "s1" } });
    await tick();
    Object.assign(h.states.get("s1"), { wasCancelled: false, abortDetectedAt: undefined });
    await h.idle()();
    expect(h.injected).toHaveLength(0);

    h.push({ type: "session.execution.succeeded", data: { sessionID: "s1" } });
    await tick();
    const running = h.idle()();
    await tick();
    for (const release of h.releases) release();
    await running;
    expect(h.injected).toHaveLength(1);
  });

  test("mirrors completed todowrite calls into the session state", async () => {
    const h = await harness();
    await h.toolHooks.get("execute.after")!({
      tool: "TodoWrite",
      sessionID: "s2",
      status: "completed",
      input: { todos: [{ content: "a", status: "completed" }] },
    });
    expect(h.states.get("s2").todos).toEqual([{ content: "a", status: "completed" }]);
  });

  test("dispose releases the hooks", async () => {
    const h = await harness();
    await h.attached.dispose();
    expect(h.sessionHooks.has("experimental.idle")).toBe(false);
    expect(h.toolHooks.has("execute.before")).toBe(false);
    expect(h.toolHooks.has("execute.after")).toBe(false);
  });
});
