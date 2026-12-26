// ralph-loop 狀態機與完成偵測測試（對齊 oh-my-opencode 4.0.0）
// 索引：L11-L16 常數 / L18-L29 harness / L31-L36 續作 prompt 取回 / L38-L51 buildPromisePattern / L53-L166 狀態機（啟動預設、取消、完成、迭代、上限、略過 idle、中斷與刪除、reset 策略）
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RALPH_CONTINUATION_PROMPT } from "../commands/templates";
import { buildPromisePattern } from "./detect";
import { createRalphLoop } from "./loop";

const dir = mkdtempSync(join(tmpdir(), "ralph-loop-"));
const file = join(dir, "ralph-loop.local.md");
const STARTED_AT = "2026-12-26T00:00:00.000Z";

type Injected = { sessionID: string; text: string };
type Toast = { title: string; message: string; variant: string; duration: number };

function harness(createSession?: (parentID: string, title: string) => Promise<string | null>) {
  const injected: Injected[] = [];
  const toasts: Toast[] = [];
  const loop = createRalphLoop({
    file,
    ...(createSession ? { createSession } : {}),
    inject: async (sessionID, text) => void injected.push({ sessionID, text }),
    toast: (t) => void toasts.push(t),
    now: () => Date.parse(STARTED_AT),
  });
  return { loop, injected, toasts };
}

const continuation = (iteration: number, max: string, promise: string, prompt: string) =>
  RALPH_CONTINUATION_PROMPT.replace("{{ITERATION}}", String(iteration))
    .replace("{{MAX}}", max)
    .replace("{{PROMISE}}", promise)
    .replace("{{PROMPT}}", prompt);

describe("buildPromisePattern", () => {
  test("matches the promise tag loosely and case-insensitively", () => {
    const pattern = buildPromisePattern("ALL DONE");
    expect(pattern.test("ok <promise> ALL DONE </promise>")).toBe(true);
    expect(pattern.test("<PROMISE>\nall done\n</PROMISE>")).toBe(true);
    expect(pattern.test("<promise>NOT DONE</promise>")).toBe(false);
    expect(pattern.test("<promise> ALL DONE")).toBe(false);
  });

  test("escapes regex metacharacters in the promise", () => {
    expect(buildPromisePattern("a.b(c)").test("<promise>a.b(c)</promise>")).toBe(true);
    expect(buildPromisePattern("a.b(c)").test("<promise>axbyc</promise>")).toBe(false);
  });
});

describe("ralph loop", () => {
  test("starts the loop with the original defaults and writes the state file", () => {
    const { loop } = harness();
    expect(loop.startLoop("ses_1", "ship it")).toBe(true);
    expect(loop.getState()).toEqual({
      active: true,
      iteration: 1,
      max_iterations: 100,
      completion_promise: "DONE",
      initial_completion_promise: "DONE",
      started_at: STARTED_AT,
      prompt: "ship it",
      session_id: "ses_1",
      strategy: "continue",
    });
  });

  test("cancels only the session that owns the loop", () => {
    const { loop } = harness();
    loop.startLoop("ses_1", "ship it");
    expect(loop.cancelLoop("ses_2")).toBe(false);
    expect(loop.cancelLoop("ses_1")).toBe(true);
    expect(loop.getState()).toBeNull();
  });

  test("ends the loop with the completion toast once the promise tag appears", () => {
    const { loop, injected, toasts } = harness();
    loop.startLoop("ses_1", "ship it");
    loop.onTextDelta("ses_2", "<promise>DONE</promise>");
    loop.onTextDelta("ses_1", "all done, really <prom");
    loop.onTextDelta("ses_1", "ise> DONE </promise> thanks");
    return loop.onIdle("ses_1").then(() => {
      expect(loop.getState()).toBeNull();
      expect(toasts).toEqual([
        { title: "Ralph Loop Complete!", message: "Task completed after 1 iteration(s)", variant: "success", duration: 5000 },
      ]);
      expect(injected).toEqual([]);
    });
  });

  test("counts an iteration, toasts and injects the original continuation prompt when the promise is missing", () => {
    const { loop, injected, toasts } = harness();
    loop.startLoop("ses_1", "ship it");
    return loop.onIdle("ses_1").then(() => {
      expect(loop.getState()?.iteration).toBe(2);
      expect(toasts).toEqual([{ title: "Ralph Loop", message: "Iteration 2/100", variant: "info", duration: 2000 }]);
      expect(injected).toEqual([{ sessionID: "ses_1", text: continuation(2, "100", "DONE", "ship it") }]);
    });
  });

  test("stops at the iteration cap with the max-iterations toast", () => {
    const { loop, injected, toasts } = harness();
    loop.startLoop("ses_1", "ship it", { maxIterations: 2 });
    return loop
      .onIdle("ses_1")
      .then(() => loop.onIdle("ses_1"))
      .then(() => {
        expect(loop.getState()).toBeNull();
        expect(injected).toHaveLength(1);
        expect(toasts.at(-1)).toEqual({
          title: "Ralph Loop Stopped",
          message: "Max iterations (2) reached without completion",
          variant: "warning",
          duration: 5000,
        });
      });
  });

  test("skips idle from another session, while background work runs, and right after a runtime-error retry", () => {
    const { loop, injected } = harness();
    loop.startLoop("ses_1", "ship it");
    return loop
      .onIdle("ses_2")
      .then(() => loop.onIdle("ses_1", true))
      .then(() => expect(injected).toEqual([]))
      .then(() => loop.onFailed("ses_1"))
      .then(() => expect(injected).toHaveLength(1))
      .then(() => loop.onIdle("ses_1"))
      .then(() => {
        expect(injected).toHaveLength(1);
        expect(loop.getState()?.iteration).toBe(2);
      });
  });

  test("clears the loop when the user interrupts or the session is deleted", () => {
    const { loop } = harness();
    loop.startLoop("ses_1", "ship it");
    loop.onInterrupted("ses_2");
    expect(loop.getState()).not.toBeNull();
    loop.onInterrupted("ses_1");
    expect(loop.getState()).toBeNull();
    loop.startLoop("ses_1", "again");
    loop.onDeleted("ses_1");
    expect(loop.getState()).toBeNull();
  });

  test("starts a child session for the reset strategy and gives up the iteration when it cannot be created", () => {
    let attempts = 0;
    const { loop, injected } = harness(async (parentID) => {
      attempts += 1;
      return attempts === 1 ? `${parentID}-child` : null;
    });
    loop.startLoop("ses_1", "ship it", { strategy: "reset" });
    return loop
      .onIdle("ses_1")
      .then(() => {
        expect(loop.getState()?.session_id).toBe("ses_1-child");
        expect(injected).toEqual([{ sessionID: "ses_1-child", text: continuation(2, "100", "DONE", "ship it") }]);
      })
      .then(() => loop.onIdle("ses_1-child"))
      .then(() => {
        expect(injected).toHaveLength(1);
        expect(loop.getState()?.session_id).toBe("ses_1-child");
      });
  });
});
