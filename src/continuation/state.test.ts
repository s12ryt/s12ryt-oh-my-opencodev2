// todo 自動續作：state / lifecycle / events / idle 的單元測試（對齊 omo 5.1.30 todo-continuation-enforcer）
// 索引：L18-L53 continuation states（TTL 清理、stop / start、compaction guard）/ L54-L72 user message lifecycle / L73-L128 session events（中斷、注入失敗、注入成功）/ L129-L185 idle decision（倒數、全完成、各種略過、abort 視窗、失敗上限、停滯）
import { describe, expect, test } from "bun:test";
import {
  acknowledgeCompactionGuard,
  armCompactionGuard,
  createContinuationStates,
  createSessionState,
  isCompactionGuardActive,
} from "./state";
import { onUserMessage } from "./lifecycle";
import { onInterrupted, recordInjectionFailure, recordInjected } from "./events";
import { evaluateIdle } from "./idle";
import type { Todo } from "./todo";

const open: Todo[] = [{ content: "a", status: "in_progress" }];

describe("continuation states", () => {
  test("prunes sessions untouched for the TTL once the prune interval elapsed", () => {
    let now = 0;
    const states = createContinuationStates(() => now);
    states.get("a");
    now = 9 * 60_000;
    states.get("b");
    expect(states.getExisting("a")).toBeDefined();
    now = 11 * 60_000;
    states.get("c");
    expect(states.getExisting("a")).toBeUndefined();
    expect(states.getExisting("b")).toBeDefined();
  });

  test("stops and resumes a session and drops the stopped mark on removal", () => {
    const states = createContinuationStates();
    states.stop("s");
    expect(states.isStopped("s")).toBe(true);
    states.start("s");
    expect(states.isStopped("s")).toBe(false);
    states.stop("s");
    states.remove("s");
    expect(states.isStopped("s")).toBe(false);
  });

  test("acknowledges the compaction guard only with the matching epoch", () => {
    const s = createSessionState(1000);
    const epoch = armCompactionGuard(s, 1000);
    expect(isCompactionGuardActive(s, 60_999)).toBe(true);
    expect(acknowledgeCompactionGuard(s, epoch + 1)).toBe(false);
    expect(isCompactionGuardActive(s, 60_999)).toBe(true);
    expect(acknowledgeCompactionGuard(s, epoch)).toBe(true);
    expect(isCompactionGuardActive(s, 30_000)).toBe(false);
  });
});

describe("user message lifecycle", () => {
  test("pauses for a genuine user message only after an accepted continuation lifecycle", () => {
    const fresh = createSessionState(1000);
    fresh.wasCancelled = true;
    expect(onUserMessage(fresh, 2000)).toBe("clear");
    expect(fresh.wasCancelled).toBe(false);

    const accepted = createSessionState(1000);
    Object.assign(accepted, { awaitingPostInjectionProgressCheck: true, continuationResponseObserved: true });
    expect(onUserMessage(accepted, 2000)).toBe("pause");
    expect(accepted.continuationBlockReason).toBe("user-interruption");
    expect(accepted.continuationResponseObserved).toBe(false);

    const graced = createSessionState(1000);
    graced.countdownStartedAt = 1_800;
    expect(onUserMessage(graced, 2_000)).toBe("grace");
  });
});

