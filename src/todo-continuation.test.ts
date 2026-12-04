// todo-continuation（omo todo-continuation-enforcer 精簡版）測試
// L18 TODOS / L24 fakeHooks / L30-L88 純函式：getIncompleteCount / buildContinuationPrompt / decide（停止、無 todo、背景、冷卻、停滯、連續失敗）
// L90-L100 createContinuationState：start / stop / isStopped
// L102-L172 attachTodoContinuation：idle → nudge、背景工作不催、停止不催、失敗計數、todowrite / TodoWrite 追蹤、idle 時讀自身儲存清單

import { describe, expect, test } from "bun:test";
import {
  attachTodoContinuation,
  buildContinuationPrompt,
  CONTINUATION_PROMPT,
  COOLDOWN_MS,
  createContinuationState,
  decide,
  getIncompleteCount,
  getTodoSnapshot,
} from "./todo-continuation";

const TODOS = [
  { content: "a", status: "completed" },
  { content: "b", status: "in_progress" },
  { content: "c", status: "pending" },
];

function fakeHooks() {
  const fns: Record<string, (e: any) => unknown> = {};
  const target = { hook: async (name: string, fn: (e: any) => unknown) => { fns[name] = fn; return { dispose() {} }; } };
  return { target, fns };
}

describe("todo continuation pure functions", () => {
  test("counts only incomplete todos", () => {
    expect(getIncompleteCount(TODOS)).toBe(2);
    expect(getIncompleteCount([{ content: "x", status: "blocked" }, { content: "y", status: "cancelled" }, { content: "z", status: "deleted" }])).toBe(0);
  });
  test("builds the original continuation prompt with status and remaining list", () => {
    const p = buildContinuationPrompt(TODOS);
    expect(p.startsWith(CONTINUATION_PROMPT)).toBe(true);
    expect(CONTINUATION_PROMPT.startsWith("[SYSTEM DIRECTIVE: S12RYT-OH-MY-OPENCODEV2 - TODO CONTINUATION]")).toBe(true);
    expect(p).toContain("[Status: 1/3 completed, 2 remaining]");
    expect(p).toContain("Remaining tasks:\n- [in_progress] b\n- [pending] c");
  });
  test("skips when stopped, when no todos, or when all complete", () => {
    const state = createContinuationState();
    const s = state.get("s");
    s.active = false;
    expect(decide(s, 1000, 0)).toMatchObject({ action: "skip", reason: "stopped" });
    s.active = true;
    expect(decide(s, 1000, 0)).toMatchObject({ action: "skip", reason: "no todos" });
    state.setTodos("s", [{ content: "a", status: "completed" }]);
    expect(decide(s, 1000, 0)).toMatchObject({ action: "skip", reason: "all complete" });
    expect(s.allDone).toBe(true);
  });
  test("skips while background work is running", () => {
    const state = createContinuationState();
    state.setTodos("s", TODOS);
    expect(decide(state.get("s"), 1000, 2)).toMatchObject({ action: "skip", reason: "background" });
  });
  test("respects cooldown after an injection", () => {
    const state = createContinuationState();
    state.setTodos("s", TODOS);
    const s = state.get("s");
    s.lastInjectedAt = 10_000;
    expect(decide(s, 10_000 + COOLDOWN_MS - 1, 0).reason).toBe("cooldown");
    expect(decide(s, 10_000 + COOLDOWN_MS, 0).action).toBe("continue");
  });
  test("stops after the same todo snapshot stagnates three times", () => {
    const state = createContinuationState();
    state.setTodos("s", TODOS);
    const s = state.get("s");
    s.lastInjectedAt = 10_000;
    s.lastSnapshot = getTodoSnapshot(TODOS);
    s.stagnationCount = 2;
    expect(decide(s, 20_000, 0)).toMatchObject({ action: "stop", reason: "stagnation" });
    s.stagnationCount = 1;
    expect(decide(s, 20_000, 0).action).toBe("continue");
    expect(s.stagnationCount).toBe(2);
  });
  test("stops after five consecutive failures unless the reset window passed", () => {
    const state = createContinuationState();
    state.setTodos("s", TODOS);
    const s = state.get("s");
    s.lastInjectedAt = 10_000;
    s.consecutiveFailures = 5;
    expect(decide(s, 20_000, 0)).toMatchObject({ action: "stop", reason: "failures" });
    expect(decide(s, 10_000 + 5 * 60_000, 0).action).toBe("continue");
    expect(s.consecutiveFailures).toBe(0);
  });
});