describe("session events", () => {
  test("resets the session state after an interruption", () => {
    const s = createSessionState(1000);
    Object.assign(s, {
      lastInjectedAt: 900,
      lastIncompleteCount: 2,
      awaitingPostInjectionProgressCheck: true,
      continuationResponseObserved: true,
      stagnationCount: 2,
      consecutiveFailures: 3,
    });
    onInterrupted(s, 1000);
    expect(s.wasCancelled).toBe(true);
    expect(s.abortDetectedAt).toBe(1000);
    expect(s.lastIncompleteCount).toBeUndefined();
    expect(s.lastInjectedAt).toBeUndefined();
    expect(s.awaitingPostInjectionProgressCheck).toBe(false);
    expect(s.continuationResponseObserved).toBe(false);
    expect(s.continuationBlockReason).toBeUndefined();
    expect(s.pendingUserMessageID).toBeUndefined();
    expect(s.stagnationCount).toBe(0);
    expect(s.consecutiveFailures).toBe(0);
  });

  test("records a failed injection and flags token-limit / unrecoverable errors", () => {
    const s = createSessionState(1000);
    s.inFlight = true;
    recordInjectionFailure(s, { type: "context_length_exceeded", message: "nope" }, 1000);
    expect(s.inFlight).toBe(false);
    expect(s.lastInjectedAt).toBe(1000);
    expect(s.consecutiveFailures).toBe(1);
    expect(s.tokenLimitDetected).toBe(true);
    recordInjectionFailure(s, { type: "InvalidRequestError", message: "bad", status: 400 }, 2000);
    expect(s.consecutiveFailures).toBe(2);
    expect(s.unrecoverableErrorDetected).toBe(true);
  });

  test("records a successful injection as awaiting a progress check", () => {
    const s = createSessionState(1000);
    Object.assign(s, {
      inFlight: true,
      consecutiveFailures: 2,
      continuationBlockReason: "user-interruption" as const,
      pendingUserMessageID: "m1",
    });
    recordInjected(s, 1000);
    expect(s.inFlight).toBe(false);
    expect(s.lastInjectedAt).toBe(1000);
    expect(s.awaitingPostInjectionProgressCheck).toBe(true);
    expect(s.continuationResponseObserved).toBe(false);
    expect(s.continuationBlockReason).toBeUndefined();
    expect(s.pendingUserMessageID).toBeUndefined();
    expect(s.consecutiveFailures).toBe(0);
  });
});

describe("idle decision", () => {
  const decide = (s: ReturnType<typeof createSessionState>, overrides: Partial<Parameters<typeof evaluateIdle>[1]> = {}) =>
    evaluateIdle(s, { now: 10_000, stopped: false, unansweredQuestion: false, todos: open, ...overrides });

  test("counts down when work remains", () => {
    expect(decide(createSessionState(1000))).toBe("countdown");
  });

  test("stops when every todo is done and drops the completion mark like the original", () => {
    const s = createSessionState(1000);
    expect(decide(s, { todos: [{ content: "a", status: "completed" }] })).toBe("stop");
    expect(s.allTodosCompletedAt).toBeUndefined();
  });

  test("skips while a question is unanswered, cancelled, out of context, stopped, in flight or cooling down", () => {
    expect(decide(createSessionState(1000), { unansweredQuestion: true })).toBe("skip");
    const cancelled = createSessionState(1000);
    cancelled.wasCancelled = true;
    expect(decide(cancelled)).toBe("skip");
    const limited = createSessionState(1000);
    limited.tokenLimitDetected = true;
    expect(decide(limited)).toBe("skip");
    expect(decide(createSessionState(1000), { stopped: true })).toBe("skip");
    const flying = createSessionState(1000);
    flying.inFlight = true;
    expect(decide(flying)).toBe("skip");
    const cooling = createSessionState(1000);
    cooling.lastInjectedAt = 9_000;
    expect(decide(cooling)).toBe("skip");
    expect(decide(createSessionState(1000), { todos: undefined })).toBe("skip");
  });

  test("waits out the abort window before continuing again", () => {
    const s = createSessionState(1000);
    s.abortDetectedAt = 9_000;
    expect(decide(s)).toBe("skip");
    expect(s.abortDetectedAt).toBeUndefined();
    expect(decide(s)).toBe("countdown");
  });

  test("gives up after five recent failures until the reset window passes", () => {
    const stuck = createSessionState(1000);
    Object.assign(stuck, { consecutiveFailures: 5, lastInjectedAt: 9_000 });
    expect(decide(stuck)).toBe("skip");
    const rested = createSessionState(1000);
    Object.assign(rested, { consecutiveFailures: 5, lastInjectedAt: 10_000 - 300_000 });
    expect(decide(rested)).toBe("countdown");
    expect(rested.consecutiveFailures).toBe(0);
  });

  test("stops after three continuations that went unanswered", () => {
    const s = createSessionState(1000);
    Object.assign(s, { lastIncompleteCount: 1, awaitingPostInjectionProgressCheck: true, stagnationCount: 2 });
    expect(decide(s)).toBe("stop");
    expect(s.stagnationCount).toBe(3);
  });
});