describe("continuation state", () => {
  test("active by default; stop / start toggle per session", () => {
    const state = createContinuationState();
    expect(state.isStopped("s")).toBe(false);
    state.stop("s");
    expect(state.isStopped("s")).toBe(true);
    expect(state.isStopped("other")).toBe(false);
    state.start("s");
    expect(state.isStopped("s")).toBe(false);
  });
});

describe("attachTodoContinuation", () => {
  function setup() {
    const session = fakeHooks();
    const tool = fakeHooks();
    const state = createContinuationState();
    const nudges: Array<[string, string]> = [];
    let t = 100_000;
    let fail = false;
    const attach = () =>
      attachTodoContinuation(session.target, tool.target, state, async (id, text) => { nudges.push([id, text]); if (fail) throw new Error("boom"); }, { now: () => t });
    return { session, tool, state, nudges, attach, tick: (ms: number) => { t += ms; }, fail: (v: boolean) => { fail = v; } };
  }
  test("idle with incomplete todos nudges with the continuation prompt", async () => {
    const h = setup();
    await h.attach();
    h.tool.fns["execute.after"]({ tool: "TodoWrite", status: "completed", sessionID: "s", input: { todos: TODOS } });
    await h.session.fns["experimental.idle"]({ sessionID: "s", background: [] });
    expect(h.nudges.length).toBe(1);
    expect(h.nudges[0][0]).toBe("s");
    expect(h.nudges[0][1]).toContain("TODO CONTINUATION");
  });
  test("idle with background work or after stop does not nudge", async () => {
    const h = setup();
    await h.attach();
    h.state.setTodos("s", TODOS);
    await h.session.fns["experimental.idle"]({ sessionID: "s", background: [{ kind: "shell" }] });
    expect(h.nudges.length).toBe(0);
    h.state.stop("s");
    await h.session.fns["experimental.idle"]({ sessionID: "s", background: [] });
    expect(h.nudges.length).toBe(0);
  });
  test("ignores other tools and failed todowrite calls", async () => {
    const h = setup();
    await h.attach();
    h.tool.fns["execute.after"]({ tool: "edit", status: "completed", sessionID: "s", input: { todos: TODOS } });
    h.tool.fns["execute.after"]({ tool: "TodoWrite", status: "error", sessionID: "s", input: { todos: TODOS } });
    h.tool.fns["execute.after"]({ tool: "todowrite", status: "error", sessionID: "s", input: { todos: TODOS } });
    await h.session.fns["experimental.idle"]({ sessionID: "s", background: [] });
    expect(h.nudges.length).toBe(0);
  });
  test("a failed nudge counts and cooldown applies before the next attempt", async () => {
    const h = setup();
    await h.attach();
    h.state.setTodos("s", TODOS);
    h.fail(true);
    await h.session.fns["experimental.idle"]({ sessionID: "s", background: [] });
    expect(h.state.get("s").consecutiveFailures).toBe(1);
    await h.session.fns["experimental.idle"]({ sessionID: "s", background: [] });
    expect(h.nudges.length).toBe(1);
    h.fail(false);
    h.tick(COOLDOWN_MS * 2 + 1);
    await h.session.fns["experimental.idle"]({ sessionID: "s", background: [] });
    expect(h.nudges.length).toBe(2);
        expect(h.state.get("s").consecutiveFailures).toBe(0);
  });
  test("reads the list from the plugin's own store on idle and keeps tracked todos when the store is absent", async () => {
    const session = fakeHooks();
    const tool = fakeHooks();
    const nudges: string[] = [];
    await attachTodoContinuation(session.target, tool.target, createContinuationState(), async (_id, text) => void nudges.push(text), {
      todos: (id) => (id === "stored" ? [{ content: "from disk", status: "pending" }] : undefined),
    });
    tool.fns["execute.after"]({ tool: "todowrite", status: "completed", sessionID: "tracked", input: { todos: TODOS } });
    await session.fns["experimental.idle"]({ sessionID: "unknown", background: [] });
    expect(nudges.length).toBe(0);
    await session.fns["experimental.idle"]({ sessionID: "stored", background: [] });
    await session.fns["experimental.idle"]({ sessionID: "tracked", background: [] });
    expect(nudges.length).toBe(2);
    expect(nudges[0]).toContain("[pending] from disk");
    expect(nudges[1]).toContain("[in_progress] b");
  });
});
